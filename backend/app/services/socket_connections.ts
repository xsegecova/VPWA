import type { Server } from 'socket.io'

/**
 * Lets HTTP controllers send socket.io events.
 * The socket provider calls attach() when the server starts.
 *
 * Every socket is in two rooms (see providers/socket_provider.ts):
 * `user:<userId>` and `token:<accessTokenId>`.
 */
class SocketConnections {
  private server?: Server

  attach(server?: Server) {
    this.server = server
  }

  /** Closes every socket opened with this login token (used on logout). */
  disconnectToken(tokenId: string) {
    this.server?.in(`token:${tokenId}`).disconnectSockets(true)
  }

  /** Sends an event to every open tab of each of these users. */
  emitToUsers(userIds: number[], event: string, payload: unknown) {
    const rooms = [...new Set(userIds)].map((id) => `user:${id}`)
    if (rooms.length > 0) this.server?.to(rooms).emit(event, payload)
  }

  /** Tells the user's open tabs that they can no longer see the channel. */
  revokeChannelAccess(channelId: number, userId: number) {
    this.server?.to(`user:${userId}`).emit('channel:revoked', { channelId })
  }
}

export default new SocketConnections()
