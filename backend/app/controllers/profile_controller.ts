import UserTransformer from '#transformers/user_transformer'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { notificationPreferencesValidator, statusValidator } from '#validators/user'
import socketConnections from '#services/socket_connections'

export default class ProfileController {
  /**
   * GET /account/profile
   * The logged-in user.
   */
  async show({ auth, serialize }: HttpContext) {
    return serialize(UserTransformer.transform(auth.getUserOrFail()))
  }

  /** PATCH /account/preferences - persist settings and update the user's other tabs. */
  async updatePreferences({ auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const { notificationsDirectOnly } = await request.validateUsing(
      notificationPreferencesValidator
    )
    user.notificationsDirectOnly = notificationsDirectOnly
    await user.save()
    socketConnections.emitToUsers([user.id], 'user:preferences', { notificationsDirectOnly })
    return response.ok({ notificationsDirectOnly })
  }

  /**
   * PATCH /account/status   { status }
   * Saves the user's status: 0 = offline, 1 = online, 2 = do not disturb.
   * Everyone who shares a channel with the user gets the `user:status` event,
   * so the member list (/list) updates right away.
   */
  async updateStatus({ auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const { status } = await request.validateUsing(statusValidator)

    user.status = status
    await user.save()

    const peers = await db
      .from('channel_members')
      .whereIn(
        'channel_id',
        db.from('channel_members').select('channel_id').where('user_id', user.id)
      )
      .distinct('user_id')

    // The user's own id is included too, so their other open tabs update as well.
    socketConnections.emitToUsers([user.id, ...peers.map((peer) => peer.user_id)], 'user:status', {
      nickname: user.nickname,
      status,
    })

    return response.ok({ status })
  }
}
