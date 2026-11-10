import { apiRequest } from './api'

export type ApiInvite = {
  id: number
  channelId: number
  channel: string
  isPrivate: boolean
  sender: string
  receiver: string
  sendTime: string
}

export async function fetchInvites(): Promise<ApiInvite[]> {
  const response = await apiRequest<{ invites: ApiInvite[] }>('/account/invites')
  return response.invites
}

export async function acceptInvite(inviteId: number) {
  const response = await apiRequest<{ channel: { id: number; name: string } }>(
    `/account/invites/${inviteId}/accept`,
    { method: 'POST' },
  )
  return response.channel
}

export async function rejectInvite(inviteId: number): Promise<void> {
  await apiRequest(`/account/invites/${inviteId}`, { method: 'DELETE' })
}

export async function sendInvite(channelId: number, nickname: string): Promise<void> {
  await apiRequest(`/account/channels/${channelId}/invites`, {
    method: 'POST',
    body: JSON.stringify({ nickname }),
  })
}
