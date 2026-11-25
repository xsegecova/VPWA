import { Exception } from '@adonisjs/core/exceptions'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * Thrown when a request breaks one of the app's rules
 * (channel not found, no access, user already a member, ...).
 *
 * Usage:
 *   throw new RequestException('Channel does not exist.', { status: 404 })
 *
 * Adonis calls handle() for us, so the client gets the status code
 * and `{ message }`, which the frontend shows to the user.
 * Thrown inside db.transaction(), it also rolls the transaction back.
 */
export default class RequestException extends Exception {
  static status = 400

  async handle(error: this, ctx: HttpContext) {
    ctx.response.status(error.status).send({ message: error.message })
  }

  async report() {
    // Answers like "not found" or "no access" are normal use, so they are not logged.
  }
}
