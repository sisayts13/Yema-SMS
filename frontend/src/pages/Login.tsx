
import '@fontsource-variable/plus-jakarta-sans'
import { API_BASE_URL } from '../config'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import yemaLogo from '../assets/yema-logo.png'
import {
  ShieldCheck,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
} from 'lucide-react'

interface LoginResponse {
  success?: boolean
  message?: string
  mustChangePassword?: boolean
  user?: {
    mustChangePassword?: boolean
  }
}

const CURRENT_YEAR = new Date().getFullYear()

const FONT_FAMILY =
  "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 font-mono text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#1f4585] focus:ring-2 focus:ring-[#1f4585]/15'

export default function Login() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState(() =>
    new URLSearchParams(window.location.search).has('expired')
      ? 'Your session has expired. Please sign in again.'
      : ''
  )
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!email.trim() || !password) {
      setMessage('Please enter your username and password.')
      return
    }

    setMessage('')
    setIsLoading(true)

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          identifier: email.trim(),
          password,
        }),
      })

      const result = (await response.json().catch(() => ({}))) as LoginResponse

      if (!response.ok || !result.success) {
        setMessage(
          result.message || 'Login failed. Please check your credentials.'
        )
        return
      }

      const mustChangePassword =
        result.mustChangePassword ??
        result.user?.mustChangePassword ??
        false

      if (mustChangePassword) {
        navigate('/change-password', { replace: true })
      } else {
        navigate('/dashboard', { replace: true })
      }
    } catch {
      setMessage(
        'Unable to connect to Yema. Please check that the backend server is running.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center bg-[#f8f9fc] px-4 py-3 tracking-tight sm:px-6"
      style={{ fontFamily: FONT_FAMILY }}
    >
      {/* Branding */}
      <header className="mb-3 text-center">
        <img
          src={yemaLogo}
          alt="Yema School Management System"
          className="mx-auto h-[clamp(50px,12dvh,105px)] w-auto object-contain"
        />

        <h1 className="mt-1 text-2xl font-extrabold uppercase tracking-tighter text-[#0b1f3d] sm:text-3xl">
          
        </h1>

        <p className="mt-1 text-sm font-bold text-[#b8860b] sm:text-base">
          የትምህርት ቤት አስተዳደር ሥርዓት
        </p>

        <p className="mt-1 text-sm text-slate-500">
          School Management System
        </p>
      </header>

      {/* Login card */}
      <main className="w-full max-w-md rounded-2xl border border-slate-100 border-t-4 border-t-[#d4a017] bg-white p-5 shadow-xl shadow-slate-200/70 sm:p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef3fb] text-[#1f4585]">
            <ShieldCheck size={21} />
          </div>

          <div>
            <h2 className="text-base font-bold text-slate-900">
              Sign In to Your Account
            </h2>
            <p className="text-sm text-slate-500">
              Enter your school account credentials
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Username */}
          <div>
            <label
              htmlFor="login-identifier"
              className="mb-1.5 block text-sm font-semibold text-slate-700"
            >
              Username or Email <span className="text-rose-500">*</span>
            </label>

            <div className="relative">
              <Mail
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="login-identifier"
                type="text"
                required
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="username or name@example.com"
                className={`${inputClass} pr-4`}
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="text-sm font-semibold text-slate-700"
              >
                Password <span className="text-rose-500">*</span>
              </label>

              <button
                type="button"
                onClick={() =>
                  setMessage(
                    'To reset your password, please contact your school administrator.'
                  )
                }
                className="text-sm font-semibold text-[#173868] hover:text-[#0b1f3d] hover:underline"
              >
                Forgot Password?
              </button>
            </div>

            <div className="relative">
              <LockKeyhole
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className={`${inputClass} pr-12`}
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-xl bg-[#0b1f3d] py-2.5 text-sm font-semibold text-white shadow-md shadow-[#0b1f3d]/20 transition hover:bg-[#173868] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>

          {/* Message */}
          {message && (
            <p
              role="alert"
              className="rounded-xl bg-[#eef3fb] px-3.5 py-2.5 text-sm text-[#173868]"
            >
              {message}
            </p>
          )}
        </form>
      </main>

      {/* Footer */}
      <footer className="mt-3 text-center text-xs text-slate-500 sm:text-sm">
        <p>
          <span className="font-bold text-[#0b1f3d]">Yema Education</span>
          {' · '}© {CURRENT_YEAR} All rights reserved
        </p>
      </footer>
    </div>
  )
}
