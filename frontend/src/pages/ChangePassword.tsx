import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { GraduationCap, LockKeyhole, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { API_BASE_URL } from '../config'

const MIN_PASSWORD_LENGTH = 12
const MAX_PASSWORD_LENGTH = 128

interface ProfileResponse {
  success?: boolean
  mustChangePassword?: boolean
  user?: {
    fullName?: string
    mustChangePassword?: boolean
  }
}

interface ChangePasswordResponse {
  success?: boolean
  message?: string
}

type SessionState = 'checking' | 'anonymous' | 'must-change' | 'not-required'

export default function ChangePassword() {
  const navigate = useNavigate()

  const [session, setSession] = useState<SessionState>('checking')
  const [fullName, setFullName] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)

  const [message, setMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  // Only signed-in users who still must change their password belong here.
  useEffect(() => {
    let isMounted = true

    async function checkSession() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        })

        if (!response.ok) {
          if (isMounted) setSession('anonymous')
          return
        }

        const result = (await response.json()) as ProfileResponse

        if (!isMounted) return

        if (!result.success || !result.user) {
          setSession('anonymous')
          return
        }

        const required = Boolean(
          result.mustChangePassword ?? result.user.mustChangePassword,
        )

        setFullName(result.user.fullName || '')
        setSession(required ? 'must-change' : 'not-required')
      } catch {
        if (isMounted) setSession('anonymous')
      }
    }

    checkSession()

    return () => {
      isMounted = false
    }
  }, [])

  function validate(): string {
    if (!currentPassword || !newPassword || !confirmPassword) {
      return 'Please fill in all password fields.'
    }

    if (
      newPassword.length < MIN_PASSWORD_LENGTH ||
      newPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return `New password must contain between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`
    }

    if (newPassword === currentPassword) {
      return 'Your new password must be different from your current password.'
    }

    if (newPassword !== confirmPassword) {
      return 'The new password and its confirmation do not match.'
    }

    return ''
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const problem = validate()

    if (problem) {
      setMessage(problem)
      return
    }

    setMessage('')
    setIsSaving(true)

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/change-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      })

      const result = (await response
        .json()
        .catch(() => ({}))) as ChangePasswordResponse

      if (response.status === 401) {
        // Session expired while the form was open.
        navigate('/', { replace: true })
        return
      }

      if (!response.ok || !result.success) {
        setMessage(
          result.message || 'Unable to change your password. Please try again.',
        )
        return
      }

      navigate('/dashboard', { replace: true })
    } catch {
      setMessage(
        'Unable to connect to Yema. Please check that the backend server is running.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  if (session === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-indigo-100 border-t-indigo-600" />
          <p className="mt-4 text-sm font-medium text-slate-600">
            Verifying your session...
          </p>
        </div>
      </div>
    )
  }

  if (session === 'anonymous') {
    return <Navigate to="/" replace />
  }

  if (session === 'not-required') {
    return <Navigate to="/dashboard" replace />
  }

  const inputType = showPasswords ? 'text' : 'password'
  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100'

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 sm:p-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-3">
          <div className="rounded-xl bg-indigo-600 p-3 text-white">
            <GraduationCap size={28} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Yema</h1>
            <p className="text-sm text-slate-500">School Management System</p>
          </div>
        </div>

        <div className="mb-8">
          <h2 className="text-3xl font-bold text-slate-900">
            Set a new password
          </h2>
          <p className="mt-2 text-slate-500">
            {fullName ? `Welcome, ${fullName}. ` : ''}
            For your security, you must choose a new password before you
            continue.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label
              htmlFor="current-password"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Current password
            </label>
            <div className="relative">
              <LockKeyhole
                size={19}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="current-password"
                type={inputType}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your current password"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="new-password"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              New password
            </label>
            <div className="relative">
              <ShieldCheck
                size={19}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="new-password"
                type={inputType}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="mb-2 block text-sm font-semibold text-slate-700"
            >
              Confirm new password
            </label>
            <div className="relative">
              <ShieldCheck
                size={19}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="confirm-password"
                type={inputType}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className={inputClass}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPasswords((visible) => !visible)}
            className="flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-800"
          >
            {showPasswords ? <EyeOff size={18} /> : <Eye size={18} />}
            {showPasswords ? 'Hide passwords' : 'Show passwords'}
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3.5 font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : 'Change password and continue'}
          </button>

          {message && (
            <p
              role="alert"
              className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-700"
            >
              {message}
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
