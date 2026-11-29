import { API_BASE_URL } from './config'

export interface ApiResult<T> {
  ok: boolean
  status: number
  data: T
  message: string
  errors?: Record<string, string[] | undefined>
}

/** Calls the Yema API with the session cookie and always returns an object. */
export async function api<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'include',
      signal: options.signal,
      headers: {
        Accept: 'application/json',
        ...(options.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })

    const data = (await response.json().catch(() => ({}))) as T & {
      success?: boolean
      message?: string
      errors?: Record<string, string[] | undefined>
    }

    return {
      ok: response.ok && data.success !== false,
      status: response.status,
      data,
      message: data.message ?? '',
      errors: data.errors,
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message:
        (error as Error).name === 'AbortError'
          ? ''
          : 'Unable to connect to Yema. Please check that the backend is running.',
    }
  }
}

export const money = (value: number | null | undefined, currency = 'ETB') =>
  `${currency} ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0))}`

/** Today's date in the browser's time zone as YYYY-MM-DD. */
export function todayString(offsetDays = 0) {
  const now = new Date()
  now.setDate(now.getDate() + offsetDays)

  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${now.getFullYear()}-${month}-${day}`
}

/** Downloads rows as a CSV file that Excel opens. */
export function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const escape = (cell: string | number) => {
    const text = String(cell ?? '')

    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }

  const blob = new Blob(['﻿' + rows.map((row) => row.map(escape).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export const currentYear = () => new Date().getFullYear()
