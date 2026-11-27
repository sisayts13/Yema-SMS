// Base URL of the Yema API server, without a trailing slash and without "/api".
// Set VITE_API_URL in frontend/.env to override (for example in production).
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000'
).replace(/\/+$/, '')
