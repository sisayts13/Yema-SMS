
import { API_BASE_URL } from '../config'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  GraduationCap,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
} from 'lucide-react'


interface LoginResponse {
  success?: boolean
  message?: string
  mustChangePassword?: boolean
  user?: {
    mustChangePassword?: boolean
  }
}

export default function Login() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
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
    <div className="flex min-h-screen bg-slate-50">
      <div className="hidden w-1/2 flex-col justify-between bg-indigo-700 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/15 p-3">
            <GraduationCap size={30} />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Yema</h1>
            <p className="text-sm text-indigo-200">
              School Management System
            </p>
          </div>
        </div>

        <div className="max-w-lg">
          <div className="mb-6 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-indigo-100">
            Welcome to Yema Education
          </div>

          <h2 className="text-5xl font-bold leading-tight">
            Managing education,
            <span className="text-indigo-200"> made simpler.</span>
          </h2>

          <p className="mt-6 text-lg leading-8 text-indigo-100">
            A unified platform for managing students, teachers, academics,
            attendance, finance, assessments, and school operations.
          </p>
        </div>

        <p className="text-sm text-indigo-200">
          © {new Date().getFullYear()} Yema Education. All rights reserved.
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="rounded-xl bg-indigo-600 p-3 text-white">
              <GraduationCap size={28} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Yema</h1>
              <p className="text-sm text-slate-500">
                School Management System
              </p>
            </div>
          </div>

          <div className="mb-8">
            <h2 className="text-3xl font-bold text-slate-900">
              Welcome back
            </h2>
            <p className="mt-2 text-slate-500">
              Sign in to access your school management dashboard.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Email or Username
              </label>

              <div className="relative">
                <Mail
                  size={19}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email or username"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-700">
                  Password
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setMessage(
                      'Password recovery will be available in a future update.'
                    )
                  }
                  className="text-sm font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Forgot password?
                </button>
              </div>

              <div className="relative">
                <LockKeyhole
                  size={19}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-12 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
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

            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Remember me
            </label>

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3.5 font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? 'Signing in...' : 'Sign In'}
              {!isLoading && <ArrowRight size={19} />}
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

          <div className="mt-8 border-t border-slate-200 pt-6 text-center">
            <p className="text-xs text-slate-400">
              Secure school management access
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
