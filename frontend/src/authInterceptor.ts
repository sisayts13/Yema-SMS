import { API_BASE_URL } from './config'

let redirecting = false

function redirect(path: string) {
  if (redirecting || window.location.pathname === path.split('?')[0]) {
    return
  }

  redirecting = true
  window.location.assign(path)
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

/**
 * Wraps fetch so every page handles the two session problems the same way:
 * - 401 (session expired): go to the login page with an explanation.
 * - 403 PASSWORD_CHANGE_REQUIRED: go to the change-password page.
 * Requests to /api/auth/* are left alone because the login and password
 * pages handle their own errors (a wrong password is also a 401).
 */
export function installAuthInterceptor() {
  const originalFetch = window.fetch.bind(window)

  window.fetch = async (input, init) => {
    const response = await originalFetch(input, init)
    const url = requestUrl(input)

    const isApiCall = url.startsWith(`${API_BASE_URL}/api/`)
    const isAuthCall = url.startsWith(`${API_BASE_URL}/api/auth/`)

    if (isApiCall && !isAuthCall) {
      if (response.status === 401) {
        redirect('/?expired=1')
      } else if (response.status === 403) {
        const body = (await response
          .clone()
          .json()
          .catch(() => null)) as { code?: string } | null

        if (body?.code === 'PASSWORD_CHANGE_REQUIRED') {
          redirect('/change-password')
        }
      }
    }

    return response
  }
}
