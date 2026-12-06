import { computed, ref, watch } from 'vue'
import type { Channel, Draft, UserStatus } from '@/types'
import { errorMessage, TOKEN_KEY } from '@/services/api'
import {
  getStoredUser,
  ACTIVE_CHANNEL_KEY,
  cacheUserSettings,
  logout as apiLogout,
  updateStatus,
  updateNotificationPreference,
} from '@/services/auth'
import * as channelsApi from '@/services/channels'
import * as invitesApi from '@/services/invites'
import {
  fetchMessageHistory,
  sendChannelMessage,
  sendTyping,
  type ApiMessage,
} from '@/services/messages'
import { socket } from '@/services/socket'
import { messageMentionsUser } from '@/utils/mentions'

// Shared chat state. Module-level refs make every useChannel() call see the same data.
const channels = ref<Channel[]>([])
const invites = ref<invitesApi.ApiInvite[]>([])
const pendingInviteIds = ref(new Set<number>())
const activeChannelId = ref<number | null>(null)
const me = ref('')
// The user's own status; loaded from the server in start().
const userStatus = ref<UserStatus>(1)
const notificationsDirectOnly = ref(false)
const commandError = ref('')
const showChannelInfo = ref(false)
// What other members are typing right now, in all of the user's channels.
const drafts = ref<Draft[]>([])
// The channel where this user's own unsent text is being shown to others.
let myDraftChannelId: number | null = null

// Every refreshChannels() call takes the next number. Its answer is used only if the
// number is still the latest, so a slow, old answer can never bring back a channel
// the user has just left. Removing a channel also moves the number on.
let refreshSeq = 0
let sessionVersion = 0
let running = false
let sessionToken: string | null = null
let connectionError: string | null = null
const historyRequests = new Map<Channel, { beforeId?: number; promise: Promise<boolean> }>()
const readMarkers = new WeakMap<Channel, { confirmed: number; pending: boolean }>()

function isOnline() {
  return userStatus.value !== 0
}

function canMarkRead() {
  return isOnline() && document.visibilityState !== 'hidden'
}

function isCurrentChannel(channel: Channel, version: number) {
  return (
    running &&
    version === sessionVersion &&
    sessionToken === sessionStorage.getItem(TOKEN_KEY) &&
    findChannel(channel.id) === channel
  )
}

const activeChannel = computed(
  () => channels.value.find((channel) => channel.id === activeChannelId.value) ?? null,
)
const isOwner = computed(() => activeChannel.value?.owner === me.value)
const typingInActiveChannel = computed(() =>
  drafts.value.filter((draft) => draft.channelId === activeChannelId.value),
)
const sortedChannels = computed(() =>
  [...channels.value].sort((a, b) => activityTime(b) - activityTime(a) || b.id - a.id),
)

function activityTime(channel: Channel) {
  return Date.parse(channel.lastMessageAt ?? channel.joinedAt) || 0
}

function findChannel(id: number) {
  return channels.value.find((channel) => channel.id === id)
}

/** Restore only this account's explicit selection, never the channel at the top of the list. */
function savedChannelId(userId: number | undefined): number | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ACTIVE_CHANNEL_KEY) ?? 'null')
    return saved?.userId === userId && Number.isSafeInteger(saved?.channelId) && saved.channelId > 0
      ? saved.channelId
      : null
  } catch {
    return null
  }
}

watch(
  activeChannelId,
  (channelId) => {
    const user = getStoredUser()
    if (running && user) {
      sessionStorage.setItem(ACTIVE_CHANNEL_KEY, JSON.stringify({ userId: user.id, channelId }))
    }
  },
  { flush: 'sync' },
)

function isUnread(channel: Channel) {
  return (
    channel.id !== activeChannelId.value &&
    channel.messages.some(
      (message) => message.nickname !== me.value && message.id > channel.lastReadMessageId,
    )
  )
}

function hasMention(channel: Channel) {
  return (
    channel.id !== activeChannelId.value &&
    channel.messages.some(
      (message) =>
        message.id > channel.lastReadMessageId &&
        message.nickname !== me.value &&
        messageMentionsUser(message.text, me.value),
    )
  )
}

async function refreshChannels(loadMissing = true) {
  const seq = ++refreshSeq
  const version = sessionVersion
  try {
    const [serverChannels, serverInvites] = await Promise.all([
      channelsApi.fetchChannels(),
      invitesApi.fetchInvites(),
    ])
    if (
      seq !== refreshSeq ||
      !running ||
      version !== sessionVersion ||
      sessionToken !== sessionStorage.getItem(TOKEN_KEY)
    )
      return false
    channels.value = serverChannels.map((channel) => {
      const cached = findChannel(channel.id)
      const details = {
        id: channel.id,
        name: channel.name,
        isPrivate: channel.isPrivate,
        owner: channel.owner.nickname,
        people: channel.people,
        joinedAt: channel.joinedAt,
        lastMessageAt:
          (Date.parse(cached?.lastMessageAt ?? '') || 0) >
          (Date.parse(channel.lastMessageAt ?? '') || 0)
            ? cached!.lastMessageAt
            : channel.lastMessageAt,
        lastReadMessageId: Math.max(channel.lastReadMessageId, cached?.lastReadMessageId ?? 0),
      }
      // Keep the same object: an in-flight history request must update the visible channel.
      if (cached) {
        const marker = readMarkers.get(cached)
        if (marker) marker.confirmed = Math.max(marker.confirmed, channel.lastReadMessageId)
        return Object.assign(cached, details)
      }
      return {
        ...details,
        messages: [],
        history: {
          loaded: false,
          loading: false,
          hasMore: false,
          beforeId: null,
          error: '',
        },
      }
    })
    invites.value = serverInvites
    if (!activeChannel.value) activeChannelId.value = null
    for (const channel of channels.value) void persistReadMarker(channel)
    if (loadMissing && socket.connected && userStatus.value !== 0) {
      void loadChannelPages(channels.value.filter((channel) => !channel.history.loaded))
    }
    void markRead()
    return true
  } catch (error) {
    if (seq === refreshSeq && running && version === sessionVersion) {
      commandError.value = errorMessage(error, 'Could not load channels')
    }
    return false
  }
}

/** Load a bounded latest page for every channel, without flooding the socket with requests. */
async function loadChannelPages(list: Channel[]) {
  const version = sessionVersion
  const queue = [...list].sort(
    (a, b) => Number(b.id === activeChannelId.value) - Number(a.id === activeChannelId.value),
  )
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length && running && version === sessionVersion && userStatus.value !== 0) {
        const channel = queue.shift()!
        await loadLatestMessages(channel)
      }
    }),
  )
}

/** Messages without duplicates, oldest first. */
function uniqueById(messages: ApiMessage[]) {
  const byId = new Map(messages.map((message) => [message.id, message]))
  return [...byId.values()].sort((a, b) => a.id - b.id)
}

/** Loads the newest page of messages (when a channel opens or after reconnecting). */
function loadLatestMessages(channel: Channel) {
  return loadMessagePage(channel, undefined)
}

/** Loads the page before the oldest loaded message. Resolves to false when there is none. */
async function loadOlderMessages(channel: Channel) {
  const { hasMore, beforeId } = channel.history
  if (!hasMore || !beforeId) return false
  return loadMessagePage(channel, beforeId)
}

/** Shared by the two functions above. Resolves to false when loading failed. */
function loadMessagePage(channel: Channel, beforeId: number | undefined): Promise<boolean> {
  if (!isCurrentChannel(channel, sessionVersion) || !socket.connected || userStatus.value === 0) {
    return Promise.resolve(false)
  }
  const pending = historyRequests.get(channel)
  if (pending) {
    if (beforeId !== undefined || pending.beforeId === undefined) return pending.promise
    // A reconnect/latest-page refresh waits for an older-page request instead of being lost.
    return pending.promise.then(() => loadLatestMessages(channel))
  }
  const promise = fetchMessagePage(channel, beforeId, sessionVersion).finally(() => {
    if (historyRequests.get(channel)?.promise === promise) historyRequests.delete(channel)
  })
  historyRequests.set(channel, { beforeId, promise })
  return promise
}

async function fetchMessagePage(channel: Channel, beforeId: number | undefined, version: number) {
  const history = channel.history
  // Remount reverse scrolling for a fresh latest page, including after offline/reconnect.
  if (beforeId === undefined) history.loaded = false
  history.loading = true
  history.error = ''
  try {
    const page = await fetchMessageHistory(channel.id, beforeId)
    if (!isCurrentChannel(channel, version) || userStatus.value === 0) return false
    if (beforeId === undefined) {
      // The newest page replaces the cache. Only live messages that are
      // newer than the page are kept, so no gap can appear in the history.
      const newestId = page.messages.at(-1)?.id ?? 0
      const liveMessages = channel.messages.filter((message) => message.id > newestId)
      channel.messages = uniqueById([...page.messages, ...liveMessages])
    } else {
      channel.messages = uniqueById([...page.messages, ...channel.messages])
    }
    history.hasMore = page.hasMore
    history.beforeId = page.nextBeforeId
    history.loaded = true
    return true
  } catch (error) {
    if (isCurrentChannel(channel, version))
      history.error = errorMessage(error, 'Could not load messages')
    return false
  } finally {
    history.loading = false
    if (isCurrentChannel(channel, version) && channel.id === activeChannelId.value) void markRead()
  }
}

async function markRead() {
  const channel = activeChannel.value
  const lastId = channel?.messages.at(-1)?.id
  if (
    !channel ||
    !lastId ||
    !channel.history.loaded ||
    !canMarkRead() ||
    !isCurrentChannel(channel, sessionVersion)
  ) {
    return
  }
  const marker = readMarkers.get(channel) ?? {
    confirmed: channel.lastReadMessageId,
    pending: false,
  }
  readMarkers.set(channel, marker)
  channel.lastReadMessageId = Math.max(channel.lastReadMessageId, lastId)
  await persistReadMarker(channel)
}

/** Retry previously read messages even when the user has since opened another channel. */
async function persistReadMarker(channel: Channel) {
  const marker = readMarkers.get(channel)
  if (!marker || marker.pending || marker.confirmed >= channel.lastReadMessageId || !isOnline())
    return
  const version = sessionVersion
  if (!isCurrentChannel(channel, version)) return
  marker.pending = true
  try {
    while (
      isCurrentChannel(channel, version) &&
      isOnline() &&
      marker.confirmed < channel.lastReadMessageId
    ) {
      const target = channel.lastReadMessageId
      const confirmed = await channelsApi.markChannelRead(channel.id, target)
      if (!isCurrentChannel(channel, version)) return
      marker.confirmed = Math.max(marker.confirmed, confirmed)
      channel.lastReadMessageId = Math.max(channel.lastReadMessageId, confirmed)
      if (confirmed < target) return
    }
  } catch {
    // Keep the badge cleared locally, but retry persistence on the next refresh/focus.
  } finally {
    marker.pending = false
  }
}

function receiveMessage(message: ApiMessage) {
  if (!running || userStatus.value === 0 || sessionToken !== sessionStorage.getItem(TOKEN_KEY))
    return
  const channel = findChannel(message.channelId)
  if (!channel || channel.messages.some((m) => m.id === message.id)) return
  removeDraft(message.channelId, message.nickname)
  channel.messages.push(message)
  channel.lastMessageAt = message.createdAt
  if (channel.id === activeChannelId.value) void markRead()
  showNotification(channel, message)
}

function showNotification(channel: Channel, message: ApiMessage) {
  const mentioned = messageMentionsUser(message.text, me.value)
  if (
    message.nickname === me.value ||
    userStatus.value !== 1 ||
    document.visibilityState === 'visible' ||
    (notificationsDirectOnly.value && !mentioned) ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return
  }
  const text = message.text.length > 80 ? `${message.text.slice(0, 77)}...` : message.text
  const notification = new Notification(message.nickname, {
    body: `[${channel.name}] ${text}`,
    tag: String(message.id),
  })
  notification.onclick = () => window.focus()
}

function removeChannel(channelId: number) {
  refreshSeq++
  drafts.value = drafts.value.filter((draft) => draft.channelId !== channelId)
  channels.value = channels.value.filter((channel) => channel.id !== channelId)
  invites.value = invites.value.filter((invite) => invite.channelId !== channelId)
  if (activeChannelId.value === channelId) {
    activeChannelId.value = null
  }
}

function requireActiveChannel() {
  if (!activeChannel.value) throw new Error('Open a channel first')
  return activeChannel.value
}

async function join(name: string, isPrivate: boolean) {
  const channel = await channelsApi.joinChannel(name, isPrivate)
  await refreshChannels()
  activeChannelId.value = channel.id
}

async function leave() {
  const channel = requireActiveChannel()
  await channelsApi.leaveChannel(channel.id)
  removeChannel(channel.id)
}

async function send(text: string) {
  await sendChannelMessage(requireActiveChannel().id, text)
}

async function invite(nickname: string) {
  await invitesApi.sendInvite(requireActiveChannel().id, nickname)
}

async function revoke(nickname: string) {
  await channelsApi.revokeChannelMember(requireActiveChannel().id, nickname)
  await refreshChannels()
}

/** One kick vote, or a ban when the owner kicks or the votes reach the limit. */
async function kick(nickname: string) {
  const result = await channelsApi.kickChannelMember(requireActiveChannel().id, nickname)
  if (result.banned) await refreshChannels()
  return result
}

async function answerInvite(invite: invitesApi.ApiInvite, accept: boolean) {
  if (pendingInviteIds.value.has(invite.id)) return
  pendingInviteIds.value.add(invite.id)
  commandError.value = ''
  try {
    if (accept) {
      const channel = await invitesApi.acceptInvite(invite.id)
      await refreshChannels()
      activeChannelId.value = channel.id
    } else {
      await invitesApi.rejectInvite(invite.id)
      invites.value = invites.value.filter((item) => item.id !== invite.id)
    }
  } catch (error) {
    commandError.value = errorMessage(error, 'Could not answer the invitation')
  } finally {
    pendingInviteIds.value.delete(invite.id)
  }
}

watch(activeChannelId, () => {
  showChannelInfo.value = false
  endMyDraft()
  const channel = activeChannel.value
  if (channel && !channel.history.loaded && userStatus.value !== 0) void loadLatestMessages(channel)
  void markRead()
})

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  void refreshChannels()
  void markRead()
}

/**
 * Reloads messages that may have been missed: after the socket reconnects,
 * and when the user switches from offline back to online.
 */
async function reloadMissedMessages() {
  const version = sessionVersion
  if (!running || userStatus.value === 0) return
  await refreshChannels(false)
  if (running && version === sessionVersion && isOnline()) {
    await loadChannelPages(channels.value)
  }
}

/** Changes the user's status here and on the server. */
async function setStatus(status: UserStatus) {
  const version = sessionVersion
  await updateStatus(status)
  if (running && version === sessionVersion) applyOwnStatus(status)
}

function applyOwnStatus(status: UserStatus) {
  const wasOffline = userStatus.value === 0
  userStatus.value = status
  cacheUserSettings({ status })
  if (status === 0) endMyDraft()
  // The server sends no messages to offline users, so fetch what was missed.
  if (wasOffline && status !== 0) {
    void reloadMissedMessages()
  }
}

async function setNotificationPreference(directOnly: boolean) {
  const version = sessionVersion
  await updateNotificationPreference(directOnly)
  if (running && version === sessionVersion) notificationsDirectOnly.value = directOnly
}

function onPreferences({
  notificationsDirectOnly: directOnly,
}: {
  notificationsDirectOnly: boolean
}) {
  notificationsDirectOnly.value = directOnly
  cacheUserSettings({ notificationsDirectOnly: directOnly })
}

/** `user:status` - someone in a shared channel (or this user in another tab) changed status. */
function onUserStatus({ nickname, status }: { nickname: string; status: UserStatus }) {
  for (const channel of channels.value) {
    const member = channel.people.find((person) => person.nickname === nickname)
    if (member) member.status = status
  }
  if (nickname === me.value) applyOwnStatus(status)
}

function onConnect() {
  if (commandError.value === connectionError) commandError.value = ''
  connectionError = null
  void reloadMissedMessages()
}

function onConnectError(error: Error) {
  connectionError = error.message
  commandError.value = error.message
}

/** `typing` - another member's unsent text changed ('' = they stopped typing). */
function onTyping(draft: Draft) {
  if (!draft.text) return removeDraft(draft.channelId, draft.nickname)
  const existing = drafts.value.find(
    (item) => item.channelId === draft.channelId && item.nickname === draft.nickname,
  )
  if (existing) existing.text = draft.text
  else drafts.value.push(draft)
}

function removeDraft(channelId: number, nickname: string) {
  drafts.value = drafts.value.filter(
    (draft) => !(draft.channelId === channelId && draft.nickname === nickname),
  )
}

/** Shows the user's unsent text to the other members of the open channel. */
function shareDraft(text: string) {
  const channelId = activeChannelId.value
  if (!text || channelId === null || userStatus.value === 0) return endMyDraft()
  if (myDraftChannelId !== channelId) endMyDraft()
  sendTyping(channelId, text)
  myDraftChannelId = channelId
}

/** Tells the others that the user stopped typing. */
function endMyDraft() {
  if (myDraftChannelId !== null) sendTyping(myDraftChannelId, '')
  myDraftChannelId = null
}

function onChannelRevoked({ channelId }: { channelId: number }) {
  removeChannel(channelId)
}

/** `channels:changed` - someone joined, left or sent an invitation: reload the list. */
function onChannelsChanged() {
  void refreshChannels()
}

function start() {
  if (running) return
  running = true
  sessionVersion++
  sessionToken = sessionStorage.getItem(TOKEN_KEY)
  const user = getStoredUser()
  me.value = user?.nickname ?? ''
  activeChannelId.value = savedChannelId(user?.id)
  userStatus.value = user?.status ?? 1
  notificationsDirectOnly.value = user?.notificationsDirectOnly ?? false
  socket.on('connect', onConnect)
  socket.on('user:status', onUserStatus)
  socket.on('user:preferences', onPreferences)
  socket.on('typing', onTyping)
  socket.on('connect_error', onConnectError)
  socket.on('message:created', receiveMessage)
  socket.on('channel:revoked', onChannelRevoked)
  socket.on('channels:changed', onChannelsChanged)
  socket.connect()
  void refreshChannels()
  // Channel changes arrive as socket events (channels:changed). After a
  // reconnect or when the tab becomes visible again the list is reloaded,
  // in case an event was missed meanwhile.
  document.addEventListener('visibilitychange', onVisibilityChange)
}

function stop() {
  running = false
  sessionVersion++
  refreshSeq++
  document.removeEventListener('visibilitychange', onVisibilityChange)
  socket.off('connect', onConnect)
  socket.off('user:status', onUserStatus)
  socket.off('user:preferences', onPreferences)
  socket.off('typing', onTyping)
  socket.off('connect_error', onConnectError)
  socket.off('message:created', receiveMessage)
  socket.off('channel:revoked', onChannelRevoked)
  socket.off('channels:changed', onChannelsChanged)
  socket.disconnect()
  connectionError = null
  historyRequests.clear()
  channels.value = []
  invites.value = []
  activeChannelId.value = null
  drafts.value = []
  myDraftChannelId = null
}

async function logout() {
  await apiLogout()
  stop()
  refreshSeq++
  channels.value = []
  invites.value = []
  activeChannelId.value = null
  commandError.value = ''
}

export function useChannel() {
  return {
    channels,
    sortedChannels,
    invites,
    pendingInviteIds,
    activeChannelId,
    activeChannel,
    isOwner,
    me,
    userStatus,
    setStatus,
    notificationsDirectOnly,
    setNotificationPreference,
    commandError,
    showChannelInfo,
    typingInActiveChannel,
    shareDraft,
    isUnread,
    hasMention,
    loadLatestMessages,
    loadOlderMessages,
    join,
    leave,
    send,
    invite,
    revoke,
    kick,
    answerInvite,
    start,
    stop,
    logout,
  }
}
