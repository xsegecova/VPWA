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
    profile: {
      show: typeof routes['profile.profile.show']
      updateStatus: typeof routes['profile.profile.update_status']
      updatePreferences: typeof routes['profile.profile.update_preferences']
    }
    accessTokens: {
      destroy: typeof routes['profile.access_tokens.destroy']
    }
    channels: {
      index: typeof routes['profile.channels.index']
      store: typeof routes['profile.channels.store']
      markRead: typeof routes['profile.channels.mark_read']
      revoke: typeof routes['profile.channels.revoke']
      kick: typeof routes['profile.channels.kick']
      leave: typeof routes['profile.channels.leave']
    }
    invites: {
      index: typeof routes['profile.invites.index']
      store: typeof routes['profile.invites.store']
      accept: typeof routes['profile.invites.accept']
      destroy: typeof routes['profile.invites.destroy']
    }
  }
}
