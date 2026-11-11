import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Channel from '#models/channel'
import { createChannelValidator } from '#validators/channel'

export default class ChannelsController {
  async index({ auth, response }: HttpContext) {
    const user = auth.getUserOrFail()

    const memberships = await db.from('channel_members').where('user_id', user.id)
    const channelIds = memberships.map((membership) => membership.channel_id) //map vyberie ID kanalov
    const channels = await Channel.query()
      .whereIn('id', channelIds) // whereIn nacita kanaly s tymtio ID
      .whereNotIn('id', db.from('channel_bans').select('channel_id').where('user_id', user.id))
      .preload('owner', (query) => {
        query.select('id', 'nickname')
      })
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
        people: members
          .filter((member) => member.channel_id === channel.id)
          .map((member) => member.nickname),
      })),
    })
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

    return response.noContent()
  }
}
