const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1'

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')

export const API_BASE_URL = trimTrailingSlash(import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL)

export const WS_BASE_URL = trimTrailingSlash(
  import.meta.env.VITE_WS_BASE_URL ||
    API_BASE_URL.replace(/^https:\/\//, 'wss://').replace(/^http:\/\//, 'ws://'),
)

export const apiUrl = (path: string) => `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`

export const wsUrl = (path: string) => `${WS_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
