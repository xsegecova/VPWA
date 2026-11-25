<template>
  <q-toolbar class="q-py-sm">
    <q-input
      v-model="text"
      class="col"
      dense
      outlined
      placeholder="Type a message or /command"
      :error="!!commandError"
      :error-message="commandError"
      @keydown.up.prevent="move(-1)"
      @keydown.down.prevent="move(1)"
      @keydown.enter.prevent="enter"
    >
      <template #after>
        <q-btn round flat icon="send" color="primary" aria-label="Send" @click="submit" />
      </template>
      <q-menu
        :model-value="suggestions.length > 0"
        anchor="top left"
        self="bottom left"
        no-parent-event
        no-focus
        fit
      >
        <q-list dense>
          <q-item
            v-for="(command, index) in suggestions"
            :key="command.name"
            clickable
            :active="index === selected"
            active-class="bg-primary text-dark"
            @mouseenter="selected = index"
            @mousedown.prevent
            @click="pick(command.name)"
          >
            <q-item-section>{{ command.syntax }}</q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-input>
  </q-toolbar>
</template>

<script setup lang="ts">
import { useTerminal } from '@/composables/useTerminal'

const { text, selected, suggestions, commandError, move, pick, enter, submit } = useTerminal()
</script>
