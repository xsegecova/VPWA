import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import RequestException from '#exceptions/request_exception'

/** Anything that can run a query: the `db` service or a transaction. */
type QueryClient = Pick<QueryClientContract, 'from'>

/**
 * Reads an id from a route param ("12") or a socket payload (12).
 * Throws 400 when it is not a positive whole number.
 */
export function requireId(value: unknown, what: string): number {
  const id = typeof value === 'string' ? Number(value) : value
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
    throw new RequestException(`Invalid ${what} ID.`, { status: 400 })
  }
  return id
}

/**
 * Loads a channel and locks its row until the transaction ends.
 * Join, leave, invite and send all lock the channel first, so two of them
 * can never run on the same channel at the same time.
 */
export async function lockChannel(trx: QueryClient, channelId: number) {
  const channel = await trx.from('channels').where('id', channelId).forUpdate().first()
  if (!channel) throw new RequestException('Channel does not exist.', { status: 404 })
  return channel
}

/** The user's row in channel_members, or null when they are not a member. */
export function findMembership(client: QueryClient, channelId: number, userId: number) {
  return client.from('channel_members').where({ channel_id: channelId, user_id: userId }).first()
}

export async function isBanned(client: QueryClient, channelId: number, userId: number) {
  const ban = await client
    .from('channel_bans')
    .where({ channel_id: channelId, user_id: userId })
    .first()
  return Boolean(ban)
}

/** True when the user is a member of the channel and is not banned from it. */
export async function isActiveMember(client: QueryClient, channelId: number, userId: number) {
  const membership = await findMembership(client, channelId, userId)
  return Boolean(membership) && !(await isBanned(client, channelId, userId))
}

/**
 * Returns the user's membership row.
 * Throws 403 when they are not a member or are banned.
 */
export async function requireAccess(
  client: QueryClient,
  channelId: number,
  userId: number,
  message = 'You do not have access to this channel.'
) {
  const membership = await findMembership(client, channelId, userId)
  if (!membership || (await isBanned(client, channelId, userId))) {
    throw new RequestException(message, { status: 403 })
  }
  return membership
}

/** Ids of everyone who is a member of the channel. */
export async function memberIds(client: QueryClient, channelId: number): Promise<number[]> {
  const rows = await client.from('channel_members').where('channel_id', channelId).select('user_id')
  return rows.map((row) => row.user_id)
}
