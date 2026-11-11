import { socket } from './socket'

export type MessagePage = {
  messages: ApiMessage[]
  hasMore: boolean
  nextBeforeId: number | null
}

export function fetchMessageHistory(channelId: number, beforeId?: number): Promise<MessagePage> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
      reject(new Error('Connection with server is not active'))
      return
    }
    socket
      .timeout(10000)
      .emit(
        'messages:list',
        { channelId, beforeId },
        (error: Error | null, result?: { ok: boolean; error?: string } & Partial<MessagePage>) => {
          if (
            error ||
            !result?.ok ||
            !Array.isArray(result.messages) ||
            typeof result.hasMore !== 'boolean' ||
            (result.nextBeforeId !== null && !Number.isSafeInteger(result.nextBeforeId))
          ) {
            reject(new Error(result?.error || 'Could not load channel history'))
            return
          }
          resolve({ //promise is finished and returns the object
            messages: result.messages,
            hasMore: result.hasMore,
            nextBeforeId: result.nextBeforeId as number | null,
          })
        },
      )
  })
}

export function sendChannelMessage(channelId: number, text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!socket.connected) {
      reject(new Error('Connection with server is not active'))
      return
    }

    socket
      .timeout(5000)
      .emit(
        'message:send',
        { channelId, text },
        (error: Error | null, result?: { ok: boolean; error?: string }) => {
          if (error) {
            reject(new Error('Server did not confirm that message was sent'))
            return
          }

          if (!result?.ok) {
            reject(new Error(result?.error || 'Could not send message'))
            return
          }

          resolve()
        },
      )
  })
}
export type ApiMessage = {
  id: number
  channelId: number
  userId: number
  nickname: string
  text: string
  createdAt: string
  sendState: 'sending' | 'sent' | 'delivered' | 'read'
}
