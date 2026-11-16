export type UserStatus = 0 | 1 | 2

export const userStatuses = {
  offline: 0,
  online: 1,
  dnd: 2,
} as const

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read'

export type Message = {
  id?: number
  kedy: string
  fromUser: string
  text: string
  status: MessageStatus
  readBy: string[]
}

export type Channel = {
  owner: string
  name: string
  isPrivate: boolean
  people: string[]
  messages: Message[]
  currentMessages: Message[]
}
