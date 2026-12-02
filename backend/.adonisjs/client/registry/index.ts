/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

export type { Route, Path } from './schema.d.ts'

const placeholder: any = {}

const routes = {
  'auth.new_account.store': {
    methods: ["POST"],
    pattern: '/api/v1/auth/signup',
    tokens: [[0,"api"],[0,"v1"],[0,"auth"],[0,"signup"]],
    types: placeholder as Registry['auth.new_account.store']['types'],
  },
  'auth.access_tokens.store': {
    methods: ["POST"],
    pattern: '/api/v1/auth/login',
    tokens: [[0,"api"],[0,"v1"],[0,"auth"],[0,"login"]],
    types: placeholder as Registry['auth.access_tokens.store']['types'],
  },
  'profile.profile.show': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/account/profile',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"profile"]],
    types: placeholder as Registry['profile.profile.show']['types'],
  },
  'profile.profile.update_status': {
    methods: ["PATCH"],
    pattern: '/api/v1/account/status',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"status"]],
    types: placeholder as Registry['profile.profile.update_status']['types'],
  },
  'profile.profile.update_preferences': {
    methods: ["PATCH"],
    pattern: '/api/v1/account/preferences',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"preferences"]],
    types: placeholder as Registry['profile.profile.update_preferences']['types'],
  },
  'profile.access_tokens.destroy': {
    methods: ["POST"],
    pattern: '/api/v1/account/logout',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"logout"]],
    types: placeholder as Registry['profile.access_tokens.destroy']['types'],
  },
  'profile.channels.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/account/channels',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"]],
    types: placeholder as Registry['profile.channels.index']['types'],
  },
  'profile.channels.store': {
    methods: ["POST"],
    pattern: '/api/v1/account/channels',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"]],
    types: placeholder as Registry['profile.channels.store']['types'],
  },
  'profile.channels.mark_read': {
    methods: ["POST"],
    pattern: '/api/v1/account/channels/:id/read',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"],[1,"id"],[0,"read"]],
    types: placeholder as Registry['profile.channels.mark_read']['types'],
  },
  'profile.channels.revoke': {
    methods: ["POST"],
    pattern: '/api/v1/account/channels/:id/revoke',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"],[1,"id"],[0,"revoke"]],
    types: placeholder as Registry['profile.channels.revoke']['types'],
  },
  'profile.channels.kick': {
    methods: ["POST"],
    pattern: '/api/v1/account/channels/:id/kick',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"],[1,"id"],[0,"kick"]],
    types: placeholder as Registry['profile.channels.kick']['types'],
  },
  'profile.channels.leave': {
    methods: ["DELETE"],
    pattern: '/api/v1/account/channels/:id/membership',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"],[1,"id"],[0,"membership"]],
    types: placeholder as Registry['profile.channels.leave']['types'],
  },
  'profile.invites.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/account/invites',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"invites"]],
    types: placeholder as Registry['profile.invites.index']['types'],
  },
  'profile.invites.store': {
    methods: ["POST"],
    pattern: '/api/v1/account/channels/:id/invites',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"channels"],[1,"id"],[0,"invites"]],
    types: placeholder as Registry['profile.invites.store']['types'],
  },
  'profile.invites.accept': {
    methods: ["POST"],
    pattern: '/api/v1/account/invites/:id/accept',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"invites"],[1,"id"],[0,"accept"]],
    types: placeholder as Registry['profile.invites.accept']['types'],
  },
  'profile.invites.destroy': {
    methods: ["DELETE"],
    pattern: '/api/v1/account/invites/:id',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"invites"],[1,"id"]],
    types: placeholder as Registry['profile.invites.destroy']['types'],
  },
} as const satisfies Record<string, AdonisEndpoint>

export { routes }

export const registry = {
  routes,
  $tree: {} as ApiDefinition,
}

declare module '@tuyau/core/types' {
  export interface UserRegistry {
    routes: typeof routes
    $tree: ApiDefinition
  }
}
