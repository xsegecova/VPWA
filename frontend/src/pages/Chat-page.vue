<template>
  <q-page :style-fn="fillScreen" class="column no-wrap">
    <div v-if="!channel" class="col flex flex-center text-grey">
      Select, join or create a channel to start chatting.
    </div>

    <template v-else>
      <q-toolbar>
        <q-space />
        <q-btn
          flat
          no-caps
          icon-right="settings"
          :label="channel.name"
          @click="showChannelInfo = true"
        />
      </q-toolbar>

      <div ref="scroller" class="col scroll q-px-md" @scroll="onScroll">
        <q-banner v-if="channel.history.error" dense class="text-negative">
          {{ channel.history.error }}
          <template #action>
            <q-btn flat label="Retry" @click="retry" />
          </template>
        </q-banner>

        <div v-if="!channel.history.loaded" class="flex flex-center q-pa-md">
          <q-spinner-dots color="primary" size="28px" />
        </div>
        <q-infinite-scroll
          v-else
          ref="infiniteScroll"
          :key="channel.id"
          reverse
          :scroll-target="scroller ?? undefined"
          :offset="120"
          @load="loadOlder"
        >
          <template #loading>
            <div class="row justify-center q-my-md">
              <q-spinner-dots color="primary" size="28px" />
            </div>
          </template>
          <q-chat-message
            v-for="message in channel.messages"
            :key="message.id"
            :name="message.nickname"
            :text="[message.text]"
            :stamp="formatTime(message.createdAt)"
            :sent="message.nickname === me"
            v-bind="bubbleColors(message)"
          />
        </q-infinite-scroll>
      </div>

      <div v-if="typing.length > 0" class="q-px-md q-pb-sm text-caption text-grey">
        <q-btn
          v-for="draft in typing"
          :key="draft.nickname"
          flat
          dense
          no-caps
          size="sm"
          color="accent"
          :label="draft.nickname"
          @click="toggleDraft(draft.nickname)"
        >
          <q-tooltip>Show what {{ draft.nickname }} is typing</q-tooltip>
        </q-btn>
        {{ typing.length === 1 ? 'is' : 'are' }} typing…
        <div
          v-if="shownDraft"
          class="q-mt-xs q-pa-sm rounded-borders bg-grey-9 text-white text-body2"
        >
          <b>{{ shownDraft.nickname }}:</b> {{ shownDraft.text }}
        </div>
      </div>
    </template>

    <q-dialog v-model="showChannelInfo">
      <q-card v-if="channel" style="width: 400px; max-width: 90vw">
        <q-card-section class="row items-center no-wrap">
          <div>
            <div class="text-h6">{{ channel.name }}</div>
            <div class="text-caption text-grey">
              <q-icon :name="channel.isPrivate ? 'lock' : 'tag'" />
              {{ channel.isPrivate ? 'Private' : 'Public' }} channel · owned by {{ channel.owner }}
            </div>
          </div>
          <q-space />
          <q-btn flat round dense icon="close" aria-label="Close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-list>
          <q-item-label header>Members · {{ channel.people.length }}</q-item-label>
          <q-item v-for="member in channel.people" :key="member.nickname" dense>
            <q-item-section avatar>
              <q-avatar size="28px" color="grey-9" text-color="accent">
                {{ member.nickname.charAt(0).toUpperCase() }}
                <q-badge floating rounded :color="statusInfo(member.status).color" />
              </q-avatar>
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ member.nickname }}</q-item-label>
              <q-item-label caption>{{ statusInfo(member.status).label }}</q-item-label>
            </q-item-section>
            <q-item-section v-if="member.nickname === channel.owner" side>
              <q-icon name="key" color="accent" />
            </q-item-section>
          </q-item>
        </q-list>
        <q-card-actions align="right">
          <q-btn
            flat
            color="negative"
            :label="isOwner ? 'Delete channel' : 'Leave channel'"
            @click="confirmLeave"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar, type QInfiniteScroll } from 'quasar'
import { errorMessage } from '@/services/api'
import type { ApiMessage } from '@/services/messages'
import { useChannel } from '@/composables/useChannel'
import { statusInfo } from '@/types'
import { messageMentionsUser } from '@/utils/mentions'

const $q = useQuasar()
const {
  activeChannel: channel,
  isOwner,
  me,
  showChannelInfo,
  loadLatestMessages,
  loadOlderMessages,
  leave,
  typingInActiveChannel: typing,
} = useChannel()

const scroller = ref<HTMLDivElement | null>(null)
const infiniteScroll = ref<QInfiniteScroll | null>(null)
const nearBottom = ref(true)

// The member whose unsent text is shown under "is typing…" (null = none).
const shownDraftOf = ref<string | null>(null)
const shownDraft = computed(
  () => typing.value.find((draft) => draft.nickname === shownDraftOf.value) ?? null,
)

function toggleDraft(nickname: string) {
  shownDraftOf.value = shownDraftOf.value === nickname ? null : nickname
}

const fillScreen = (offset: number) => ({ height: `calc(100vh - ${offset}px)` })

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function bubbleColors(message: ApiMessage) {
  if (message.nickname !== me.value && messageMentionsUser(message.text, me.value)) {
    return { bgColor: 'accent', textColor: 'dark' }
  }
  return message.nickname === me.value
    ? { bgColor: 'primary', textColor: 'dark' }
    : { bgColor: 'grey-9', textColor: 'white' }
}

function onScroll() {
  const el = scroller.value
  if (el) nearBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight <= 24
}

function scrollToBottom() {
  void nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight }))
}

watch(
  () => channel.value?.id,
  () => {
    nearBottom.value = true
    shownDraftOf.value = null
    scrollToBottom()
  },
)

watch(
  () => channel.value?.messages.at(-1),
  (last, previous) => {
    if (last && last.id !== previous?.id && (nearBottom.value || last.nickname === me.value)) {
      scrollToBottom()
    }
  },
)

const loadOlder: NonNullable<QInfiniteScroll['$props']['onLoad']> = async (_index, done) => {
  const current = channel.value
  if (!current) return done(true)
  const instance = infiniteScroll.value
  const ok = await loadOlderMessages(current)
  if (channel.value !== current || infiniteScroll.value !== instance) return
  done(!ok || !current.history.hasMore)
}

function retry() {
  const current = channel.value
  if (!current) return
  if (current.history.loaded) {
    current.history.error = ''
    infiniteScroll.value?.resume()
    infiniteScroll.value?.trigger()
  } else {
    void loadLatestMessages(current)
  }
}

function confirmLeave() {
  const current = channel.value
  if (!current) return
  $q.dialog({
    title: isOwner.value ? 'Delete channel?' : 'Leave channel?',
    message: isOwner.value
      ? `This will permanently delete ${current.name}.`
      : `You will leave ${current.name}.`,
    cancel: true,
    ok: { label: isOwner.value ? 'Delete' : 'Leave', color: 'negative' },
  }).onOk(async () => {
    try {
      await leave()
    } catch (error) {
      $q.notify({ type: 'negative', message: errorMessage(error, 'Could not leave the channel') })
    }
  })
}
</script>
