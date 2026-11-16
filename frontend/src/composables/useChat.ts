import { computed, onMounted, onUnmounted, watch } from 'vue'
import { useChannel } from './useChannel'
import { useTerminal } from './useTerminal'

async function requestDesktopNotifications() {
  if (typeof Notification === 'undefined') {
    return false
  }

  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false

  try {
    return (await Notification.requestPermission()) === 'granted'
  } catch {
    return false
  }
}

export function useChat() {
  const channel = useChannel() //gets channels so we can work with them
  const currentMessages = computed(() => channel.activeChannel.value?.currentMessages ?? [])
  const terminal = useTerminal({
    activeChannelName: channel.activeChannelName,
    activeChannel: channel.activeChannel,
    commandError: channel.commandError,
    text: channel.text,
    refreshChannels: channel.refreshChannels,
    loadMessages: channel.loadMessages,
    requireOnlineUser: channel.requireOnlineUser,
    setCurrentMessage: channel.setCurrentMessage,
    cancelActiveChannel: channel.cancelActiveChannel,
    saveMessage: channel.saveMessage,
    kickUserFromChannel: channel.kickUserFromChannel,
    leaveChannel: channel.leaveChannel,
    showChannelInfo: channel.showChannelInfo,
    inviteUser: channel.inviteUser,
    revokeUser: channel.revokeUser,
  })

  watch(
    //reacts to the change of channel name
    channel.activeChannelName,
    () => {
      channel.showChannelInfo.value = false
      channel.loadMessages()
    },
    { immediate: true },
  )

  onMounted(() => channel.startSync())
  onUnmounted(() => channel.stopSync())

  return {
    ...channel,
    ...terminal,
    channelMessages: channel.messages,
    currentMessages,
    requestDesktopNotifications,
  }
}
