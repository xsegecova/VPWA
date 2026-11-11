/** Match a complete nickname, without treating email addresses as mentions. */
export function messageMentionsUser(text: string, nickname: string): boolean {
  if (!nickname.trim()) return false

  const escapedNickname = nickname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[\\s([{])@${escapedNickname}(?=$|\\s|[.,!?;:)}\\]]+(?=\\s|$))`, 'u').test(
    text,
  )
}
