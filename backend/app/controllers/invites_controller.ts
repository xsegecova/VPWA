import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import RequestException from '#exceptions/request_exception'
import { createInviteValidator } from '#validators/invite'
import socketConnections from '#services/socket_connections'
import {
  findMembership,
  isActiveMember,
  isBanned,
  lockChannel,
  memberIds,
  requireId,
} from '#services/channel_access'

export default class InvitesController {
  /**
   * GET /account/invites
   * Pending invitations for the user, newest first.
   * Channels the user already joined or is banned from are left out.
   */
  async index({ auth, response }: HttpContext) {
    const user = auth.getUserOrFail()

    const invites = await db
      .from('invites')
      .join('channels', 'channels.id', 'invites.channel_id')
      .join('users as senders', 'senders.id', 'invites.sender_id')
      .join('users as receivers', 'receivers.id', 'invites.receiver_id')
      .where('invites.receiver_id', user.id)
      .whereNotIn(
        'invites.channel_id',
        db.from('channel_bans').select('channel_id').where('user_id', user.id)
      )
      .whereNotIn(
        'invites.channel_id',
        db.from('channel_members').select('channel_id').where('user_id', user.id)
      )
      .select(
        'invites.id',
        'invites.channel_id as channelId',
        'channels.name as channel',
        'channels.is_private as isPrivate',
        'senders.nickname as sender',
        'receivers.nickname as receiver',
        'invites.created_at as sendTime'
      )
      .orderBy('invites.created_at', 'desc')
      .orderBy('invites.id', 'desc')

    return response.ok({ invites })
  }

  /**
   * POST /account/channels/:id/invites   { nickname }
   * Invites a user. Any member can invite to a public channel,
   * only the owner to a private one.
   */
  async store({ auth, params, request, response }: HttpContext) {
    const sender = auth.getUserOrFail()
    const channelId = requireId(params.id, 'channel')
    const { nickname } = await request.validateUsing(createInviteValidator)

    const receiverId = await db.transaction(async (trx) => {
      const channel = await lockChannel(trx, channelId)
      const isOwner = channel.owner_id === sender.id

      const canInvite =
        (await isActiveMember(trx, channelId, sender.id)) && (!channel.is_private || isOwner)
      if (!canInvite) {
        throw new RequestException('You cannot invite users to this channel.', { status: 403 })
      }

      const receiver = await trx.from('users').where('nickname', nickname).first()
      if (!receiver) throw new RequestException('User does not exist.', { status: 404 })

      if (await findMembership(trx, channelId, receiver.id)) {
        throw new RequestException('User is already a member.', { status: 409 })
      }

      if (isOwner) {
        // Only the owner can let a banned user back in:
        // the invitation lifts the ban and clears the kick votes.
        await trx
          .from('channel_bans')
          .where({ channel_id: channelId, user_id: receiver.id })
          .delete()
        await trx
          .from('channel_kicks')
          .where({ channel_id: channelId, user_id: receiver.id })
          .delete()
      } else if (await isBanned(trx, channelId, receiver.id)) {
        throw new RequestException('Only the owner can restore access.', { status: 403 })
      }

      // A second invitation to the same channel is ignored.
      await trx
        .insertQuery()
        .table('invites')
        .insert({ sender_id: sender.id, receiver_id: receiver.id, channel_id: channelId })
        .onConflict(['channel_id', 'receiver_id'])
        .ignore()

      return receiver.id as number
    })

    // The invited user sees the new invitation right away.
    socketConnections.channelsChanged([receiverId])

    return response.noContent()
  }

  /**
   * POST /account/invites/:id/accept
   * Joins the channel and removes the invitation.
   */
  async accept({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const inviteId = requireId(params.id, 'invitation')

    const invitation = await db
      .from('invites')
      .where({ id: inviteId, receiver_id: user.id })
      .first()
    if (!invitation) throw new RequestException('Invitation does not exist.', { status: 404 })

    const channel = await db.transaction(async (trx) => {
      const locked = await lockChannel(trx, invitation.channel_id)

      // Check again under the lock: the invitation may have been revoked meanwhile.
      const stillInvited = await trx
        .from('invites')
        .where({ id: inviteId, receiver_id: user.id })
        .forUpdate()
        .first()
      if (!stillInvited) throw new RequestException('Invitation does not exist.', { status: 404 })

      if (await isBanned(trx, locked.id, user.id)) {
        throw new RequestException('You are banned from this channel.', { status: 403 })
      }

      await trx
        .insertQuery()
        .table('channel_members')
        .insert({ channel_id: locked.id, user_id: user.id })
        .onConflict(['channel_id', 'user_id'])
        .ignore()
      await trx.from('invites').where('id', inviteId).delete()

      return { id: locked.id, name: locked.name }
    })

    // Members see the new person in /list; the user's other tabs see the channel.
    socketConnections.channelsChanged(await memberIds(db, channel.id))

    return response.ok({ channel })
  }

  /**
   * DELETE /account/invites/:id
   * Rejects an invitation.
   */
  async destroy({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const inviteId = requireId(params.id, 'invitation')

    const removed = await db
      .from('invites')
      .where({ id: inviteId, receiver_id: user.id })
      .delete()
      .returning('id')
    if (removed.length === 0) {
      throw new RequestException('Invitation does not exist.', { status: 404 })
    }

    // The user's other open tabs drop the invitation too.
    socketConnections.channelsChanged([user.id])

    return response.noContent()
  }
}
