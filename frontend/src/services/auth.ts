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

type AuthResult = { user: AuthUser; token: string }
type Envelope<T> = { data: T }

export type Registration = {
  firstName: string
  lastName: string
  nickname: string
  email: string
  password: string
  passwordConfirmation: string
}

const USER_KEY = 'serpent-auth-user'

export function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(USER_KEY)
  sessionStorage.removeItem('serpent-current-user')
}

export function getCurNickname(): string | null {
  return sessionStorage.getItem('serpent-current-user')
}

// chech whether a toke is stored
export function hasAccessToken() {
  return Boolean(sessionStorage.getItem(TOKEN_KEY))
}

function saveUser(user: AuthUser) {
  sessionStorage.setItem(USER_KEY, JSON.stringify(user))
  //the nickname UI uses is store separatly
  sessionStorage.setItem('serpent-current-user', user.nickname)
}

//stores token, user data to sessionStorage -- returns user
function saveSession(result: AuthResult) {
  sessionStorage.setItem(TOKEN_KEY, result.token)
  saveUser(result.user)
  return result.user
}

//data containes information from registration and save it after success
export async function register(data: Registration) {
  const response = await apiRequest<Envelope<AuthResult>>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(data),
  }) //waits till backend replies
  return saveSession(response.data)
}

// frontend send the email and password to its post reqeust
export async function login(email: string, password: string) {
  const response = await apiRequest<Envelope<AuthResult>>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  return saveSession(response.data)
}

export async function fetchProfile() {
  const response = await apiRequest<Envelope<AuthUser>>('/account/profile')
  saveUser(response.data)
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
