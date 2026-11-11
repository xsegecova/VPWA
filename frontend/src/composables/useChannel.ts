import { computed, ref } from 'vue'
import {
  changeNotificationPreference,
  changeUserStatus,
  getMessages,
  updateCurrentMessage,
  getUser,
  kickUserFromChannel,
  getCurNickname,
  userStatuses,
  type Channel,
  type UserStatus,
} from './tempBackend'
import { hasAccessToken, logout as logoutFromApi } from '@/services/auth'
import { TOKEN_KEY } from '@/services/api'
import {
  fetchChannels,
  markChannelRead,
  revokeChannelMember,
  leaveChannel as leaveChannelFromApi,
} from '@/services/channels'
import {
  sendInvite,
  fetchInvites,
  acceptInvite as acceptInviteFromApi,
  rejectInvite as rejectInviteFromApi,
  type ApiInvite,
} from '@/services/invites'
import { sendChannelMessage, fetchMessageHistory, type ApiMessage } from '@/services/messages'
import { messageMentionsUser } from '@/utils/mentions'

export type MessageMentionMatcher = (text: string, nickname: string) => boolean

type ChannelState = ReturnType<typeof createChannelState>
type MessageHistory = {
  loaded: boolean
  loading: boolean
  loadingOlder: boolean
  hasMore: boolean
  beforeId: number | null
  error: string
  version: number
}
type ServerChannel = Channel & {
  id: number
  joinedAt: string
  membershipId: number
  lastMessageAt: string | null
  history: MessageHistory
  reading: { through: number; confirmed: number; pending: boolean }
}
let sharedChannelState: ChannelState | null = null

export function getCurrentUser() {
  const nickname = getCurNickname()
  return nickname ? getUser(nickname) : null
}

function getLatestMessageTime(channel: ServerChannel): number {
  const latestMessage = channel.messages[channel.messages.length - 1]
  return Math.max(
    Date.parse(channel.joinedAt) || 0,
    Date.parse(channel.lastMessageAt ?? '') || 0,
    latestMessage ? Date.parse(latestMessage.kedy) || 0 : 0,
  )
}

function toChatMessage(message: ApiMessage): Channel['messages'][number] {
  return {
    id: message.id,
    fromUser: message.nickname,
    text: message.text,
    kedy: message.createdAt,
    status: message.sendState,
    readBy: [message.nickname],
  }
}

function createMessageHistory(): MessageHistory {
  return {
    loaded: false,
    loading: false,
    loadingOlder: false,
    hasMore: false,
    beforeId: null,
    error: '',
    version: 0,
  }
}

export function useChannel() {
  if (!sharedChannelState) {
    sharedChannelState = createChannelState()
  }
  return sharedChannelState
}

function createChannelState() {
  const channels = ref<ServerChannel[]>([])
  const invites = ref<ApiInvite[]>([])
  const pendingInviteIds = ref(new Set<number>())
  const messages = ref<ReturnType<typeof getMessages>>([])
  const activeChannelName = ref<string | null>(null)
  const userStatus = ref<UserStatus>(userStatuses.online)
  const notificationsDirectOnly = ref(false)
  const text = ref('')
  const commandError = ref('')
  const showChannelInfo = ref(false)
  let loadedToken = sessionStorage.getItem(TOKEN_KEY)
  let refreshVersion = 0
  let syncUsers = 0
  let syncTimer: ReturnType<typeof setInterval> | null = null
  let syncing = false

  function applyReadMarker(channel: ServerChannel) {
    const nickname = getCurNickname()
    if (!nickname) return
    for (const message of channel.messages) {
      if (
        message.id !== undefined &&
        message.id <= channel.reading.through &&
        !message.readBy.includes(nickname)
      ) {
        message.readBy.push(nickname)
      }
    }
  }

  function markActiveChannelRead() {
    const channel = activeChannel.value
    const token = sessionStorage.getItem(TOKEN_KEY)
    if (
      !channel ||
      !token ||
      document.visibilityState === 'hidden' ||
      !channel.history.loaded ||
      channel.history.loading
    )
      return
    const messageId = channel.messages.at(-1)?.id
    if (!messageId) return
    channel.reading.through = Math.max(channel.reading.through, messageId)
    applyReadMarker(channel)
    void persistReadMarker(channel, token)
  }

  async function persistReadMarker(channel: ServerChannel, token: string) {
    const reading = channel.reading
    if (reading.pending || reading.confirmed >= reading.through) return
    const target = reading.through
    reading.pending = true
    let saved = false
    try {
      const confirmed = await markChannelRead(channel.id, target)
      if (token !== sessionStorage.getItem(TOKEN_KEY)) return
      reading.confirmed = Math.max(reading.confirmed, confirmed)
      reading.through = Math.max(reading.through, confirmed)
      const current = channels.value.find((item) => item.id === channel.id)
      if (current?.reading === reading) applyReadMarker(current)
      saved = true
    } catch {
      // Retry on the next visible refresh; do not restore an already cleared badge.
    } finally {
      reading.pending = false
      if (
        saved &&
        reading.through > reading.confirmed &&
        token === sessionStorage.getItem(TOKEN_KEY)
      ) {
        const current = channels.value.find((item) => item.id === channel.id)
        if (current?.reading === reading) void persistReadMarker(current, token)
      }
    }
  }

  async function syncFromServer() {
    if (syncing || !hasAccessToken()) return
    syncing = true
    try {
      await refreshChannels()
    } finally {
      syncing = false
    }
  }

  function receiveMessage(message: ApiMessage) {
    if (!hasAccessToken() || loadedToken !== sessionStorage.getItem(TOKEN_KEY)) return

    const channel = channels.value.find((item) => item.id === message.channelId)

    if (!channel) return
    if (channel.messages.some((item) => item.id === message.id)) return

    channel.messages.push(toChatMessage(message))
    applyReadMarker(channel)

    if (activeChannelName.value === channel.name) {
      loadMessages()
    }
  }

  async function loadChannelHistory(channelId: number) {
    const token = sessionStorage.getItem(TOKEN_KEY)
    const initialChannel = channels.value.find((item) => item.id === channelId)
    if (!token || !initialChannel) return
    const state = initialChannel.history
    const version = ++state.version
    state.loaded = false
    state.loading = true
    state.loadingOlder = false
    state.error = ''
    try {
      const page = await fetchMessageHistory(channelId) // messages from server history - one page
      if (token !== sessionStorage.getItem(TOKEN_KEY) || token !== loadedToken) return
      const channel = channels.value.find((item) => item.id === channelId)
      if (!channel || channel.history !== state || state.version !== version) return
      // On reconnect start with a contiguous latest page; keep newer live events.
      const newestId = page.messages.at(-1)?.id ?? 0
      // msg preparation
      const merged = new Map(page.messages.map((message) => [message.id, toChatMessage(message)]))
      for (const message of channel.messages) {
        if (message.id !== undefined && (merged.has(message.id) || message.id > newestId)) {
          merged.set(message.id, message)
        }
      }
      channel.messages = [...merged.values()].sort((a, b) => a.id! - b.id!)
      applyReadMarker(channel)
      state.loaded = true
      state.hasMore = page.hasMore
      state.beforeId = page.nextBeforeId
      // visualization of msgs
      if (activeChannelName.value === channel.name) loadMessages()
    } catch (error) {
      if (token === sessionStorage.getItem(TOKEN_KEY) && state.version === version) {
        state.error = error instanceof Error ? error.message : 'Could not load messages'
      }
    } finally {
      if (state.version === version) {
        state.loading = false
        if (activeChannel.value?.id === channelId) markActiveChannelRead()
      }
    }
  }

  async function loadOlderChannelMessages(): Promise<boolean> {
    const channel = activeChannel.value
    const token = sessionStorage.getItem(TOKEN_KEY)
    if (!channel || !token) return false
    const state = channel.history
    if (state.loading || state.loadingOlder || !state.loaded || !state.hasMore || !state.beforeId) {
      return false
    }
    const version = state.version
    state.loadingOlder = true
    state.error = ''
    try {
      const page = await fetchMessageHistory(channel.id, state.beforeId)
      if (token !== sessionStorage.getItem(TOKEN_KEY) || token !== loadedToken) return false
      const current = channels.value.find((item) => item.id === channel.id)
      if (!current || current.history !== state || state.version !== version) return false
      const merged = new Map(page.messages.map((message) => [message.id, toChatMessage(message)]))
      for (const message of current.messages) {
        if (message.id !== undefined) merged.set(message.id, message)
      }
      current.messages = [...merged.values()].sort((a, b) => a.id! - b.id!)
      applyReadMarker(current)
      state.hasMore = page.hasMore
      state.beforeId = page.nextBeforeId
      if (activeChannelName.value === current.name) loadMessages()
      return true
    } catch (error) {
      if (token === sessionStorage.getItem(TOKEN_KEY) && state.version === version) {
        state.error = error instanceof Error ? error.message : 'Could not load older messages'
      }
      return false
    } finally {
      if (state.version === version) state.loadingOlder = false
    }
  }

  function startSync() {
    if (++syncUsers !== 1) return
    void syncFromServer()
    syncTimer = setInterval(() => {
      void syncFromServer()
    }, 3000)
    window.addEventListener('focus', syncFromServer)
    document.addEventListener('visibilitychange', syncFromServer)
  }

  function stopSync() {
    if (syncUsers === 0 || --syncUsers !== 0) return
    if (syncTimer) clearInterval(syncTimer)
    syncTimer = null
    window.removeEventListener('focus', syncFromServer)
    document.removeEventListener('visibilitychange', syncFromServer)
  }

  const activeChannel = computed(
    () => channels.value.find((channel) => channel.name === activeChannelName.value) ?? null,
  )

  const historyLoaded = computed(() => activeChannel.value?.history.loaded ?? false)
  const historyLoading = computed(() => activeChannel.value?.history.loading ?? false)
  const historyLoadingOlder = computed(() => activeChannel.value?.history.loadingOlder ?? false)
  const hasOlderMessages = computed(() => activeChannel.value?.history.hasMore ?? false)
  const historyError = computed(() => activeChannel.value?.history.error ?? '')
  const isChannelAdmin = computed(() => {
    const currentNickname = getCurNickname()
    return !!currentNickname && activeChannel.value?.owner === currentNickname
  })
  const sortedChannels = computed(() =>
    [...channels.value].sort(
      (first, second) =>
        getLatestMessageTime(second) - getLatestMessageTime(first) ||
        second.membershipId - first.membershipId,
    ),
  )

  const unreadChannels = computed(() => {
    const currentNickname = getCurNickname()
    if (!currentNickname) return new Set<string>()

    return new Set(
      channels.value
        .filter((channel) => {
          const latestMessage = channel.messages[channel.messages.length - 1]
          return (
            latestMessage &&
            !latestMessage.readBy.includes(currentNickname) &&
            channel.name !== activeChannelName.value
          )
        })
        .map((channel) => channel.name),
    )
  })

  const mentionedChannels = computed(() => {
    const currentNickname = getCurNickname()
    if (!currentNickname) return new Set<string>()

    return new Set(
      channels.value
        .filter((channel) => channel.name !== activeChannelName.value)
        .filter((channel) => {
          return channel.messages.some(
            (message) =>
              !message.readBy.includes(currentNickname) &&
              message.fromUser !== currentNickname &&
              messageMentionsUser(message.text, currentNickname),
          )
        })
        .map((channel) => channel.name),
    )
  })

  function refreshUserState() {
    const user = getCurrentUser()
    userStatus.value = user?.status ?? userStatuses.online
    notificationsDirectOnly.value = user?.notificationsDirectOnly ?? false
  }

  function loadMessages() {
    // Socket history and live events both populate the channel's message cache.
    if (hasAccessToken()) {
      messages.value = activeChannel.value?.messages ?? []
      void markActiveChannelRead()
      return
    }
    const currentNickname = getCurNickname()
    if (!activeChannelName.value || !currentNickname) {
      messages.value = []
      return
    }

    if (getCurrentUser()?.status === userStatuses.offline) return

    messages.value = getMessages(activeChannelName.value)
  }

  async function refreshChannels() {
    const version = ++refreshVersion
    const token = sessionStorage.getItem(TOKEN_KEY)
    if (!token || token !== loadedToken) {
      channels.value = []
      invites.value = []
      messages.value = []
      activeChannelName.value = null
      loadedToken = token
    }
    if (!token) return false

    try {
      const [serverChannels, serverInvites] = await Promise.all([fetchChannels(), fetchInvites()])
      // Discard responses belonging to a session that has since logged out.
      if (token !== sessionStorage.getItem(TOKEN_KEY) || version !== refreshVersion) return false
      // prepares info for frontend
      channels.value = serverChannels.map((channel) => {
        const cached = channels.value.find((item) => item.id === channel.id)
        const lastReadMessageId = channel.lastReadMessageId ?? 0
        const reading = cached?.reading ?? { through: 0, confirmed: 0, pending: false }
        reading.confirmed = Math.max(reading.confirmed, lastReadMessageId)
        reading.through = Math.max(reading.through, lastReadMessageId)
        return {
          id: channel.id,
          joinedAt: channel.joinedAt,
          membershipId: channel.membershipId,
          lastMessageAt: channel.lastMessageAt,
          reading,
          history:
            channels.value.find((item) => item.id === channel.id)?.history ??
            createMessageHistory(),
          name: channel.name,
          isPrivate: channel.isPrivate,
          owner: channel.owner.nickname,
          people: channel.people,
          messages: channels.value.find((item) => item.id === channel.id)?.messages ?? [],
          currentMessages:
            channels.value.find((item) => item.id === channel.id)?.currentMessages ?? [],
        }
      })
      channels.value.forEach(applyReadMarker)
      invites.value = serverInvites
    } catch (error) {
      if (token !== sessionStorage.getItem(TOKEN_KEY) || version !== refreshVersion) return false
      channels.value = []
      invites.value = []
      messages.value = []
      activeChannelName.value = null
      commandError.value = error instanceof Error ? error.message : 'Could not load channels'
      return false
    }

    refreshUserState()

    if (
      activeChannelName.value &&
      !channels.value.some((channel) => channel.name === activeChannelName.value)
    ) {
      activeChannelName.value = null
      messages.value = []
    }
    if (!activeChannelName.value && channels.value.length > 0) {
      activeChannelName.value = channels.value[0].name
    }
    loadMessages()
    return true
  }

  function requireOnlineUser(message: string): string | null {
    const currentNickname = getCurNickname()
    if (!currentNickname) return null
    if (getCurrentUser()?.status === userStatuses.offline) {
      commandError.value = message
      return null
    }
    return currentNickname
  }

  function setCurrentMessage(text: string) {
    if (hasAccessToken()) return
    if (!activeChannelName.value || !getCurNickname()) return
    updateCurrentMessage(activeChannelName.value, text)
    refreshChannels()
  }

  async function refresh() {
    await refreshChannels()
    loadMessages()
  }

  function setUserStatus(status: UserStatus) {
    const currentNickname = getCurNickname()
    if (!currentNickname) return
    try {
      changeUserStatus(status)
      refresh()
    } catch (error) {
      commandError.value = error instanceof Error ? error.message : 'Could not change user status'
    }
  }

  function setNotificationsDirectOnly(directOnly: boolean) {
    const currentNickname = getCurNickname()
    if (!currentNickname) return
    try {
      changeNotificationPreference(Boolean(directOnly))
      refreshUserState()
    } catch (error) {
      commandError.value =
        error instanceof Error ? error.message : 'Could not change channel activity preference'
    }
  }
  async function saveMessage(channelName: string, messageText: string) {
    const channel = channels.value.find((item) => item.name === channelName)

    if (!channel) {
      throw new Error('Najprv otvor kanál.')
    }

    await sendChannelMessage(channel.id, messageText)
  }

  async function inviteUser(nickname: string): Promise<void> {
    const channel = activeChannel.value

    if (!channel) {
      throw new Error('Najprv otvor kanál.')
    }

    await sendInvite(channel.id, nickname)
  }

  async function revokeUser(nickname: string): Promise<void> {
    const channel = activeChannel.value
    if (!channel) throw new Error('Open a channel before using /revoke')
    await revokeChannelMember(channel.id, nickname)
    await refreshChannels()
  }

  function receiveChannelRevoked(data: { channelId: number }) {
    if (!hasAccessToken() || loadedToken !== sessionStorage.getItem(TOKEN_KEY)) return
    const channel = channels.value.find((item) => item.id === data.channelId)
    // Discard any channel list request that started before access was revoked.
    refreshVersion++
    channels.value = channels.value.filter((item) => item.id !== data.channelId)
    invites.value = invites.value.filter((invite) => invite.channelId !== data.channelId)
    if (channel && activeChannelName.value === channel.name) {
      activeChannelName.value = null
      messages.value = []
      showChannelInfo.value = false
      text.value = ''
    }
  }

  async function acceptInvite(invite: ApiInvite) {
    if (pendingInviteIds.value.has(invite.id)) return
    pendingInviteIds.value.add(invite.id)
    const token = sessionStorage.getItem(TOKEN_KEY)
    commandError.value = ''
    try {
      const channel = await acceptInviteFromApi(invite.id)
      if (token !== sessionStorage.getItem(TOKEN_KEY)) return
      refreshVersion++
      invites.value = invites.value.filter((item) => item.id !== invite.id)
      if (await refreshChannels()) activeChannelName.value = channel.name
    } catch (error) {
      if (token === sessionStorage.getItem(TOKEN_KEY)) {
        commandError.value = error instanceof Error ? error.message : 'Could not accept invitation'
      }
    } finally {
      pendingInviteIds.value.delete(invite.id)
    }
  }

  async function rejectInvite(invite: ApiInvite) {
    if (pendingInviteIds.value.has(invite.id)) return
    pendingInviteIds.value.add(invite.id)
    const token = sessionStorage.getItem(TOKEN_KEY)
    commandError.value = ''
    try {
      await rejectInviteFromApi(invite.id)
      if (token !== sessionStorage.getItem(TOKEN_KEY)) return
      refreshVersion++
      invites.value = invites.value.filter((item) => item.id !== invite.id)
      await refreshChannels()
    } catch (error) {
      if (token === sessionStorage.getItem(TOKEN_KEY)) {
        commandError.value = error instanceof Error ? error.message : 'Could not reject invitation'
      }
    } finally {
      pendingInviteIds.value.delete(invite.id)
    }
  }

  async function leaveChannel(channelName: string) {
    const channel = channels.value.find((item) => item.name === channelName)
    if (!channel) throw new Error('Select a channel before leaving it.')

    const token = sessionStorage.getItem(TOKEN_KEY)
    await leaveChannelFromApi(channel.id)
    if (token !== sessionStorage.getItem(TOKEN_KEY)) return

    // Invalidate any list request started before the channel was removed.
    refreshVersion++
    channels.value = channels.value.filter((item) => item.id !== channel.id)
    if (activeChannelName.value === channelName) {
      activeChannelName.value = null
      messages.value = []
      showChannelInfo.value = false
    }
    await refreshChannels()
  }

  async function cancelActiveChannel(): Promise<boolean> {
    const currentNickname = getCurNickname()
    const channelName = activeChannelName.value
    if (!currentNickname || !channelName) return false
    commandError.value = ''
    try {
      await leaveChannel(channelName)
      return true
    } catch (error) {
      commandError.value = error instanceof Error ? error.message : 'Could not leave the channel'
      return false
    }
  }

  //sets the name of active channel -- neposiela nic na server
  function openChannel(name: string) {
    activeChannelName.value = name
  }

  async function logout() {
    await logoutFromApi()
    activeChannelName.value = null
    messages.value = []
    channels.value = []
    invites.value = []
    window.location.hash = '#/'
  }

  return {
    channels,
    invites,
    pendingInviteIds,
    messages,
    activeChannelName,
    activeChannel,
    isChannelAdmin,
    userStatus,
    notificationsDirectOnly,
    commandError,
    text,
    showChannelInfo,
    sortedChannels,
    unreadChannels,
    mentionedChannels,
    messageMentionsUser,
    refresh,
    startSync,
    stopSync,
    refreshChannels,
    loadMessages,
    loadChannelHistory,
    loadOlderChannelMessages,
    historyLoaded,
    historyLoading,
    historyLoadingOlder,
    hasOlderMessages,
    historyError,
    requireOnlineUser,
    setCurrentMessage,
    setUserStatus,
    setNotificationsDirectOnly,
    acceptInvite,
    rejectInvite,
    cancelActiveChannel,
    openChannel,
    logout,
    kickUserFromChannel,
    leaveChannel,
    saveMessage,
    inviteUser,
    revokeUser,
    receiveChannelRevoked,
    receiveMessage,
  }
}
