import type { ApplicationService } from '@adonisjs/core/types'

/** A channel with no new message for this many days is deleted. */
const INACTIVE_DAYS = 30
/** How often the server looks for inactive channels. */
const CHECK_EVERY_MS = 60 * 60 * 1000 // 1 hour

/**
 * Deletes channels that have been inactive for 30 days.
 *
 * A channel is inactive when its last message (channels.last_message_at)
 * is older than 30 days. A channel with no message at all counts from
 * the day it was created. The check runs when the server starts and then
 * every hour. Members get `channel:revoked`, so the channel disappears
 * from their list right away.
 */
export default class ChannelCleanupProvider {
  private timer?: ReturnType<typeof setInterval>

  constructor(protected app: ApplicationService) {}

  async ready() {
    // The db service needs a booted app, so it is imported here and not at the top.
    const { default: db } = await import('@adonisjs/lucid/services/db')
    const { default: socketConnections } = await import('#services/socket_connections')
    const { memberIds } = await import('#services/channel_access')
    const logger = await this.app.container.make('logger')

    const isInactiveSql = 'COALESCE(last_message_at, created_at) < ?'

    async function deleteInactiveChannels() {
      const cutoff = new Date(Date.now() - INACTIVE_DAYS * 24 * 60 * 60 * 1000)
      const candidates = await db.from('channels').whereRaw(isInactiveSql, [cutoff]).select('id')

      let deleted = 0
      for (const { id } of candidates) {
        const members = await db.transaction(async (trx) => {
          // Lock the channel and check again: a message may have arrived meanwhile.
          // (Sending a message locks the channel too, so the two cannot overlap.)
          const channel = await trx
            .from('channels')
            .where('id', id)
            .whereRaw(isInactiveSql, [cutoff])
            .forUpdate()
            .first()
          if (!channel) return null

          // Read the members first: after the delete they are gone.
          const ids = await memberIds(trx, id)
          // Messages, members and invitations are removed by ON DELETE CASCADE.
          await trx.from('channels').where('id', id).delete()
          return ids
        })

        if (members) {
          socketConnections.revokeChannelAccess(id, members)
          deleted++
        }
      }

      if (deleted > 0) {
        logger.info(`Deleted ${deleted} channel(s) inactive for ${INACTIVE_DAYS} days`)
      }
    }

    // One failed run (for example the database is briefly down) must not stop the next ones.
    const run = () => {
      deleteInactiveChannels().catch((error) => {
        logger.error({ err: error }, 'Deleting inactive channels failed')
      })
    }

    run()
    this.timer = setInterval(run, CHECK_EVERY_MS)
  }

  async shutdown() {
    clearInterval(this.timer)
  }
}
