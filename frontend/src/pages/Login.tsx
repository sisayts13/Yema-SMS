import '@fontsource-variable/plus-jakarta-sans'
import { API_BASE_URL } from '../config'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  GraduationCap,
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

// Login page palette: navy #0b1f3d, gold #d4a017 / #b8860b, blue #1f4585 and
// #173868, tint #eef3fb, page background #f8f9fc. Greys use Tailwind slate.
const FONT_FAMILY =
  "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif"

// Typed text uses the system monospace font (Consolas on Windows).
const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 font-mono text-sm tracking-normal text-slate-900 outline-none transition placeholder:text-[#868a94] focus:border-[#1f4585] focus:ring-4 focus:ring-[#1f4585]/15'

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
      className="flex min-h-screen flex-col items-center bg-[#f8f9fc] px-4 py-10 tracking-tight sm:px-6"
      style={{ fontFamily: FONT_FAMILY }}
    >
      <div className="flex w-full flex-1 flex-col items-center justify-center">
        <header className="mb-9 text-center">
          <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-3xl bg-[#0b1f3d] text-[#d4a017] shadow-lg shadow-[#0b1f3d]/25">
            <GraduationCap size={50} />
          </div>

          <h1 className="text-3xl font-extrabold tracking-tighter text-[#0b1f3d] sm:text-4xl">
            YEMA EDUCATION
          </h1>
          <p className="mt-3 text-lg font-bold text-[#b8860b]">
            School Management System
          </p>
          <p className="mt-2 text-base text-slate-500">
            Students, staff, attendance, assessments and finance
          </p>
        </header>

        <main className="w-full max-w-lg rounded-3xl border border-t-4 border-slate-100 border-t-[#d4a017] bg-white p-6 shadow-xl shadow-slate-200/70 sm:p-8">
          <div className="mb-6 flex items-center gap-4 border-b border-slate-100 pb-6">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eef3fb] text-[#1f4585]">
              <ShieldCheck size={24} />
            </div>

            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Sign In to Your Account
              </h2>
              <p className="text-sm text-slate-500">
                Enter your school account credentials
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="login-identifier"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Username or Email <span className="text-rose-500">*</span>
              </label>

              <div className="relative">
                <Mail
                  size={19}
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

            <div>
              <div className="mb-2 flex items-center justify-between">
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
                  size={19}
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
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-xl bg-[#0b1f3d] py-3 font-semibold text-white shadow-lg shadow-[#0b1f3d]/20 transition hover:bg-[#173868] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? 'Signing in...' : 'Sign In'}
            </button>

            {message && (
              <p
                role="alert"
                className="rounded-xl bg-[#eef3fb] p-3 text-sm text-[#173868]"
              >
                {message}
              </p>
            )}
          </form>
        </main>

        <footer className="mt-9 text-center">
          <p className="text-base font-bold text-[#0b1f3d]">Yema Education</p>
          <p className="mt-1 text-sm font-semibold text-[#173868]">
            School Management System
          </p>
          <p className="mt-1 text-sm text-slate-500">
            © {CURRENT_YEAR} All rights reserved
          </p>
        </footer>
      </div>
    </div>
  )
}
