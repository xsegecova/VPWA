import type { ApiMessage } from '@/services/messages'

// Same values as users.status in the database.
export type UserStatus = 0 | 1 | 2

export const statuses = [
  { value: 1, label: 'Online', color: 'positive' },
  { value: 2, label: 'Do not disturb', color: 'negative' },
  { value: 0, label: 'Offline', color: 'grey' },
] as const

/** Label and color of a status, e.g. for the member list. */
export function statusInfo(status: UserStatus) {
  return statuses.find((item) => item.value === status) ?? statuses[0]
}

/** A channel member as the member list (/list) shows it. */
export type Member = {
  nickname: string
  status: UserStatus
}

export type MessageHistory = {
  loaded: boolean
  loading: boolean
  hasMore: boolean
  beforeId: number | null
  error: string
}

export type Channel = {
  id: number
  name: string
  isPrivate: boolean
  owner: string
  people: Member[]
  joinedAt: string
  lastMessageAt: string | null
  lastReadMessageId: number
  messages: ApiMessage[]
  history: MessageHistory
}

/** Text a member is typing but has not sent yet ("X is typing..."). */
export type Draft = {
  channelId: number
  nickname: string
  text: string
}
