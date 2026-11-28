import { request, socket } from './socket'

export type ApiMessage = {
  id: number
  channelId: number
  userId: number
  nickname: string
  text: string
  createdAt: string
  sendState: 'sending' | 'sent' | 'delivered' | 'read'
}

export type MessagePage = {
  messages: ApiMessage[]
  hasMore: boolean
  nextBeforeId: number | null
}

export function fetchMessageHistory(channelId: number, beforeId?: number) {
  return request<MessagePage & { ok: boolean }>('messages:list', { channelId, beforeId })
}

export async function sendChannelMessage(channelId: number, text: string) {
  await request('message:send', { channelId, text }, 5000)
}

/**
 * Shares the text the user is typing with the other members ('' = stopped typing).
 * No answer is expected: if one update is lost, the next keystroke sends a new one.
 */
export function sendTyping(channelId: number, text: string) {
  if (socket.connected) socket.emit('typing', { channelId, text })
}
