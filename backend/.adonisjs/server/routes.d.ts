import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'auth.new_account.store': { paramsTuple?: []; params?: {} }
    'auth.access_tokens.store': { paramsTuple?: []; params?: {} }
    'profile.channels.index': { paramsTuple?: []; params?: {} }
    'profile.channels.store': { paramsTuple?: []; params?: {} }
    'profile.invites.index': { paramsTuple?: []; params?: {} }
    'profile.invites.accept': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.leave': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
  }
  POST: {
    'auth.new_account.store': { paramsTuple?: []; params?: {} }
    'auth.access_tokens.store': { paramsTuple?: []; params?: {} }
    'profile.channels.store': { paramsTuple?: []; params?: {} }
    'profile.invites.accept': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.invites.store': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.access_tokens.destroy': { paramsTuple?: []; params?: {} }
  }
  GET: {
    'profile.channels.index': { paramsTuple?: []; params?: {} }
    'profile.invites.index': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
  }
  HEAD: {
    'profile.channels.index': { paramsTuple?: []; params?: {} }
    'profile.invites.index': { paramsTuple?: []; params?: {} }
    'profile.profile.show': { paramsTuple?: []; params?: {} }
  }
  DELETE: {
    'profile.invites.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'profile.channels.leave': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}