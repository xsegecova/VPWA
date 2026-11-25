export const TOKEN_KEY = 'serpent-access-token'
export const API_BASE_URL = import.meta.env.API_BASE_URL || 'http://localhost:3333/api/v1'

type ErrorResponse = {
  message?: string
  errors?: { field?: string; message: string }[]
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body) headers.set('Content-Type', 'application/json')

  const token = sessionStorage.getItem(TOKEN_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
  } catch {
    throw new ApiError('Cannot reach the server. Check that the backend is running.', 0)
  }

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const error = body as ErrorResponse | null
    const message =
      response.status === 401 && path === '/auth/login'
        ? 'Invalid email or password'
        : error?.errors?.map((item) => item.message).join(' ') ||
          error?.message ||
          'The request failed. Please try again.'
    throw new ApiError(message, response.status)
  }
  return body as T
}
