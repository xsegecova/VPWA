import type User from '#models/user'
import { BaseTransformer } from '@adonisjs/core/transformers'

// The user fields that are sent to the frontend (the password never is).
export default class UserTransformer extends BaseTransformer<User> {
  toObject() {
    return this.pick(this.resource, [
      'id',
      'fullName',
      'firstName',
      'lastName',
      'nickname',
      'avatar',
      'status',
      'notificationsDirectOnly',
      'email',
      'createdAt',
      'updatedAt',
      'initials',
    ])
  }
}
