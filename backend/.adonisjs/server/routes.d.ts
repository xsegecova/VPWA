import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'auth.new_account.store': { paramsTuple?: []; params?: {} }
    'auth.access_tokens.store': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'profile.profile.update_status': { paramsTuple?: []; params?: {} }
    'profile.profile.update_preferences': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
    'profile.channels.index': { paramsTuple?: []; params?: {} }
    'profile.channels.store': { paramsTuple?: []; params?: {} }
    'profile.channels.mark_read': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.revoke': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.kick': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.leave': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.index': { paramsTuple?: []; params?: {} }
    'profile.invites.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.accept': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  POST: {
    'auth.new_account.store': { paramsTuple?: []; params?: {} }
    'auth.access_tokens.store': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
    'profile.channels.store': { paramsTuple?: []; params?: {} }
    'profile.channels.mark_read': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.revoke': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.kick': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.accept': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  GET: {
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'profile.channels.index': { paramsTuple?: []; params?: {} }
    'profile.invites.index': { paramsTuple?: []; params?: {} }
  }
  HEAD: {
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'profile.channels.index': { paramsTuple?: []; params?: {} }
    'profile.invites.index': { paramsTuple?: []; params?: {} }
  }
  PATCH: {
    'profile.profile.update_status': { paramsTuple?: []; params?: {} }
    'profile.profile.update_preferences': { paramsTuple?: []; params?: {} }
  }
  DELETE: {
    'profile.channels.leave': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}