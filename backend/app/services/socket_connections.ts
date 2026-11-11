import type { Server } from 'socket.io'

class SocketConnections {
  private server?: Server

  attach(server?: Server) {
    this.server = server
  }

  leaveChannel(channelId: number, userId?: number) {
    const channelRoom = `channel:${channelId}`
    const subscribers = userId === undefined ? channelRoom : `user:${userId}`
    this.server?.in(subscribers).socketsLeave(channelRoom)
  }

  disconnectToken(tokenId: string) {
    this.server?.in(`token:${tokenId}`).disconnectSockets(true)
  }

  revokeChannelAccess(channelId: number, userId: number) {
    this.leaveChannel(channelId, userId)
    this.server?.to(`user:${userId}`).emit('channel:revoked', { channelId })
  }
}

export default new SocketConnections()
