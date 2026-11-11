import User from '#models/user'
import { loginValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import UserTransformer from '#transformers/user_transformer'
import socketConnections from '#services/socket_connections'

export default class AccessTokensController {
  async store({ request, serialize }: HttpContext) {
    const { email, password } = await request.validateUsing(loginValidator) //validates recieved information

    const user = await User.verifyCredentials(email, password) // verifies recived password  of existing user with stored hash
    const token = await User.accessTokens.create(user) // if verifc. successful creteas new token
    //send back to frontend
    return serialize({
      user: UserTransformer.transform(user),
      token: token.value!.release(),
    })
  }

  async destroy({ auth }: HttpContext) {
    const user = auth.getUserOrFail()
    if (user.currentAccessToken) {
      await User.accessTokens.delete(user, user.currentAccessToken.identifier)
      socketConnections.disconnectToken(String(user.currentAccessToken.identifier))
    }

    return {
      message: 'Logged out successfully',
    }
  }
}
