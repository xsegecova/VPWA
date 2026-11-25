import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.string('first_name').notNullable()
      table.string('last_name').notNullable()
      table.string('email', 254).notNullable().unique()
      table.string('password').notNullable()
      table.string('nickname').notNullable().unique()
      table.string('avatar').nullable()
      // 0 = offline, 1 = online, 2 = do not disturb.
      table.smallint('status').notNullable().defaultTo(0).checkBetween([0, 2])
      table.boolean('notifications_direct_only').notNullable().defaultTo(false) // notify only about messages that mention the user
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.timestamp('updated_at', { useTz: true }).nullable()
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
