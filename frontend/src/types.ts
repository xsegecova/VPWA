import type { ApiMessage } from '@/services/messages'

// Same values as users.status in the database.
export type UserStatus = 0 | 1 | 2

export const statuses = [
  { value: 1, label: 'Online', color: 'positive' },
  { value: 2, label: 'Do not disturb', color: 'negative' },
  { value: 0, label: 'Offline', color: 'grey' },
] as const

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
  people: string[]
  joinedAt: string
  lastMessageAt: string | null
  lastReadMessageId: number
  messages: ApiMessage[]
  history: MessageHistory
}
