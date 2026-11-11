import vine from '@vinejs/vine'

export const createChannelValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(255),
  isPrivate: vine.boolean(),
})

export const revokeChannelMemberValidator = vine.create({
  nickname: vine.string().trim().minLength(1).maxLength(255),
})
