import vine from '@vinejs/vine'

export const createInviteValidator = vine.create({
  nickname: vine.string().trim().minLength(1).maxLength(255), // nickname of the invited user
})
