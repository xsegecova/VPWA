import User from '#models/user'
import { signupValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import UserTransformer from '#transformers/user_transformer'

export default class NewAccountController {
  //context of the request from adonis
  async store({ request, serialize }: HttpContext) {
    const { firstName, lastName, nickname, email, password } =
      await request.validateUsing(signupValidator) //user validation by rules set in validator

    const user = await User.create({ firstName, lastName, nickname, email, password }) // new record in db
    const token = await User.accessTokens.create(user) // create token for new user
    //return respond
    return serialize({
      user: UserTransformer.transform(user), // select user inform. needed in frontend
      token: token.value!.release(), //text value of token needed for further work on frontend
    })
  }
}
