import { computed, ref, type ComputedRef, type Ref } from 'vue'
import type { Channel } from '@/types'
import { getCurNickname } from '@/services/auth'
import { joinChannel } from '@/services/channels'

type Command = {
  name: string
  syntax: string
}

const commands: Command[] = [
  { name: '/join', syntax: '/join {channelName} [private]' },
  { name: '/invite', syntax: '/invite {nickname}' },
  { name: '/revoke', syntax: '/revoke {nickname}' },
  { name: '/kick', syntax: '/kick {nickname}' },
  { name: '/leave', syntax: '/leave' },
  { name: '/quit', syntax: '/quit' },
  { name: '/cancel', syntax: '/cancel' },
  { name: '/list', syntax: '/list' },
  { name: '@', syntax: '@{nickName}' },
]

type ChannelActions = {
  activeChannelName: Ref<string | null>
  activeChannel: ComputedRef<Channel | null>
  commandError: Ref<string>
  text: Ref<string>
  refreshChannels: () => Promise<boolean>
  loadMessages: () => void
  requireOnlineUser: (message: string) => string | null
  setCurrentMessage: (text: string) => void
  cancelActiveChannel: () => Promise<boolean>
  saveMessage: (channel: string, text: string) => Promise<void>
  kickUserFromChannel: (user: string, channel: string) => unknown
  leaveChannel: (channel: string) => Promise<void>
  showChannelInfo: Ref<boolean>
  inviteUser: (nickname: string) => Promise<void>
  revokeUser: (nickname: string) => Promise<void>
}

export function useTerminal(channel: ChannelActions) {
  const text = channel.text
  const commandError = channel.commandError
  const commandIndex = ref(0)
  const filteredCommands = computed(() => {
    if (!text.value.startsWith('/')) return []
    return commands.filter((command) => command.name.startsWith(text.value))
  })

  async function sendMessage() {
    const messageText = text.value.trim()
    commandError.value = ''
    const parts = messageText.split(/\s+/)
    const commandName = parts[0]
    const nickname = getCurNickname()

    if (commandName === '/quit') {
      const activeChannel = channel.activeChannel.value
      if (!activeChannel) {
        commandError.value = 'Open a channel before using /quit'
        return
      }
      if (!channel.requireOnlineUser('You must be online to delete a channel')) return
      if (activeChannel.owner !== nickname) {
        commandError.value = 'Only the channel owner can delete the channel'
        return
      }
      if (await channel.cancelActiveChannel()) {
        text.value = ''
        channel.setCurrentMessage('')
      } else {
        commandError.value ||= 'Could not delete the channel'
      }
      return
    }

    if (commandName === '/invite') {
      const receiver = parts[1]
      const channelName = channel.activeChannelName.value
      if (!receiver || !channelName) {
        commandError.value = 'Usage: /invite {nickname} while a channel is open'
        return
      }
      const onlineNickname = channel.requireOnlineUser('You must be online to send invitations')
      if (!onlineNickname) return
      try {
        await channel.inviteUser(receiver)
        text.value = ''
        channel.setCurrentMessage('')
      } catch (error) {
        commandError.value = error instanceof Error ? error.message : 'Could not send invitation'
      }
      return
    }

    if (commandName === '/revoke') {
      const target = parts[1]
      const activeChannel = channel.activeChannel.value
      if (!target || parts.length !== 2 || !activeChannel) {
        commandError.value = 'Usage: /revoke {nickname} while a private channel is open'
        return
      }
      if (!channel.requireOnlineUser('You must be online to revoke access')) return
      if (!activeChannel.isPrivate || activeChannel.owner !== nickname) {
        commandError.value = 'Only the owner of a private channel can use /revoke'
        return
      }
      try {
        await channel.revokeUser(target)
        text.value = ''
        channel.setCurrentMessage('')
      } catch (error) {
        commandError.value = error instanceof Error ? error.message : 'Could not revoke access'
      }
      return
    }

    if (commandName === '/kick') {
      const user = parts[1]
      const channelName = channel.activeChannelName.value
      if (!nickname || !user || !channelName) {
        commandError.value = 'Usage: /kick {nickname} while a channel is open'
        return
      }
      try {
        channel.kickUserFromChannel(user, channelName)
        channel.refreshChannels()
        text.value = ''
        channel.setCurrentMessage('')
      } catch (error) {
        commandError.value = error instanceof Error ? error.message : 'Could not remove user'
      }
      return
    }

    if (commandName === '/leave') {
      const channelName = channel.activeChannelName.value
      if (!nickname || !channelName) {
        commandError.value = 'Usage: /leave while a channel is open'
        return
      }
      try {
        await channel.leaveChannel(channelName)
        text.value = ''
        channel.setCurrentMessage('')
      } catch (error) {
        commandError.value = error instanceof Error ? error.message : 'Could not leave channel'
      }
      return
    }

    if (commandName === '/join') {
      const channelName = parts[1]
      const visibility = parts[2]
      if (!channelName || (visibility && visibility !== 'private')) {
        commandError.value = 'Usage: /join {channelName} [private]'
        return
      }
      const onlineNickname = channel.requireOnlineUser('You must be online to join a channel')
      if (!onlineNickname) return
      try {
        const joinedChannel = await joinChannel(channelName, visibility === 'private')

        await channel.refreshChannels()
        channel.activeChannelName.value = joinedChannel.name
        text.value = ''
        channel.setCurrentMessage('')
      } catch (error) {
        commandError.value = error instanceof Error ? error.message : 'Could not join channel'
      }
      return
    }

    if (commandName === '/cancel') {
      const activeChannel = channel.activeChannel.value
      if (!activeChannel) {
        commandError.value = 'Open a channel before using /cancel'
        return
      }
      const cancelled = await channel.cancelActiveChannel()
      if (cancelled) {
        text.value = ''
        channel.setCurrentMessage('')
      }
      return
    }

    if (commandName === '/list') {
      if (nickname && channel.activeChannel.value) {
        channel.showChannelInfo.value = true
        text.value = ''
        channel.setCurrentMessage('')
      }
      return
    }

    const channelName = channel.activeChannelName.value
    if (!messageText || !channelName) return

    if (!channel.requireOnlineUser('You must be online to send messages')) return

    try {
      await channel.saveMessage(channelName, messageText)
      channel.loadMessages()
      text.value = ''
      channel.setCurrentMessage('')
    } catch (error) {
      commandError.value = error instanceof Error ? error.message : 'Could not send message'
    }
  }

  return {
    text,
    commandError,
    commandIndex,
    filteredCommands,
    sendMessage,
  }
}
