import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Channel from '#models/channel'
import RequestException from '#exceptions/request_exception'
import { createChannelValidator, channelMemberValidator } from '#validators/channel'
import socketConnections from '#services/socket_connections'
import {
  findMembership,
  isBanned,
  lockChannel,
  memberIds,
  requireAccess,
  requireId,
} from '#services/channel_access'

/** How many different members must /kick a user before they are banned. */
const KICK_VOTES_FOR_BAN = 3

export default class ChannelsController {
  /**
   * GET /account/channels
   * The user's channels with their owner, members (nickname + status) and
   * the id of the last message the user has read.
   */
  async index({ auth, response }: HttpContext) {
    const user = auth.getUserOrFail()

    const memberships = await db.from('channel_members').where('user_id', user.id)
    const membershipByChannel = new Map(memberships.map((row) => [row.channel_id, row]))

    const channels = await Channel.query()
      .whereIn('id', [...membershipByChannel.keys()])
      .whereNotIn('id', db.from('channel_bans').select('channel_id').where('user_id', user.id))
      .preload('owner', (query) => query.select('id', 'nickname'))
    const channelIds = channels.map((channel) => channel.id)

    // For each channel: the newest message sent before the user last read it.
    const readMarkers = await db
      .from('channel_members')
      .join('messages', 'messages.channel_id', 'channel_members.channel_id')
      .where('channel_members.user_id', user.id)
      .whereColumn('messages.created_at', '<=', 'channel_members.last_seen_at')
      .groupBy('channel_members.channel_id')
      .select('channel_members.channel_id')
      .max('messages.id as messageId')
    const lastReadByChannel = new Map(
      readMarkers.map((row) => [row.channel_id, Number(row.messageId)])
    )

    const members = await db
      .from('channel_members')
      .join('users', 'users.id', 'channel_members.user_id')
      .whereIn('channel_members.channel_id', channelIds)
      .select('channel_members.channel_id', 'users.nickname', 'users.status')

    return response.ok({
      channels: channels.map((channel) => ({
        ...channel.serialize(),
        joinedAt: membershipByChannel.get(channel.id)?.joined_at,
        lastReadMessageId: lastReadByChannel.get(channel.id) ?? 0,
        people: members
          .filter((member) => member.channel_id === channel.id)
          .map((member) => ({ nickname: member.nickname, status: member.status })),
      })),
    })
  }

  /**
   * POST /account/channels/:id/read   { messageId }
   * Marks the channel as read up to that message.
   */
  async markRead({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = requireId(params.id, 'channel')
    const messageId = requireId(request.input('messageId'), 'message')

    const lastReadMessageId = await db.transaction(async (trx) => {
      await lockChannel(trx, channelId)
      const membership = await requireAccess(
        trx,
        channelId,
        user.id,
        'You cannot read this channel.'
      )

      const message = await trx
        .from('messages')
        .where({ id: messageId, channel_id: channelId })
        .first()
      if (!message) {
        throw new RequestException('Message does not exist in this channel.', { status: 404 })
      }

      // Use the message's own timestamp, not the current time:
      // a message that arrives during this request must stay unread.
      await trx
        .from('channel_members')
        .where('id', membership.id)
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
          trx.from('channel_members').select('last_seen_at').where('id', membership.id)
        )
        .max('id as messageId')
        .first()
      return Number(marker?.messageId ?? 0)
    })

    return response.ok({ lastReadMessageId })
  }

  /**
   * POST /account/channels   { name, isPrivate }
   * Joins the channel with this name, or creates it if the name is free.
   */
  async store({ auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const data = await request.validateUsing(createChannelValidator)

    const { channel, created } = await db.transaction(async (trx) => {
      // ON CONFLICT DO NOTHING: if the name is taken, nothing is inserted,
      // even when two users create the same name at the same moment.
      const inserted = await trx
        .insertQuery()
        .table('channels')
        .insert({ name: data.name, is_private: data.isPrivate, owner_id: user.id })
        .onConflict('name')
        .ignore()
        .returning('id')

      const existing = await Channel.query({ client: trx })
        .where('name', data.name)
        .forUpdate()
        .firstOrFail()

      if (await isBanned(trx, existing.id, user.id)) {
        throw new RequestException('You are banned from this channel.', { status: 403 })
      }

      const membership = await findMembership(trx, existing.id, user.id)
      if (existing.isPrivate && existing.ownerId !== user.id && !membership) {
        throw new RequestException('This channel is private. You need an invitation.', {
          status: 403,
        })
      }

      await trx
        .insertQuery()
        .table('channel_members')
        .insert({ channel_id: existing.id, user_id: user.id })
        .onConflict(['channel_id', 'user_id'])
        .ignore()

      // The user is in now, so a pending invitation is no longer needed.
      await trx.from('invites').where({ channel_id: existing.id, receiver_id: user.id }).delete()

      return { channel: existing, created: inserted.length > 0 }
    })

    // Members see the new person in /list; the user's other tabs see the channel.
    socketConnections.channelsChanged(await memberIds(db, channel.id))

    return response.status(created ? 201 : 200).send({ channel })
  }

  /**
   * POST /account/channels/:id/revoke   { nickname }
   * The owner of a private channel removes a member or cancels their invitation.
   */
  async revoke({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = requireId(params.id, 'channel')
    const { nickname } = await request.validateUsing(channelMemberValidator)

    const targetId = await db.transaction(async (trx) => {
      const channel = await lockChannel(trx, channelId)
      if (!channel.is_private || channel.owner_id !== user.id) {
        throw new RequestException('Only the owner of a private channel can use /revoke.', {
          status: 403,
        })
      }
      await requireAccess(trx, channelId, user.id, 'You cannot manage this channel.')

      const target = await trx.from('users').where('nickname', nickname).first()
      if (!target) throw new RequestException('User does not exist.', { status: 404 })
      if (target.id === user.id) {
        throw new RequestException('You cannot revoke yourself. Use /quit to delete the channel.', {
          status: 403,
        })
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
      if (removedMembers.length === 0 && removedInvites.length === 0) {
        throw new RequestException('User is not a member and has no pending invitation.', {
          status: 404,
        })
      }

      return target.id as number
    })

    socketConnections.revokeChannelAccess(channelId, [targetId])
    socketConnections.channelsChanged(await memberIds(db, channelId))
    return response.noContent()
  }

  /**
   * POST /account/channels/:id/kick   { nickname }
   * Public channel: every /kick from a member is one vote; at 3 votes from
   * different members the user is banned. A /kick from the owner bans at once.
   * Private channel: only the owner can kick.
   * A banned user cannot join again until the owner invites them (/invite).
   */
  async kick({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = requireId(params.id, 'channel')
    const { nickname } = await request.validateUsing(channelMemberValidator)

    const result = await db.transaction(async (trx) => {
      const channel = await lockChannel(trx, channelId)
      const isOwner = channel.owner_id === user.id

      await requireAccess(trx, channelId, user.id, 'You cannot kick users from this channel.')
      if (channel.is_private && !isOwner) {
        throw new RequestException('Only the owner can kick users from a private channel.', {
          status: 403,
        })
      }

      const target = await trx.from('users').where('nickname', nickname).first()
      if (!target) throw new RequestException('User does not exist.', { status: 404 })
      if (target.id === user.id) {
        throw new RequestException('You cannot kick yourself. Use /cancel to leave the channel.', {
          status: 403,
        })
      }
      if (target.id === channel.owner_id) {
        throw new RequestException('The channel owner cannot be kicked.', { status: 403 })
      }
      if (!(await findMembership(trx, channelId, target.id))) {
        throw new RequestException('User is not a member of this channel.', { status: 404 })
      }

      let votes = KICK_VOTES_FOR_BAN
      if (!isOwner) {
        // A member who kicks the same user twice still counts as one vote.
        await trx
          .insertQuery()
          .table('channel_kicks')
          .insert({ channel_id: channelId, user_id: target.id, kicked_by: user.id })
          .onConflict(['channel_id', 'user_id', 'kicked_by'])
          .ignore()

        const count = await trx
          .from('channel_kicks')
          .where({ channel_id: channelId, user_id: target.id })
          .count('* as votes')
          .first()
        votes = Number(count?.votes ?? 0)
        if (votes < KICK_VOTES_FOR_BAN) {
          return { targetId: target.id as number, banned: false, votes }
        }
      }

      // Ban: remove the user from the channel and cancel any invitation.
      await trx
        .insertQuery()
        .table('channel_bans')
        .insert({ channel_id: channelId, user_id: target.id, kicked_by: user.id })
        .onConflict(['channel_id', 'user_id'])
        .ignore()
      await trx
        .from('channel_members')
        .where({ channel_id: channelId, user_id: target.id })
        .delete()
      await trx.from('invites').where({ channel_id: channelId, receiver_id: target.id }).delete()

      return { targetId: target.id as number, banned: true, votes }
    })

    if (result.banned) {
      socketConnections.revokeChannelAccess(channelId, [result.targetId])
      socketConnections.channelsChanged(await memberIds(db, channelId))
    }
    return response.ok({
      banned: result.banned,
      votes: result.votes,
      votesNeeded: KICK_VOTES_FOR_BAN,
    })
  }

  /**
   * DELETE /account/channels/:id/membership
   * A member leaves the channel. When the owner leaves, the channel is deleted.
   */
  async leave({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channelId = requireId(params.id, 'channel')

    const { deleted, members } = await db.transaction(async (trx) => {
      const channel = await lockChannel(trx, channelId)
      // Read the members first: after a delete they are gone.
      const ids = await memberIds(trx, channelId)

      if (channel.owner_id === user.id) {
        // Members, messages and invitations are removed by ON DELETE CASCADE.
        await trx.from('channels').where('id', channelId).delete()
        return { deleted: true, members: ids }
      }

      const membership = await findMembership(trx, channelId, user.id)
      if (!membership) {
        throw new RequestException('You are not a member of this channel.', { status: 403 })
      }
      await trx.from('channel_members').where('id', membership.id).delete()
      return { deleted: false, members: ids }
    })

    if (deleted) {
      // The owner deleted the channel: it disappears for every member at once.
      socketConnections.revokeChannelAccess(channelId, members)
    } else {
      // The others see the new member list; the user's other tabs drop the channel.
      socketConnections.channelsChanged(members)
    }

    return response.noContent()
  }
}
