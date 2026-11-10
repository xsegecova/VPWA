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
}

export async function fetchChannels(): Promise<ApiChannelDetails[]> {
  const response = await apiRequest<{ channels: ApiChannelDetails[] }>('/account/channels')

  return response.channels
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
