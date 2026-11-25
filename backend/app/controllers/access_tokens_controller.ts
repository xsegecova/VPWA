import User from '#models/user'
import { loginValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import UserTransformer from '#transformers/user_transformer'
import socketConnections from '#services/socket_connections'

export default class AccessTokensController {
  /**
   * POST /auth/login   { email, password }
   * Checks the password and returns a new access token.
   */
  async store({ request, serialize }: HttpContext) {
    const { email, password } = await request.validateUsing(loginValidator)

    // Throws 401 when the email or password is wrong.
    const user = await User.verifyCredentials(email, password)
    const token = await User.accessTokens.create(user)

    return serialize({
      user: UserTransformer.transform(user),
      token: token.value!.release(),
    })
  }

  /**
   * POST /account/logout
   * Deletes the current token and closes the sockets opened with it.
   */
  async destroy({ auth }: HttpContext) {
    const user = auth.getUserOrFail()
    if (user.currentAccessToken) {
      await User.accessTokens.delete(user, user.currentAccessToken.identifier)
      socketConnections.disconnectToken(String(user.currentAccessToken.identifier))
    }

    return { message: 'Logged out successfully' }
  }
}
