import vine from '@vinejs/vine'

/**
 * Shared rules for email and password.
 */
const email = () => vine.string().email().maxLength(254)
const password = () => vine.string().minLength(8).maxLength(32)

/**
 * Validator to use when performing self-signup
 */
export const signupValidator = vine.create({
  firstName: vine.string().trim().minLength(1).maxLength(255),
  lastName: vine.string().trim().minLength(1).maxLength(255),
  nickname: vine
    .string()
    .trim()
    .minLength(1)
    .maxLength(255)
    .unique({ table: 'users', column: 'nickname' }),
  email: email().unique({ table: 'users', column: 'email' }),
  password: password(),
  passwordConfirmation: password().sameAs('password'),
})

/**
 * Validator to use before validating user credentials
 * during login
 */
export const loginValidator = vine.create({
  email: email(),
  password: vine.string(),
})

/**
 * Validator for changing the user's status.
 * 0 = offline, 1 = online, 2 = do not disturb (same as users.status).
 */
export const statusValidator = vine.create({
  status: vine.enum([0, 1, 2] as const),
})

export const notificationPreferencesValidator = vine.create({
  notificationsDirectOnly: vine.boolean(),
})
