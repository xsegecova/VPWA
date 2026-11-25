import { apiRequest } from './api'
import type { Member } from '@/types'

export type ApiChannel = {
  id: number
  name: string
  ownerId: number
  isPrivate: boolean
}

export type ApiChannelDetails = ApiChannel & {
  owner: { id: number; nickname: string }
  people: Member[]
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

export type KickResult = {
  /** True when the user was removed and banned from the channel. */
  banned: boolean
  /** Kick votes the user has in this channel so far. */
  votes: number
  /** Votes needed for a ban. */
  votesNeeded: number
}

export async function kickChannelMember(channelId: number, nickname: string) {
  return apiRequest<KickResult>(`/account/channels/${channelId}/kick`, {
    method: 'POST',
    body: JSON.stringify({ nickname }),
  })
}
