import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { createInviteValidator } from '#validators/invite'

export default class InvitesController {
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
  async accept({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const inviteId = Number(params.id)
    if (!Number.isSafeInteger(inviteId) || inviteId <= 0) {
      return response.badRequest({ message: 'Invalid invitation ID.' })
    }
    const invitation = await db
      .from('invites')
      .where({ id: inviteId, receiver_id: user.id })
      .first()
    if (!invitation) return response.notFound({ message: 'Invitation does not exist.' })

    const result = await db.transaction(async (trx) => {
      // Lock in the same order as channel join/leave/invite operations.
      const channel = await trx
        .from('channels')
        .where('id', invitation.channel_id)
        .forUpdate()
        .first()
      if (!channel) return { status: 404, error: 'Channel does not exist.' }
      const invite = await trx
        .from('invites')
        .where({ id: inviteId, receiver_id: user.id })
        .forUpdate()
        .first()
      if (!invite) return { status: 404, error: 'Invitation does not exist.' }
      const ban = await trx
        .from('channel_bans')
        .where({ channel_id: channel.id, user_id: user.id })
        .first()
      if (ban) return { status: 403, error: 'You are banned from this channel.' }
      await trx
        .insertQuery()
        .table('channel_members')
        .insert({
          channel_id: channel.id,
          user_id: user.id,
        })
        .onConflict(['channel_id', 'user_id'])
        .ignore()
      await trx.from('invites').where('id', inviteId).delete()
      return { status: 200, channel: { id: channel.id, name: channel.name } }
    })
    if ('error' in result) return response.status(result.status).send({ message: result.error })
    return response.ok({ channel: result.channel })
  }

  async destroy({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const inviteId = Number(params.id)
    if (!Number.isSafeInteger(inviteId) || inviteId <= 0) {
      return response.badRequest({ message: 'Invalid invitation ID.' })
    }
    const removed = await db
      .from('invites')
      .where({ id: inviteId, receiver_id: user.id })
      .delete()
      .returning('id')
    if (!removed.length) return response.notFound({ message: 'Invitation does not exist.' })
    return response.noContent()
  }

  async store({ auth, params, request, response }: HttpContext) {
    const sender = auth.getUserOrFail() // creates an invitation
    const { nickname } = await request.validateUsing(createInviteValidator) // idenity of user who sends the invit.
    const channelId = Number(params.id) // picks the channel ID

    if (!Number.isSafeInteger(channelId) || channelId <= 0) {
      return response.badRequest({ message: 'Invalid channel ID.' })
    }

    const result = await db.transaction(async (trx) => {
      const channel = await trx.from('channels').where('id', channelId).forUpdate().first() // waits till the transaction is done

      if (!channel) {
        return { status: 404, error: 'Channel does not exist.' }
      }

      const membership = await trx //verfies sender membership in the channel
        .from('channel_members')
        .where({ channel_id: channelId, user_id: sender.id })
        .first()

      const senderBan = await trx //verifies is user has a ban in the channel
        .from('channel_bans')
        .where({ channel_id: channelId, user_id: sender.id })
        .first()

      const isOwner = channel.owner_id === sender.id

      if (!membership || senderBan || (channel.is_private && !isOwner)) {
        return { status: 403, error: 'You cannot invite users to this channel.' }
      }

      const receiver = await trx.from('users').where('nickname', nickname).first() //finds user by nickname

      if (!receiver) {
        return { status: 404, error: 'User does not exist.' }
      }

      const alreadyMember = await trx //verifies whether the user is alrdy member of the channel
        .from('channel_members')
        .where({ channel_id: channelId, user_id: receiver.id })
        .first()

      if (alreadyMember) {
        return { status: 409, error: 'User is already a member.' }
      }

      const receiverBan = await trx // verifies whether the user is banned from this channel
        .from('channel_bans')
        .where({ channel_id: channelId, user_id: receiver.id })
        .first()

      if (receiverBan && !isOwner) {
        return { status: 403, error: 'Only the owner can restore access.' }
      }

      if (isOwner) {
        await trx //only owener can remove ban and kicks of the reported user
          .from('channel_bans')
          .where({ channel_id: channelId, user_id: receiver.id })
          .delete()

        await trx
          .from('channel_kicks')
          .where({ channel_id: channelId, user_id: receiver.id })
          .delete()
      }

      await trx
        .insertQuery()
        .table('invites')
        .insert({
          sender_id: sender.id,
          receiver_id: receiver.id,
          channel_id: channelId,
        })
        .onConflict(['channel_id', 'receiver_id']) //if the inv. alrdy exits dont create new
        .ignore()

      return { status: 204 }
    })

    if ('error' in result) {
      return response.status(result.status).send({ message: result.error })
    }

    return response.noContent()
  }
}
