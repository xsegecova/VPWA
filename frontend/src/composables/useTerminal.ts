import { computed, ref, watch } from 'vue'
import { Notify } from 'quasar'
import { useChannel } from './useChannel'

type Command = {
  name: string
  syntax: string
  /** Number of required arguments. */
  args: number
  run: (args: string[]) => unknown
}

export function useTerminal() {
  const chat = useChannel()
  const text = ref('')
  const selected = ref(0)

  const commands: Command[] = [
    {
      name: '/join',
      syntax: '/join {channelName} [private]',
      args: 1,
      run: ([name, visibility]) => {
        if (visibility && visibility !== 'private') throw usage('/join {channelName} [private]')
        return chat.join(name!, visibility === 'private')
      },
    },
    { name: '/invite', syntax: '/invite {nickname}', args: 1, run: ([nick]) => chat.invite(nick!) },
    { name: '/revoke', syntax: '/revoke {nickname}', args: 1, run: ([nick]) => chat.revoke(nick!) },
    {
      name: '/kick',
      syntax: '/kick {nickname}',
      args: 1,
      run: async ([nick]) => {
        const result = await chat.kick(nick!)
        if (result.banned) {
          Notify.create({ type: 'positive', message: `${nick} was banned from the channel.` })
        } else {
          Notify.create({
            type: 'info',
            message: `Kick vote for ${nick}: ${result.votes} of ${result.votesNeeded}.`,
          })
        }
      },
    },
    { name: '/leave', syntax: '/leave', args: 0, run: () => chat.leave() },
    { name: '/cancel', syntax: '/cancel', args: 0, run: () => chat.leave() },
    {
      name: '/quit',
      syntax: '/quit',
      args: 0,
      run: () => {
        if (!chat.isOwner.value) throw new Error('Only the channel owner can delete the channel')
        return chat.leave()
      },
    },
    {
      name: '/list',
      syntax: '/list',
      args: 0,
      run: () => {
        if (!chat.activeChannel.value) throw new Error('Open a channel first')
        chat.showChannelInfo.value = true
      },
    },
  ]

  // The menu is shown only while the command name is being typed.
  const suggestions = computed(() =>
    /^\/\S*$/.test(text.value) ? commands.filter((c) => c.name.startsWith(text.value)) : [],
  )

  watch(text, () => {
    chat.commandError.value = ''
    selected.value = 0
  })

  // Others see what is being typed ("X is typing..."). To keep traffic low the
  // text is sent at most every 300 ms. A /command is private, so it is not shown.
  let draftTimer: ReturnType<typeof setTimeout> | undefined
  watch(text, () => {
    if (draftTimer) return
    draftTimer = setTimeout(() => {
      draftTimer = undefined
      chat.shareDraft(text.value.startsWith('/') ? '' : text.value.trim())
    }, 300)
  })

  function usage(syntax: string) {
    return new Error(`Usage: ${syntax}`)
  }

  function move(step: number) {
    const next = selected.value + step
    if (next >= 0 && next < suggestions.value.length) selected.value = next
  }

  function pick(name: string) {
    text.value = `${name} `
  }

  async function submit() {
    const input = text.value.trim()
    if (!input) return
    try {
      if (chat.userStatus.value === 0) throw new Error('You are offline. Change your status first.')
      if (!input.startsWith('/')) {
        await chat.send(input)
      } else {
        const [name, ...args] = input.split(/\s+/)
        const command = commands.find((c) => c.name === name)
        if (!command) throw new Error(`Unknown command ${name}`)
        if (args.length < command.args) throw usage(command.syntax)
        await command.run(args)
      }
      text.value = ''
    } catch (error) {
      chat.commandError.value = error instanceof Error ? error.message : 'Command failed'
    }
  }

  function enter() {
    const suggestion = suggestions.value[selected.value]
    if (suggestion) pick(suggestion.name)
    else void submit()
  }

  return { text, selected, suggestions, commandError: chat.commandError, move, pick, enter, submit }
}
