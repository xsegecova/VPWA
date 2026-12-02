/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| Every route starts with /api/v1. Live chat (sending and loading messages)
| runs over socket.io instead, see providers/socket_provider.ts.
|
*/

import { middleware } from '#start/kernel'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'

const ChannelsController = () => import('#controllers/channels_controller')
const InvitesController = () => import('#controllers/invites_controller')

router
  .group(() => {
    // Anyone: create an account or log in.
    router
      .group(() => {
        router.post('signup', [controllers.NewAccount, 'store'])
        router.post('login', [controllers.AccessTokens, 'store'])
      })
      .prefix('auth')
      .as('auth')

    // Logged-in users only (Authorization: Bearer <token>).
    router
      .group(() => {
        router.get('profile', [controllers.Profile, 'show'])
        router.patch('status', [controllers.Profile, 'updateStatus'])
        router.patch('preferences', [controllers.Profile, 'updatePreferences'])
        router.post('logout', [controllers.AccessTokens, 'destroy'])

        router.get('channels', [ChannelsController, 'index'])
        router.post('channels', [ChannelsController, 'store'])
        router.post('channels/:id/read', [ChannelsController, 'markRead'])
        router.post('channels/:id/revoke', [ChannelsController, 'revoke'])
        router.post('channels/:id/kick', [ChannelsController, 'kick'])
        router.delete('channels/:id/membership', [ChannelsController, 'leave'])

        router.get('invites', [InvitesController, 'index'])
        router.post('channels/:id/invites', [InvitesController, 'store'])
        router.post('invites/:id/accept', [InvitesController, 'accept'])
        router.delete('invites/:id', [InvitesController, 'destroy'])
      })
      .prefix('account')
      .as('profile')
      .use(middleware.auth())
  })
  .prefix('/api/v1')
