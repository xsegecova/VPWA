import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Channel from '#models/channel'
import { createChannelValidator, revokeChannelMemberValidator } from '#validators/channel'
import socketConnections from '#services/socket_connections'

export default class ChannelsController {
  async index({ auth, response }: HttpContext) {
    const user = auth.getUserOrFail() // gets the verified user

    const memberships = await db.from('channel_members').where('user_id', user.id) // all channels user is a member of
    const channelIds = memberships.map((membership) => membership.channel_id) //map vyberie ID kanalov
    const readMarkers = await db
      .from('channel_members')
      .join('messages', 'messages.channel_id', 'channel_members.channel_id')
      .where('channel_members.user_id', user.id)
      .whereColumn('messages.created_at', '<=', 'channel_members.last_seen_at')
      .groupBy('channel_members.channel_id')
      .select('channel_members.channel_id')
      .max('messages.id as messageId')

    const channels = await Channel.query()
      .whereIn('id', channelIds) // whereIn nacita kanaly s tymtio ID
      .whereNotIn('id', db.from('channel_bans').select('channel_id').where('user_id', user.id)) //filters channel where is ban
      .preload('owner', (query) => {
        query.select('id', 'nickname')
      }) //loads the owener of the channel (done for each channel)

    const members = await db
      .from('channel_members')
      .join('users', 'users.id', 'channel_members.user_id')
      .whereIn(
        'channel_members.channel_id',
        channels.map((channel) => channel.id)
      )
      .select('channel_members.channel_id', 'users.nickname')
    return response.ok({
      channels: channels.map((channel) => ({
        ...channel.serialize(),
        joinedAt: memberships.find((membership) => membership.channel_id === channel.id)?.joined_at,
        membershipId: memberships.find((membership) => membership.channel_id === channel.id)?.id,
        lastReadMessageId: Number(
          readMarkers.find((marker) => marker.channel_id === channel.id)?.messageId ?? 0
        ),
        people: members
          .filter((member) => member.channel_id === channel.id) // returns only the members of the channel
          .map((member) => member.nickname), //picks only their nicknames
      })),
    })
  }
  async markRead({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = Number(params.id)
    const messageId = request.input('messageId')
    if (
      !Number.isSafeInteger(channelId) ||
      channelId <= 0 ||
      !Number.isSafeInteger(messageId) ||
      messageId <= 0
    ) {
      return response.badRequest({ message: 'Invalid channel or message ID.' })
    }

    const result = await db.transaction(async (trx) => {
      const channel = await trx.from('channels').where('id', channelId).forUpdate().first()
      if (!channel) return { status: 404, error: 'Channel does not exist.' }
      const member = await trx
        .from('channel_members')
        .where({ channel_id: channelId, user_id: user.id })
        .first()
      const ban = await trx
        .from('channel_bans')
        .where({ channel_id: channelId, user_id: user.id })
        .first()
      if (!member || ban) return { status: 403, error: 'You cannot read this channel.' }
      const message = await trx
        .from('messages')
        .where({ id: messageId, channel_id: channelId })
        .first()
      if (!message) return { status: 404, error: 'Message does not exist in this channel.' }

      // Use the message's exact database timestamp, not the request time.
      // A newer message arriving during the request must remain unread.
      await trx
        .from('channel_members')
        .where('id', member.id)
        .update({
          last_seen_at: trx.raw(
            'GREATEST(last_seen_at, (SELECT created_at FROM messages WHERE id = ?))',
            [messageId]
          ),
        })
      const marker = await trx
        .from('messages')
        .where('channel_id', channelId)
        .where(
          'created_at',
          '<=',
          trx.from('channel_members').select('last_seen_at').where('id', member.id)
        )
        .max('id as messageId')
        .first()
      return { status: 200, lastReadMessageId: Number(marker?.messageId ?? 0) }
    })
    if ('error' in result) return response.status(result.status).send({ message: result.error })
    return response.ok({ lastReadMessageId: result.lastReadMessageId })
  }

  async store({ auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const data = await request.validateUsing(createChannelValidator)

    const result = await db.transaction(async (trx) => {
      const inserted = await trx
        .insertQuery()
        .table('channels')
        .insert({
          name: data.name,
          is_private: data.isPrivate,
          owner_id: user.id,
        })
        .onConflict('name')
        .ignore()
        .returning('id')

      const channel = await Channel.query({ client: trx })
        .where('name', data.name)
        .forUpdate()
        .firstOrFail()

      const ban = await trx
        .from('channel_bans')
        .where('channel_id', channel.id)
        .where('user_id', user.id)
        .first()

      if (ban) {
        return { error: 'Restricted access' }
      }

      const membership = await trx
        .from('channel_members')
        .where('channel_id', channel.id)
        .where('user_id', user.id)
        .first()

      if (channel.isPrivate && channel.ownerId !== user.id && !membership) {
        return { error: 'Need invitation' }
      }

      await trx
        .insertQuery()
        .table('channel_members')
        .insert({
          channel_id: channel.id,
          user_id: user.id,
        })
        .onConflict(['channel_id', 'user_id'])
        .ignore()

      await trx.from('invites').where({ channel_id: channel.id, receiver_id: user.id }).delete()
      return { channel, created: inserted.length > 0 }
    })

    if ('error' in result) {
      return response.forbidden({ message: result.error })
    }

    return response.status(result.created ? 201 : 200).send({ channel: result.channel })
  }
  async revoke({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = Number(params.id)
    if (!Number.isSafeInteger(channelId) || channelId <= 0) {
      return response.badRequest({ message: 'Invalid channel ID.' })
    }
    const { nickname } = await request.validateUsing(revokeChannelMemberValidator)

    const result = await db.transaction(async (trx) => {
      // Use the same lock as invite/accept/join so revocation cannot leave an old invitation.
      const channel = await trx.from('channels').where('id', channelId).forUpdate().first()
      if (!channel) return { status: 404, error: 'Channel does not exist.' }
      if (!channel.is_private || channel.owner_id !== user.id) {
        return { status: 403, error: 'Only the owner of a private channel can use /revoke.' }
      }
      const membership = await trx
        .from('channel_members')
        .where({ channel_id: channelId, user_id: user.id })
        .first()
      const ban = await trx
        .from('channel_bans')
        .where({ channel_id: channelId, user_id: user.id })
        .first()
      if (!membership || ban) return { status: 403, error: 'You cannot manage this channel.' }

      const target = await trx.from('users').where('nickname', nickname).first()
      if (!target) return { status: 404, error: 'User does not exist.' }
      if (target.id === user.id) {
        return {
          status: 403,
          error: 'You cannot revoke yourself. Use /quit to delete the channel.',
        }
      }

      const removedMembers = await trx
        .from('channel_members')
        .where({ channel_id: channelId, user_id: target.id })
        .delete()
        .returning('id')
      const removedInvites = await trx
        .from('invites')
        .where({ channel_id: channelId, receiver_id: target.id })
        .delete()
        .returning('id')
      if (!removedMembers.length && !removedInvites.length) {
        return { status: 404, error: 'User is not a member and has no pending invitation.' }
      }
      return { status: 204, userId: target.id as number }
    })

    if ('error' in result) return response.status(result.status).send({ message: result.error })
    socketConnections.revokeChannelAccess(channelId, result.userId)
    return response.noContent()
  }

  async leave({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = Number(params.id)

    if (!Number.isSafeInteger(channelId) || channelId <= 0) {
      return response.badRequest({ message: 'Wrong channel ID' })
    }

    const result = await db.transaction(async (trx) => {
      const channel = await Channel.query({ client: trx })
        .where('id', channelId)
        .forUpdate()
        .first()

      if (!channel) return 'not_found'

      if (channel.ownerId === user.id) {
        await channel.delete()
        return 'deleted'
      }

      const membership = await trx
        .from('channel_members')
        .where('channel_id', channel.id)
        .where('user_id', user.id)
        .first()

      if (!membership) return 'forbidden'

      await trx.from('channel_members').where('id', membership.id).delete()

      return 'left'
    })

    if (result === 'not_found') {
      return response.notFound({ message: 'Channel does not exists' })
    }

    if (result === 'forbidden') {
      return response.forbidden({ message: 'Not a member of this channel' })
    }

    socketConnections.leaveChannel(channelId, result === 'deleted' ? undefined : user.id)
    return response.noContent()
  }
}
