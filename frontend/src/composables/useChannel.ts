import { computed, ref, watch } from 'vue'
import type { Channel, Draft, UserStatus } from '@/types'
import { errorMessage } from '@/services/api'
import { getStoredUser, logout as apiLogout, updateStatus } from '@/services/auth'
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
// TODO: save the notification preference on the server too.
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
let syncTimer: ReturnType<typeof setInterval> | undefined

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

function isUnread(channel: Channel) {
  const last = channel.messages.at(-1)
  return (
    channel.id !== activeChannelId.value &&
    !!last &&
    last.nickname !== me.value &&
    last.id > channel.lastReadMessageId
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

async function refreshChannels() {
  const seq = ++refreshSeq
  try {
    const [serverChannels, serverInvites] = await Promise.all([
      channelsApi.fetchChannels(),
      invitesApi.fetchInvites(),
    ])
    if (seq !== refreshSeq) return
    channels.value = serverChannels.map((channel) => {
      const cached = findChannel(channel.id)
      return {
        id: channel.id,
        name: channel.name,
        isPrivate: channel.isPrivate,
        owner: channel.owner.nickname,
        people: channel.people,
        joinedAt: channel.joinedAt,
        lastMessageAt: channel.lastMessageAt,
        lastReadMessageId: Math.max(channel.lastReadMessageId, cached?.lastReadMessageId ?? 0),
        messages: cached?.messages ?? [],
        history: cached?.history ?? {
          loaded: false,
          loading: false,
          hasMore: false,
          beforeId: null,
          error: '',
        },
      }
    })
    invites.value = serverInvites
    if (!activeChannel.value) activeChannelId.value = sortedChannels.value[0]?.id ?? null
  } catch (error) {
    if (seq === refreshSeq) commandError.value = errorMessage(error, 'Could not load channels')
  }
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
async function loadMessagePage(channel: Channel, beforeId: number | undefined) {
  const history = channel.history
  if (history.loading) return true
  history.loading = true
  history.error = ''
  try {
    const page = await fetchMessageHistory(channel.id, beforeId)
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
    history.error = errorMessage(error, 'Could not load messages')
    return false
  } finally {
    history.loading = false
    if (channel.id === activeChannelId.value) void markRead()
  }
}

async function markRead() {
  const channel = activeChannel.value
  const lastId = channel?.messages.at(-1)?.id
  if (
    !channel ||
    !lastId ||
    !channel.history.loaded ||
    document.visibilityState === 'hidden' ||
    lastId <= channel.lastReadMessageId
  ) {
    return
  }
  channel.lastReadMessageId = lastId
  try {
    const confirmed = await channelsApi.markChannelRead(channel.id, lastId)
    channel.lastReadMessageId = Math.max(channel.lastReadMessageId, confirmed)
  } catch {
    // The badge stays cleared; the next read marker covers this message too.
  }
}

function receiveMessage(message: ApiMessage) {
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
    activeChannelId.value = sortedChannels.value[0]?.id ?? null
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
  if (channel && !channel.history.loaded) void loadLatestMessages(channel)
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
function reloadMissedMessages() {
  for (const channel of channels.value) channel.history.loaded = false
  if (activeChannel.value) void loadLatestMessages(activeChannel.value)
}

/** Changes the user's status here and on the server. */
async function setStatus(status: UserStatus) {
  await updateStatus(status)
  applyOwnStatus(status)
}

function applyOwnStatus(status: UserStatus) {
  const wasOffline = userStatus.value === 0
  userStatus.value = status
  if (status === 0) endMyDraft()
  // The server sends no messages to offline users, so fetch what was missed.
  if (wasOffline && status !== 0) {
    void refreshChannels()
    reloadMissedMessages()
  }
}

/** `user:status` - someone in a shared channel (or this user in another tab) changed status. */
function onUserStatus({ nickname, status }: { nickname: string; status: UserStatus }) {
  for (const channel of channels.value) {
    const member = channel.people.find((person) => person.nickname === nickname)
    if (member) member.status = status
  }
  if (nickname === me.value) applyOwnStatus(status)
}

function onConnectError(error: Error) {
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

function start() {
  const user = getStoredUser()
  me.value = user?.nickname ?? ''
  userStatus.value = user?.status ?? 1
  socket.on('connect', reloadMissedMessages)
  socket.on('user:status', onUserStatus)
  socket.on('typing', onTyping)
  socket.on('connect_error', onConnectError)
  socket.on('message:created', receiveMessage)
  socket.on('channel:revoked', onChannelRevoked)
  socket.connect()
  void refreshChannels()
  // Invites and channel membership changes have no socket events yet.
  syncTimer = setInterval(() => void refreshChannels(), 3000)
  document.addEventListener('visibilitychange', onVisibilityChange)
}

function stop() {
  clearInterval(syncTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  socket.off('connect', reloadMissedMessages)
  socket.off('user:status', onUserStatus)
  socket.off('typing', onTyping)
  socket.off('connect_error', onConnectError)
  socket.off('message:created', receiveMessage)
  socket.off('channel:revoked', onChannelRevoked)
  socket.disconnect()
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
