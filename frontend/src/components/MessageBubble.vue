<template>
  <div
    class="message-wrapper"
    :class="{
      'received-message': message.fromUser !== currentUser,
      'mentioned-message': isMentioned,
    }"
  >
    <div class="message-name">{{ message.fromUser }}</div>
    <div class="user-message">{{ message.text }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Message } from '@/composables/tempBackend'
import { messageMentionsUser } from '@/utils/mentions'

const props = defineProps<{
  message: Pick<Message, 'fromUser' | 'text'>
  currentUser: string
}>()

const isMentioned = computed(() => messageMentionsUser(props.message.text, props.currentUser))
</script>

<style scoped>
.message-wrapper {
  min-width: 0;
  margin-bottom: 12px;
}

.message-name {
  text-align: left;
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: bold;
}

.user-message {
  width: fit-content;
  max-width: 75%;
  min-width: 0;
  margin-right: auto;
  padding: 10px 14px;
  box-sizing: border-box;
  background: #304329;
  color: #e6ebdf;
  border-radius: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.received-message .user-message {
  background: #293e3c;
  color: #e3eeeb;
}

.mentioned-message {
  padding: 8px;
  background: rgba(180, 255, 115, 0.12);
  border-left: 4px solid #b4ff73;
  border-radius: 6px;
}

.mentioned-message .user-message {
  background: #b4ff73;
  color: #17250e;
  box-shadow: 0 0 12px rgba(180, 255, 115, 0.15);
}
</style>
