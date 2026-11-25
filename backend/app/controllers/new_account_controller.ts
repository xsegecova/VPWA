import User from '#models/user'
import { signupValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import UserTransformer from '#transformers/user_transformer'

export default class NewAccountController {
  /**
   * POST /auth/signup   { firstName, lastName, nickname, email, password, passwordConfirmation }
   * Creates the account and logs the user in right away.
   */
  async store({ request, serialize }: HttpContext) {
    const { firstName, lastName, nickname, email, password } =
      await request.validateUsing(signupValidator)

    // The password is hashed by the model before it is saved.
    // New users start online (status 1); the database default is offline (0).
    const user = await User.create({
      firstName,
      lastName,
      nickname,
      email,
      password,
      status: 1,
    })
    const token = await User.accessTokens.create(user)

    return serialize({
      user: UserTransformer.transform(user),
      token: token.value!.release(),
    })
  }
}
