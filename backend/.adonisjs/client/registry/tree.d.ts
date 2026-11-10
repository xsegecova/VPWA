/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  auth: {
    newAccount: {
      store: typeof routes['auth.new_account.store']
    }
    accessTokens: {
      store: typeof routes['auth.access_tokens.store']
    }
  }
  profile: {
    channels: {
      index: typeof routes['profile.channels.index']
      store: typeof routes['profile.channels.store']
      leave: typeof routes['profile.channels.leave']
    }
    invites: {
      index: typeof routes['profile.invites.index']
      accept: typeof routes['profile.invites.accept']
      destroy: typeof routes['profile.invites.destroy']
      store: typeof routes['profile.invites.store']
    }
    profile: {
      show: typeof routes['profile.profile.show']
    }
    accessTokens: {
      destroy: typeof routes['profile.access_tokens.destroy']
    }
  }
}
