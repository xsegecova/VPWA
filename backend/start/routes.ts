/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'

const ChannelsController = () => import('#controllers/channels_controller')
const InvitesController = () => import('#controllers/invites_controller')

router
  .group(() => {
    router
      .group(() => {
        router.post('signup', [controllers.NewAccount, 'store'])
        router.post('login', [controllers.AccessTokens, 'store'])
      })
      .prefix('auth')
      .as('auth')

    router
      .group(() => {
        router.post('channels', [ChannelsController, 'store'])
        router.post('channels/:id/read', [ChannelsController, 'markRead'])
        router.post('channels/:id/revoke', [ChannelsController, 'revoke'])
        router.post('channels/:id/invites', [InvitesController, 'store'])
        router.post('invites/:id/accept', [InvitesController, 'accept'])
        router.post('logout', [controllers.AccessTokens, 'destroy'])
        router.get('profile', [controllers.Profile, 'show'])
        router.get('invites', [InvitesController, 'index'])
        router.get('channels', [ChannelsController, 'index'])
        router.delete('invites/:id', [InvitesController, 'destroy'])
        router.delete('channels/:id/membership', [ChannelsController, 'leave'])
      })
      .prefix('account')
      .as('profile')
      .use(middleware.auth())
  })
  .prefix('/api/v1')
