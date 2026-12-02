import { apiRequest, ApiError, TOKEN_KEY } from './api'

export type AuthUser = {
  id: number
  firstName: string
  lastName: string
  fullName: string
  nickname: string
  email: string
  avatar: string | null
  status: 0 | 1 | 2
  notificationsDirectOnly: boolean
}

export type Registration = {
  firstName: string
  lastName: string
  nickname: string
  email: string
  password: string
  passwordConfirmation: string
}

type AuthResult = { user: AuthUser; token: string }
type Envelope<T> = { data: T }

const USER_KEY = 'serpent-auth-user'
export const ACTIVE_CHANNEL_KEY = 'serpent-active-channel'

export function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(USER_KEY)
  sessionStorage.removeItem(ACTIVE_CHANNEL_KEY)
}

export function hasAccessToken() {
  return Boolean(sessionStorage.getItem(TOKEN_KEY))
}

export function getStoredUser(): AuthUser | null {
  const saved = sessionStorage.getItem(USER_KEY)
  return saved ? (JSON.parse(saved) as AuthUser) : null
}

export function cacheUserSettings(
  settings: Partial<Pick<AuthUser, 'status' | 'notificationsDirectOnly'>>,
) {
  const user = getStoredUser()
  if (user) sessionStorage.setItem(USER_KEY, JSON.stringify({ ...user, ...settings }))
}

function saveSession({ user, token }: AuthResult) {
  sessionStorage.setItem(TOKEN_KEY, token)
  sessionStorage.setItem(USER_KEY, JSON.stringify(user))
  return user
}

export async function register(data: Registration) {
  const response = await apiRequest<Envelope<AuthResult>>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(data),
  })
  return saveSession(response.data)
}

export async function login(email: string, password: string) {
  const response = await apiRequest<Envelope<AuthResult>>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  return saveSession(response.data)
}

export async function fetchProfile() {
  const response = await apiRequest<Envelope<AuthUser>>('/account/profile')
  sessionStorage.setItem(USER_KEY, JSON.stringify(response.data))
  return response.data
}

export async function logout() {
  if (hasAccessToken()) {
    try {
      await apiRequest('/account/logout', { method: 'POST' })
    } catch (error) {
      // An expired or revoked token is already logged out on the server.
      if (!(error instanceof ApiError) || error.status !== 401) throw error
    }
  }
  clearSession()
}

/** Saves the user's status on the server: 0 = offline, 1 = online, 2 = do not disturb. */
export async function updateStatus(status: AuthUser['status']) {
  const token = sessionStorage.getItem(TOKEN_KEY)
  await apiRequest('/account/status', { method: 'PATCH', body: JSON.stringify({ status }) })
  if (token === sessionStorage.getItem(TOKEN_KEY)) cacheUserSettings({ status })
}

export async function updateNotificationPreference(notificationsDirectOnly: boolean) {
  const token = sessionStorage.getItem(TOKEN_KEY)
  await apiRequest('/account/preferences', {
    method: 'PATCH',
    body: JSON.stringify({ notificationsDirectOnly }),
  })
  if (token === sessionStorage.getItem(TOKEN_KEY)) cacheUserSettings({ notificationsDirectOnly })
}
