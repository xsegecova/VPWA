import type { ApplicationService } from '@adonisjs/core/types'
import { Secret } from '@adonisjs/core/helpers'
import { Server, type Socket } from 'socket.io'
import RequestException from '#exceptions/request_exception'
import socketConnections from '#services/socket_connections'
import { lockChannel, requireAccess, requireId } from '#services/channel_access'

// Quasar uses port 9000 for SPA development and 9200 for PWA development.
const ALLOWED_ORIGINS = [
  'http://localhost:9000',
  'http://127.0.0.1:9000',
  'http://localhost:9200',
  'http://127.0.0.1:9200',
]
const HISTORY_PAGE_SIZE = 30
const MAX_MESSAGE_LENGTH = 4000

/** Every event answers through socket.io's acknowledgement callback. */
type Reply = (result: { ok: boolean; error?: string; [key: string]: unknown }) => void

type HistoryRequest = { channelId?: unknown; beforeId?: unknown } | undefined
type SendRequest = { channelId?: unknown; text?: unknown } | undefined
type TypingRequest = { channelId?: unknown; text?: unknown } | undefined

/**
 * Starts socket.io on the same port as the HTTP server.
 *
 * Only logged-in users can connect (the frontend sends its access token).
 * Each socket joins two rooms:
 *   user:<id>    reaches every open tab of one user
 *   token:<id>   lets logout disconnect the sockets of that login
 *
 * Events from the client:
 *   messages:list   one page of a channel's history
 *   message:send    save a message and send it to every channel member
 *   typing          the text a user is typing, passed on to the other members
 */
export default class SocketProvider {
  private io?: Server

  constructor(protected app: ApplicationService) {}

  async ready() {
    // Models and the db service need a booted app,
    // so they are imported here and not at the top of the file.
    const { default: User } = await import('#models/user')
    const { default: Message } = await import('#models/message')
    const { default: db } = await import('@adonisjs/lucid/services/db')

    const server = await this.app.container.make('server')
    const httpServer = server.getNodeServer()
    if (!httpServer) throw new Error('HTTP server is not ready yet.')

    const io = new Server(httpServer, { cors: { origin: ALLOWED_ORIGINS } })
    this.io = io
    socketConnections.attach(io)

    /** The socket's access token, or null when it was revoked (logout) or expired. */
    async function verifyToken(socket: Socket) {
      const value = socket.handshake.auth.token
      if (typeof value !== 'string' || !value) return null
      const token = await User.accessTokens.verify(new Secret(value))
      return token && !token.isExpired() ? token : null
    }

    /**
     * Runs an event handler and sends its result back as `{ ok: true, ...result }`.
     * A RequestException becomes `{ ok: false, error: <its message> }`;
     * any other error becomes `{ ok: false, error: fallbackError }`.
     */
    async function answer(reply: Reply, fallbackError: string, handler: () => Promise<object>) {
      try {
        reply({ ok: true, ...(await handler()) })
      } catch (error) {
        reply({
          ok: false,
          error: error instanceof RequestException ? error.message : fallbackError,
        })
      }
    }

    /**
     * Ids of the channel's members who should get live events:
     * not offline (status 0) and not banned.
     */
    async function onlineMemberIds(channelId: number): Promise<number[]> {
      const rows = await db
        .from('channel_members')
        .join('users', 'users.id', 'channel_members.user_id')
        .where('channel_members.channel_id', channelId)
        .whereNot('users.status', 0)
        .whereNotIn(
          'channel_members.user_id',
          db.from('channel_bans').where('channel_id', channelId).select('user_id')
        )
        .select('channel_members.user_id')
      return rows.map((row) => row.user_id)
    }

    /** messages:list - newest page first; pass beforeId to get older pages. */
    async function listMessages(socket: Socket, data: HistoryRequest) {
      const channelId = requireId(data?.channelId, 'channel')
      const beforeId =
        data?.beforeId === undefined ? undefined : requireId(data.beforeId, 'message')
      if (!(await verifyToken(socket))) throw new RequestException('Please log in again.')
      await requireAccess(db, channelId, socket.data.userId)

      // Load one row more than a page to find out if older messages exist.
      const query = db
        .from('messages')
        .join('users', 'users.id', 'messages.user_id')
        .where('messages.channel_id', channelId)
        .select(
          'messages.id',
          'messages.channel_id as channelId',
          'messages.user_id as userId',
          'users.nickname',
          'messages.text',
          'messages.created_at as createdAt',
          'messages.send_state as sendState'
        )
        .orderBy('messages.id', 'desc')
        .limit(HISTORY_PAGE_SIZE + 1)
      if (beforeId !== undefined) query.where('messages.id', '<', beforeId)
      const rows = await query

      // Oldest first, so the frontend can show them top to bottom.
      const messages = rows.slice(0, HISTORY_PAGE_SIZE).reverse()
      return {
        messages,
        hasMore: rows.length > HISTORY_PAGE_SIZE,
        nextBeforeId: messages[0]?.id ?? null,
      }
    }

    /** message:send - saves the message and sends it to every member of the channel. */
    async function sendMessage(socket: Socket, data: SendRequest) {
      const channelId = requireId(data?.channelId, 'channel')
      const text = typeof data?.text === 'string' ? data.text.trim() : ''
      if (!text || text.length > MAX_MESSAGE_LENGTH) {
        throw new RequestException(
          `Invalid message. The maximum is ${MAX_MESSAGE_LENGTH} characters.`
        )
      }
      if (!(await verifyToken(socket))) throw new RequestException('Please log in again.')

      const userId: number = socket.data.userId
      const message = await db.transaction(async (trx) => {
        // The lock keeps the channel from being deleted while the message is saved.
        await lockChannel(trx, channelId)
        await requireAccess(trx, channelId, userId)

        const saved = await Message.create(
          { channelId, userId, text, sendState: 'sent' },
          { client: trx }
        )
        await trx
          .from('channels')
          .where('id', channelId)
          .update({ last_message_at: saved.createdAt.toJSDate() })
        return saved
      })

      // Send to every member's own room, so members looking at
      // another channel get it too (unread badge, notifications).
      // Offline users (status 0) get nothing; their app reloads the
      // messages when they switch back online.
      const recipients = await onlineMemberIds(channelId)
      socketConnections.emitToUsers(recipients, 'message:created', {
        id: message.id,
        channelId: message.channelId,
        userId: message.userId,
        nickname: socket.data.nickname,
        text: message.text,
        createdAt: message.createdAt.toISO(),
        sendState: message.sendState,
      })

      return {}
    }

    /**
     * typing - the text the user has typed but not sent yet.
     * An empty text means they stopped typing (sent, deleted or left the channel).
     */
    async function relayTyping(socket: Socket, data: TypingRequest) {
      const channelId = requireId(data?.channelId, 'channel')
      const text = typeof data?.text === 'string' ? data.text.slice(0, MAX_MESSAGE_LENGTH) : ''
      await requireAccess(db, channelId, socket.data.userId)

      // Remember where the user has an unsent text, so it can be cleared on disconnect.
      if (text) socket.data.typingIn.add(channelId)
      else socket.data.typingIn.delete(channelId)

      await sendDraft(socket, channelId, text)
    }

    /** Sends the user's draft to the other online members of the channel. */
    async function sendDraft(socket: Socket, channelId: number, text: string) {
      const members = await onlineMemberIds(channelId)
      const recipients = members.filter((id) => id !== socket.data.userId)
      socketConnections.emitToUsers(recipients, 'typing', {
        channelId,
        nickname: socket.data.nickname,
        text,
      })
    }

    // Runs once per new connection, before 'connection'.
    io.use(async (socket, next) => {
      try {
        const token = await verifyToken(socket)
        if (!token) return next(new Error('Invalid or expired login. Please log in again.'))

        const user = await User.find(Number(token.tokenableId))
        if (!user) return next(new Error('User does not exist.'))

        socket.data.userId = user.id
        socket.data.nickname = user.nickname
        socket.data.tokenId = token.identifier
        next()
      } catch {
        next(new Error('Authentication failed.'))
      }
    })

    io.on('connection', (socket) => {
      void socket.join(`user:${socket.data.userId}`)
      void socket.join(`token:${socket.data.tokenId}`)

      socket.on('messages:list', (data: HistoryRequest, reply: Reply) => {
        if (typeof reply !== 'function') return
        void answer(reply, 'Could not load message history.', () => listMessages(socket, data))
      })

      socket.on('message:send', (data: SendRequest, reply: Reply) => {
        if (typeof reply !== 'function') return
        void answer(reply, 'Message could not be sent.', () => sendMessage(socket, data))
      })

      // Channels where this socket's user has an unsent text.
      socket.data.typingIn = new Set<number>()

      // No reply: a lost draft does not matter, the next keystroke sends a new one.
      socket.on('typing', (data: TypingRequest) => {
        relayTyping(socket, data).catch(() => undefined)
      })

      // Closing the tab or logging out ends the user's drafts for everyone else.
      socket.on('disconnect', () => {
        for (const channelId of socket.data.typingIn) {
          sendDraft(socket, channelId, '').catch(() => undefined)
        }
      })
    })
  }

  async shutdown() {
    socketConnections.attach(undefined)
    if (!this.io) return
    await new Promise<void>((resolve) => this.io!.close(() => resolve()))
  }
}
