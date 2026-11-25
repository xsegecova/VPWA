<template>
  <q-drawer v-model="open" show-if-above bordered side="left">
    <q-toolbar>
      <q-toolbar-title>Chats</q-toolbar-title>
      <q-btn
        flat
        round
        dense
        icon="add"
        color="accent"
        aria-label="Create channel"
        @click="openCreate"
      >
        <q-tooltip>Create channel</q-tooltip>
      </q-btn>
    </q-toolbar>
    <q-separator />

    <q-list v-if="invites.length > 0" separator>
      <q-item-label header>New invitations</q-item-label>
      <q-item v-for="invite in invites" :key="invite.id">
        <q-item-section>
          <q-item-label lines="1">{{ invite.channel }}</q-item-label>
          <q-item-label caption>Invited by {{ invite.sender }}</q-item-label>
        </q-item-section>
        <q-item-section side>
          <div class="row no-wrap">
            <q-btn
              flat
              round
              dense
              icon="check"
              color="positive"
              aria-label="Accept invitation"
              :disable="pendingInviteIds.has(invite.id)"
              @click="answerInvite(invite, true)"
            />
            <q-btn
              flat
              round
              dense
              icon="close"
              color="negative"
              aria-label="Reject invitation"
              :disable="pendingInviteIds.has(invite.id)"
              @click="answerInvite(invite, false)"
            />
          </div>
        </q-item-section>
      </q-item>
      <q-separator />
    </q-list>

    <q-list>
      <q-item
        v-for="channel in sortedChannels"
        :key="channel.id"
        clickable
        :active="channel.id === activeChannelId"
        active-class="bg-grey-9 text-accent"
        @click="activeChannelId = channel.id"
      >
        <q-item-section>
          <q-item-label lines="1" :class="{ 'text-weight-bold': activity(channel) }">
            <q-icon v-if="channel.owner === me" name="key" color="accent" class="q-mr-xs" />
            <q-icon v-if="channel.isPrivate" name="lock" class="q-mr-xs" />
            {{ channel.name }}
          </q-item-label>
          <q-item-label
            v-if="preview(channel)"
            caption
            lines="1"
            :class="{ 'text-primary': preview(channel)?.mentionsMe }"
          >
            <b>{{ preview(channel)?.nickname }}:</b> {{ preview(channel)?.text }}
          </q-item-label>
        </q-item-section>
        <q-item-section v-if="activity(channel)" side>
          <q-badge
            :color="activity(channel) === 'mention' ? 'accent' : 'positive'"
            :label="activity(channel) === 'mention' ? '@' : 'new'"
          />
        </q-item-section>
      </q-item>
    </q-list>

    <q-dialog v-model="createOpen" :persistent="creating">
      <q-card style="width: 400px; max-width: 90vw">
        <q-form @submit="create">
          <q-card-section class="text-h6">Create a channel</q-card-section>
          <q-card-section class="q-pt-none">
            <q-input
              v-model.trim="newName"
              label="Channel name"
              autofocus
              :error="!!createError"
              :error-message="createError"
              @update:model-value="createError = ''"
            />
            <q-toggle v-model="newPrivate" label="Private channel" />
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat label="Cancel" :disable="creating" v-close-popup />
            <q-btn type="submit" color="primary" label="Create" :loading="creating" />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>
  </q-drawer>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { Channel } from '@/types'
import { errorMessage } from '@/services/api'
import { useChannel } from '@/composables/useChannel'
import { messageMentionsUser } from '@/utils/mentions'

const open = defineModel<boolean>({ required: true })

const {
  invites,
  pendingInviteIds,
  sortedChannels,
  activeChannelId,
  me,
  notificationsDirectOnly,
  isUnread,
  hasMention,
  answerInvite,
  join,
} = useChannel()

const createOpen = ref(false)
const creating = ref(false)
const newName = ref('')
const newPrivate = ref(false)
const createError = ref('')

/** The channel's last message, shown under its name in the list. */
function preview(channel: Channel) {
  const last = channel.messages.at(-1)
  if (!last) return null
  return {
    nickname: last.nickname,
    text: last.text,
    mentionsMe: messageMentionsUser(last.text, me.value),
  }
}

/** Which badge the channel shows: '@' for a mention, 'new' for unread messages. */
function activity(channel: Channel) {
  if (hasMention(channel)) return 'mention'
  if (isUnread(channel) && !notificationsDirectOnly.value) return 'new'
  return null
}

function openCreate() {
  newName.value = ''
  newPrivate.value = false
  createError.value = ''
  createOpen.value = true
}

async function create() {
  if (!newName.value) {
    createError.value = 'Channel name is required'
    return
  }
  creating.value = true
  try {
    await join(newName.value, newPrivate.value)
    createOpen.value = false
  } catch (error) {
    createError.value = errorMessage(error, 'Could not create channel')
  } finally {
    creating.value = false
  }
}
</script>
