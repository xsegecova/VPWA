import { ChannelSchema } from '#database/schema'
import User from '#models/user'
import { belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'

export default class Channel extends ChannelSchema {
  @belongsTo(() => User, { foreignKey: 'ownerId' }) // the user who created the channel
  declare owner: BelongsTo<typeof User>
}
