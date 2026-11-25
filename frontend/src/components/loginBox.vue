<template>
  <q-card class="q-mt-lg self-center login-card">
    <q-card-section>
      <div class="text-h2 text-main">{{ title }}</div>
    </q-card-section>

    <q-separator />

    <q-form
      @submit="submit"
      @reset="reset"
      v-if="state != 'start'"
      class="text-input-main q-mx-lg q-mt-md"
    >
      <q-input
        v-if="state === 'register'"
        filled
        v-model="name"
        label="Name *"
        lazy-rules
        :rules="[(val) => (val && val.length > 0) || 'Please enter your name']"
      />
      <q-input
        v-if="state === 'register'"
        filled
        v-model="surname"
        label="Surname *"
        lazy-rules
        :rules="[(val) => (val && val.length > 0) || 'Please enter your surname']"
      />
      <q-input
        v-if="state === 'register'"
        filled
        v-model="nickname"
        label="Nickname *"
        lazy-rules
        :rules="[(val) => (val && val.length >= 5) || 'Nickname must be at least 5 characters']"
      />
      <q-input
        filled
        v-model="email"
        label="Email *"
        lazy-rules="ondemand"
        :rules="[
          (val) => (val && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) || 'Enter a valid email address',
        ]"
      />
      <q-input
        filled
        type="password"
        v-if="state === 'login'"
        v-model="password"
        label="Password *"
        lazy-rules
      />
      <q-input
        filled
        type="password"
        v-if="state === 'register'"
        v-model="password"
        label="Password *"
        lazy-rules
        :rules="[
          (val) => (val && val.length >= 8) || 'Minimum 8 characters',
          (val) => /[A-Z]/.test(val) || 'At least 1 uppercase letter',
          (val) => /[a-z]/.test(val) || 'At least 1 lowercase letter',
          (val) => /[0-9]/.test(val) || 'At least 1 number',
        ]"
      />
      <q-input
        filled
        v-if="state === 'register'"
        type="password"
        v-model="password2"
        label="Repeat password *"
        lazy-rules="ondemand"
        :rules="[(val) => (val && val === password) || 'Passwords do not match']"
      />
      <q-card-actions vertical>
        <span v-if="error" role="alert" class="text-negative">{{ error }}</span>
        <div>
          <q-btn flat class="text-muted q-mt-md" type="reset" :disable="loading" @click="error = ''"
            >Back</q-btn
          >
          <q-btn flat class="text-main q-mt-md float-right" type="submit" :loading="loading"
            >Submit</q-btn
          >
        </div>
      </q-card-actions>
    </q-form>

    <q-card-actions vertical>
      <q-btn flat class="text-main" v-if="state === 'start'" @click="state = 'login'">Login</q-btn>
      <q-btn flat class="text-main" v-if="state === 'start'" @click="state = 'register'"
        >Register</q-btn
      >
    </q-card-actions>
  </q-card>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { login, register } from '@/services/auth'

// database entries
const name = ref('')
const surname = ref('')
const nickname = ref('')
const email = ref('')
const password = ref('')
const password2 = ref('')

// components
const error = ref('')
const loading = ref(false)
const state = ref('start')
const router = useRouter()
const title = computed(() => {
  if (state.value === 'start') return 'Serpent'
  if (state.value === 'login') return 'Login'
  return 'Register'
})

async function submit() {
  if (loading.value || state.value === 'start') return
  error.value = ''
  loading.value = true

  try {
    if (state.value === 'register') {
      await register({
        firstName: name.value.trim(),
        lastName: surname.value.trim(),
        nickname: nickname.value.trim(),
        email: email.value.trim().toLowerCase(),
        password: password.value,
        passwordConfirmation: password2.value,
      })
    } else {
      await login(email.value.trim().toLowerCase(), password.value)
    }

    password.value = ''
    password2.value = ''
    await router.push('/dashboard')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not sign in. Please try again.'
  } finally {
    loading.value = false
  }
}

// reset UI
function reset() {
  name.value = ''
  surname.value = ''
  nickname.value = ''
  email.value = ''
  password.value = ''
  password2.value = ''

  state.value = 'start'
}
</script>

<style scoped lang="scss">
.login-card {
  background: $dark;
  border-style: solid;
  border-color: #21321f;
}

.text-main {
  color: #e6ebdf;
}

.text-muted {
  color: #869680;
}

.text-input-main :deep(.q-field__native),
.text-input-main :deep(.q-field__label) {
  color: #aab7a5;
}
</style>
