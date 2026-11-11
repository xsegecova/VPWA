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
      store: typeof routes['profile.channels.store']
      markRead: typeof routes['profile.channels.mark_read']
      revoke: typeof routes['profile.channels.revoke']
      index: typeof routes['profile.channels.index']
      leave: typeof routes['profile.channels.leave']
    }
    invites: {
      store: typeof routes['profile.invites.store']
      accept: typeof routes['profile.invites.accept']
      index: typeof routes['profile.invites.index']
      destroy: typeof routes['profile.invites.destroy']
    }
    accessTokens: {
      destroy: typeof routes['profile.access_tokens.destroy']
    }
    profile: {
      show: typeof routes['profile.profile.show']
    }
  }
}
