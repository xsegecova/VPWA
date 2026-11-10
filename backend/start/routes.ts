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
        router.get('channels', [ChannelsController, 'index'])
        router.post('channels', [ChannelsController, 'store'])
        router.get('invites', [InvitesController, 'index'])
        router.post('invites/:id/accept', [InvitesController, 'accept'])
        router.delete('invites/:id', [InvitesController, 'destroy'])
        router.post('channels/:id/invites', [InvitesController, 'store'])
        router.delete('channels/:id/membership', [ChannelsController, 'leave'])
        router.get('profile', [controllers.Profile, 'show'])
        router.post('logout', [controllers.AccessTokens, 'destroy'])
      })
      .prefix('account')
      .as('profile')
      .use(middleware.auth())
  })
  .prefix('/api/v1')
