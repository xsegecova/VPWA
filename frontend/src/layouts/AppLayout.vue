<template>
  <q-layout view="hHh lpR fFf">
    <q-header bordered class="bg-dark">
      <q-toolbar>
        <q-btn flat round dense icon="menu" aria-label="Toggle chats" @click="drawer = !drawer" />
        <q-avatar size="34px" class="q-ml-sm">
          <img src="/serpent.png" alt="Serpent logo" />
        </q-avatar>
        <q-toolbar-title>
          <span class="gt-xs">Serpent · {{ me }}</span>
        </q-toolbar-title>

        <q-btn-dropdown flat no-caps>
          <template #label>
            <q-icon name="circle" size="10px" :color="currentStatus.color" class="q-mr-sm" />
            {{ currentStatus.label }}
          </template>
          <q-list>
            <q-item
              v-for="status in statuses"
              :key="status.value"
              clickable
              v-close-popup
              :active="userStatus === status.value"
              @click="changeStatus(status.value)"
            >
              <q-item-section avatar>
                <q-icon name="circle" size="12px" :color="status.color" />
              </q-item-section>
              <q-item-section>{{ status.label }}</q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>

        <q-btn flat round dense icon="settings" aria-label="Settings">
          <q-menu>
            <q-list style="min-width: 260px">
              <q-item tag="label" v-ripple>
                <q-item-section>
                  <q-item-label>Only mentions</q-item-label>
                  <q-item-label caption>Show activity only when mentioned</q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-toggle
                    :model-value="notificationsDirectOnly"
                    :disable="savingPreference"
                    @update:model-value="changeNotificationPreference"
                  />
                </q-item-section>
              </q-item>
              <q-item clickable @click="enableNotifications">
                <q-item-section>
                  <q-item-label>Desktop notifications</q-item-label>
                  <q-item-label caption>Show notifications outside the app</q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-icon
                    :name="notificationsAllowed ? 'notifications_active' : 'notifications_none'"
                    :color="notificationsAllowed ? 'positive' : 'grey'"
                  />
                </q-item-section>
              </q-item>
              <q-separator />
              <q-item clickable v-close-popup class="text-negative" @click="confirmLogout">
                <q-item-section avatar><q-icon name="logout" /></q-item-section>
                <q-item-section>Log out</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-toolbar>
    </q-header>

    <ChannelDrawer v-model="drawer" />

    <q-page-container>
      <router-view />
    </q-page-container>

    <q-footer bordered class="bg-dark">
      <ChatCommandInput />
    </q-footer>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useQuasar } from 'quasar'
import { useRouter } from 'vue-router'
import { statuses, type UserStatus } from '@/types'
import { errorMessage } from '@/services/api'
import { useChannel } from '@/composables/useChannel'
import ChannelDrawer from '@/components/ChannelDrawer.vue'
import ChatCommandInput from '@/components/ChatCommandInput.vue'

const $q = useQuasar()
const router = useRouter()
const {
  me,
  userStatus,
  setStatus,
  notificationsDirectOnly,
  setNotificationPreference,
  start,
  stop,
  logout,
} = useChannel()

const drawer = ref(false)
const savingPreference = ref(false)

async function changeNotificationPreference(value: boolean) {
  if (savingPreference.value) return
  savingPreference.value = true
  try {
    await setNotificationPreference(value)
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: errorMessage(error, 'Could not save notification preference'),
    })
  } finally {
    savingPreference.value = false
  }
}
const notificationsAllowed = ref(
  typeof Notification !== 'undefined' && Notification.permission === 'granted',
)
const currentStatus = computed(
  () => statuses.find((status) => status.value === userStatus.value) ?? statuses[0],
)

onMounted(start)
onUnmounted(stop)

async function enableNotifications() {
  if (typeof Notification === 'undefined') return
  notificationsAllowed.value = (await Notification.requestPermission()) === 'granted'
}

async function changeStatus(status: UserStatus) {
  try {
    await setStatus(status)
  } catch (error) {
    $q.notify({ type: 'negative', message: errorMessage(error, 'Could not change your status') })
  }
}

function confirmLogout() {
  $q.dialog({
    title: 'Log out?',
    message: 'Are you sure you want to end your current session?',
    cancel: true,
    ok: { label: 'Log out', color: 'negative' },
  }).onOk(async () => {
    try {
      await logout()
      await router.push('/')
    } catch (error) {
      $q.notify({ type: 'negative', message: errorMessage(error, 'Could not log out') })
    }
  })
}
</script>
