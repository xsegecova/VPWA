import type { ApplicationService } from '@adonisjs/core/types'
import { Server } from 'socket.io'
import { Secret } from '@adonisjs/core/helpers'
import socketConnections from '#services/socket_connections'

export default class SocketProvider {
  private io?: Server

  constructor(protected app: ApplicationService) {}

  async ready() {
    // Models use Adonis services, which must be booted before loading them.
    const { default: User } = await import('#models/user')
    const { default: Message } = await import('#models/message')
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const server = await this.app.container.make('server')
    const nodeServer = server.getNodeServer()

    if (!nodeServer) {
      throw new Error('HTTP server ešte nie je pripravený.')
    }

    this.io = new Server(nodeServer, {
      cors: {
        origin: ['http://localhost:9000', 'http://127.0.0.1:9000'],
      },
    })
    socketConnections.attach(this.io)
    this.io.use(async (socket, next) => {
      try {
        const tokenValue = socket.handshake.auth.token

        if (typeof tokenValue !== 'string' || !tokenValue) {
          return next(new Error('Chýba prihlasovací token.'))
        }

        const token = await User.accessTokens.verify(new Secret(tokenValue))

        if (!token || token.isExpired()) {
          return next(new Error('Neplatný alebo expirovaný token.'))
        }

        const user = await User.find(Number(token.tokenableId))

        if (!user) {
          return next(new Error('Používateľ neexistuje.'))
        }

        socket.data.userId = user.id
        socket.data.nickname = user.nickname
        socket.data.tokenId = token.identifier

        next()
      } catch {
        next(new Error('Overenie prihlásenia zlyhalo.'))
      }
    })
    this.io.on('connection', (socket) => {
      void socket.join(`user:${socket.data.userId}`)
      void socket.join(`token:${socket.data.tokenId}`)
      socket.on(
        'messages:list',
        async (
          data: { channelId: number; beforeId?: number }, // we want messages older than the current one
          reply: (result: {
            ok: boolean
            messages?: unknown[]
            hasMore?: boolean
            nextBeforeId?: number | null
            error?: string
          }) => void
        ) => {
          if (typeof reply !== 'function') return
          if (
            !data ||
            !Number.isSafeInteger(data.channelId) ||
            data.channelId <= 0 ||
            (data.beforeId !== undefined &&
              (!Number.isSafeInteger(data.beforeId) || data.beforeId <= 0))
          ) {
            return reply({ ok: false, error: 'Neplatná požiadavka na históriu.' })
          }
          const { channelId, beforeId } = data

          try {
            const token = await User.accessTokens.verify(new Secret(socket.handshake.auth.token))
            if (!token || token.isExpired()) {
              return reply({ ok: false, error: 'Prihlás sa znova.' })
            }

            const member = await db
              .from('channel_members')
              .where({
                channel_id: channelId,
                user_id: socket.data.userId,
              })
              .first()
            const ban = await db
              .from('channel_bans')
              .where({
                channel_id: channelId,
                user_id: socket.data.userId,
              })
              .first()
            if (!member || ban) {
              return reply({ ok: false, error: 'Nemáš prístup do kanála.' })
            }

            const query = db // picking up messages from certain channel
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
              .limit(31)
            if (beforeId !== undefined) query.where('messages.id', '<', beforeId)
            const rows = await query
            const messages = rows.slice(0, 30).reverse() // kept first 30 messages form old at the top and new at bottom

            return reply({
              ok: true,
              messages,
              hasMore: rows.length > 30,
              nextBeforeId: messages[0]?.id ?? null,
            })
          } catch {
            return reply({ ok: false, error: 'Históriu správ sa nepodarilo načítať.' })
          }
        }
      )
      socket.on(
        'channel:join', // the info we sent from frontend
        async (channelId: number, reply: (result: { ok: boolean; error?: string }) => void) => {
          if (typeof reply !== 'function') return

          if (!Number.isSafeInteger(channelId) || channelId <= 0) {
            return reply({ ok: false, error: 'Wrong channel ID' })
          }

          try {
            const allowed = await db.transaction(async (trx) => {
              // Serialize joining with leave/delete so a late join cannot undo removal.
              const channel = await trx.from('channels').where('id', channelId).forUpdate().first()
              if (!channel) return false
              const member = await trx
                .from('channel_members')
                .where({
                  channel_id: channelId,
                  user_id: socket.data.userId,
                })
                .first()
              const ban = await trx
                .from('channel_bans')
                .where({
                  channel_id: channelId,
                  user_id: socket.data.userId,
                })
                .first()
              if (!member || ban) return false
              await socket.join(`channel:${channelId}`)
              return true
            })
            if (!allowed) {
              return reply({ ok: false, error: 'Nemáš prístup do kanála.' })
            }

            reply({ ok: true })
          } catch {
            reply({ ok: false, error: 'Pripojenie ku kanálu zlyhalo.' })
          }
        }
      )
      socket.on(
        'message:send',
        async (
          data: { channelId: number; text: string },
          reply: (result: { ok: boolean; error?: string }) => void
        ) => {
          if (typeof reply !== 'function') return

          if (
            !data ||
            !Number.isSafeInteger(data.channelId) ||
            data.channelId <= 0 ||
            typeof data.text !== 'string' ||
            !data.text.trim() ||
            data.text.length > 4000
          ) {
            return reply({ ok: false, error: 'Neplatná správa. Maximum je 4000 znakov.' })
          }

          try {
            const token = await User.accessTokens.verify(new Secret(socket.handshake.auth.token))

            if (!token || token.isExpired()) {
              return reply({ ok: false, error: 'Prihlás sa znova.' })
            }

            const message = await db.transaction(async (trx) => {
              const channel = await trx
                .from('channels')
                .where('id', data.channelId)
                .forUpdate()
                .first()

              const member = await trx
                .from('channel_members')
                .where({
                  channel_id: data.channelId,
                  user_id: socket.data.userId,
                })
                .first()

              const ban = await trx
                .from('channel_bans')
                .where({
                  channel_id: data.channelId,
                  user_id: socket.data.userId,
                })
                .first()

              if (!channel || !member || ban) {
                throw new Error('Nemáš prístup do kanála.')
              }

              const saved = await Message.create(
                {
                  channelId: data.channelId,
                  userId: socket.data.userId,
                  text: data.text.trim(),
                  sendState: 'sent',
                },
                { client: trx }
              )

              await trx
                .from('channels')
                .where('id', data.channelId)
                .update({ last_message_at: saved.createdAt.toJSDate() })

              return saved
            })

            // Notify every current member, including users viewing a different channel.
            const recipients = await db
              .from('channel_members')
              .where('channel_id', message.channelId)
              .whereNotIn(
                'user_id',
                db.from('channel_bans').where('channel_id', message.channelId).select('user_id')
              )
              .select('user_id')

            const rooms = recipients.map((member) => `user:${member.user_id}`)
            if (rooms.length > 0) {
              this.io!.to(rooms).emit('message:created', {
                id: message.id,
                channelId: message.channelId,
                userId: message.userId,
                nickname: socket.data.nickname,
                text: message.text,
                createdAt: message.createdAt.toISO(),
                sendState: message.sendState,
              })
            }

            reply({ ok: true })
          } catch {
            reply({
              ok: false,
              error: 'Správu sa nepodarilo odoslať. Skontroluj prístup do kanála.',
            })
          }
        }
      )
    })
  }

  async shutdown() {
    socketConnections.attach(undefined)
    if (this.io) {
      await new Promise<void>((resolve) => {
        this.io!.close(() => resolve())
      })
    }
  }
}
