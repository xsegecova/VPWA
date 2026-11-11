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
  membershipId: number
  lastMessageAt: string | null
  lastReadMessageId: number
}

export async function markChannelRead(channelId: number, messageId: number): Promise<number> {
  const response = await apiRequest<{ lastReadMessageId: number }>(
    `/account/channels/${channelId}/read`,
    {
      method: 'POST',
      body: JSON.stringify({ messageId }),
    },
  )
  return response.lastReadMessageId
}
// function which fetches all  channels from backend
export async function fetchChannels(): Promise<ApiChannelDetails[]> {
  const response = await apiRequest<{ channels: ApiChannelDetails[] }>('/account/channels')

  return response.channels //returns channels (array)
}

export async function joinChannel(name: string, isPrivate: boolean): Promise<ApiChannel> {
  const response = await apiRequest<{ channel: ApiChannel }>('/account/channels', {
    method: 'POST',
    body: JSON.stringify({ name, isPrivate }),
  })

  return response.channel
}

export async function leaveChannel(channelId: number): Promise<void> {
  await apiRequest(`/account/channels/${channelId}/membership`, { method: 'DELETE' })
}

export async function revokeChannelMember(channelId: number, nickname: string): Promise<void> {
  await apiRequest(`/account/channels/${channelId}/revoke`, {
    method: 'POST',
    body: JSON.stringify({ nickname }),
  })
}
