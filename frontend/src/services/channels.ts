import { apiRequest } from './api'

export type ApiChannel = {
  id: number
  name: string
  ownerId: number
  isPrivate: boolean
}

export type ApiChannelDetails = ApiChannel & {
  owner: { id: number; nickname: string }
  people: string[]
  joinedAt: string
  lastMessageAt: string | null
  lastReadMessageId: number
}

export async function fetchChannels() {
  const response = await apiRequest<{ channels: ApiChannelDetails[] }>('/account/channels')
  return response.channels
}

export async function joinChannel(name: string, isPrivate: boolean) {
  const response = await apiRequest<{ channel: ApiChannel }>('/account/channels', {
    method: 'POST',
    body: JSON.stringify({ name, isPrivate }),
  })
  return response.channel
}

export async function markChannelRead(channelId: number, messageId: number) {
  const response = await apiRequest<{ lastReadMessageId: number }>(
    `/account/channels/${channelId}/read`,
    { method: 'POST', body: JSON.stringify({ messageId }) },
  )
  return response.lastReadMessageId
}

export async function leaveChannel(channelId: number) {
  await apiRequest(`/account/channels/${channelId}/membership`, { method: 'DELETE' })
}

export async function revokeChannelMember(channelId: number, nickname: string) {
  await apiRequest(`/account/channels/${channelId}/revoke`, {
    method: 'POST',
    body: JSON.stringify({ nickname }),
  })
}
