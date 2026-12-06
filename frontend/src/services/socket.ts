import { io } from 'socket.io-client'
import { API_BASE_URL, TOKEN_KEY } from './api'

export const socket = io(new URL(API_BASE_URL, window.location.origin).origin, {
  autoConnect: false,
  auth: (callback) => callback({ token: sessionStorage.getItem(TOKEN_KEY) }),
})

type Reply = { ok: boolean; error?: string }

/** Emits an event and waits for the server's `{ ok, error }` acknowledgement. */
export async function request<T extends Reply>(event: string, payload: unknown, timeout = 10000) {
  if (!socket.connected) throw new Error('Connection with server is not active')
  let reply: T
  try {
    reply = await socket.timeout(timeout).emitWithAck(event, payload)
  } catch {
    throw new Error('Server did not respond')
  }
  if (!reply?.ok) throw new Error(reply?.error || 'Request failed')
  return reply
}
