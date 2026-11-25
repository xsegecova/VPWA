import vine from '@vinejs/vine'

export const createChannelValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(255),
  isPrivate: vine.boolean(),
})

/** The nickname of a channel member, used by /revoke and /kick. */
export const channelMemberValidator = vine.create({
  nickname: vine.string().trim().minLength(1).maxLength(255),
})
