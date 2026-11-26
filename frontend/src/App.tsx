
import { useEffect, useState } from 'react'

import {
  LayoutDashboard,
  Users,
  GraduationCap,
  BookOpen,
  Library,
  FileBarChart,
  CalendarDays,
  Wallet,
  ClipboardCheck,
  Settings as SettingsIcon,
  Bell,
  Search,
  Menu,
  LogOut,
} from 'lucide-react'

import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Navigate,
  Outlet,
  useNavigate,
} from 'react-router-dom'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Students from './pages/Students'
import Teachers from './pages/Teachers'
import Academics from './pages/Academics'
import Subjects from './pages/Subjects'
import Reports from './pages/Reports'
import Attendance from './pages/Attendance'
import Finance from './pages/Finance'
import Assessments from './pages/Assessments'
import Settings from './pages/Settings'

const API_BASE_URL = 'http://localhost:5000'

interface AuthUser {
  id: string | number
  username: string
  email: string | null
  fullName: string
  role: string
}

interface ProfileResponse {
  success: boolean
  user?: AuthUser
}

function ProtectedLayout() {
  const navigate = useNavigate()

  const [checking, setChecking] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  useEffect(() => {
    let isMounted = true

    async function checkAuthentication() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
          method: 'GET',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
          },
        })

        if (!response.ok) {
          if (isMounted) {
            setAuthenticated(false)
          }
          return
        }

        const result = (await response.json()) as ProfileResponse

        if (isMounted) {
          if (result.success && result.user) {
            setCurrentUser(result.user)
            setAuthenticated(true)
          } else {
            setAuthenticated(false)
          }
        }
      } catch {
        if (isMounted) {
          setAuthenticated(false)
        }
      } finally {
        if (isMounted) {
          setChecking(false)
        }
      }
    }

    checkAuthentication()

    return () => {
      isMounted = false
    }
  }, [])

  async function handleLogout() {
    setLoggingOut(true)
    setLogoutError('')

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      })

      const result = await response.json().catch(() => ({})) as {
        success?: boolean
        message?: string
      }

      if (!response.ok || !result.success) {
        setLogoutError(result.message || 'Logout failed. Please try again.')
        return
      }

      setAuthenticated(false)
      setCurrentUser(null)

      navigate('/', { replace: true })
    } catch {
      setLogoutError(
        'Unable to connect to Yema. Please check that the backend is running.'
      )
    } finally {
      setLoggingOut(false)
    }
  }

  const menuItems = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { name: 'Students', path: '/students', icon: Users },
    { name: 'Teachers', path: '/teachers', icon: GraduationCap },
    { name: 'Academics', path: '/academics', icon: BookOpen },
    { name: 'Subjects', path: '/subjects', icon: Library },
    { name: 'Attendance', path: '/attendance', icon: CalendarDays },
    { name: 'Finance', path: '/finance', icon: Wallet },
    { name: 'Assessments', path: '/assessments', icon: ClipboardCheck },
    { name: 'Reports', path: '/reports', icon: FileBarChart },
    { name: 'Settings', path: '/settings', icon: SettingsIcon },
  ]

  if (checking) {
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

  if (!authenticated) {
    return <Navigate to="/" replace />
  }

  const initials =
    currentUser?.fullName
      ?.split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'Y'

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">

      {/* Sidebar */}
      <aside className="fixed left-0 top-0 hidden h-screen w-64 border-r border-slate-200 bg-white md:block">
        <div className="flex h-20 items-center gap-3 border-b border-slate-200 px-6">
          <div className="rounded-xl bg-indigo-600 p-2 text-white">
            <GraduationCap size={24} />
          </div>

          <div>
            <h1 className="text-xl font-bold text-slate-900">Yema</h1>
            <p className="text-xs text-slate-500">School Management</p>
          </div>
        </div>

        <nav className="space-y-1 p-4">
          {menuItems.map((item) => {
            const Icon = item.icon

            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                    isActive
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                <Icon size={20} />
                {item.name}
              </NavLink>
            )
          })}
        </nav>

        <div className="absolute bottom-5 left-4 right-4 rounded-2xl bg-indigo-50 p-4">
          <p className="font-semibold text-indigo-900">Yema Education</p>
          <p className="mt-1 text-xs text-indigo-700">
            Smart school management platform
          </p>
        </div>
      </aside>

      {/* Main content */}
      <div className="md:ml-64">

        {/* Header */}
        <header className="flex min-h-20 items-center justify-between border-b border-slate-200 bg-white px-6 py-3">

          <div className="flex items-center gap-3">
            <button
              type="button"
              className="text-slate-500 md:hidden"
              aria-label="Open navigation menu"
            >
              <Menu size={24} />
            </button>

            <div>
              <h2 className="text-lg font-semibold">Yema</h2>
              <p className="hidden text-sm text-slate-500 sm:block">
                School Management System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">

            <button
              type="button"
              className="hidden rounded-xl border border-slate-200 p-2.5 text-slate-500 sm:block"
              aria-label="Search"
            >
              <Search size={20} />
            </button>

            <button
              type="button"
              className="relative rounded-xl border border-slate-200 p-2.5 text-slate-500"
              aria-label="Notifications"
            >
              <Bell size={20} />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500" />
            </button>

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 font-bold text-indigo-700">
                {initials}
              </div>

              <div className="hidden sm:block">
                <p className="text-sm font-semibold">
                  {currentUser?.fullName || 'School Admin'}
                </p>
                <p className="text-xs text-slate-500">
                  {currentUser?.role || 'Administrator'}
                </p>
              </div>
            </div>

            {/* Logout button */}
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Logout"
            >
              <LogOut size={18} />
              <span className="hidden sm:inline">
                {loggingOut ? 'Signing out...' : 'Logout'}
              </span>
            </button>
          </div>
        </header>

        {/* Logout error */}
        {logoutError && (
          <div
            role="alert"
            className="mx-6 mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            {logoutError}
          </div>
        )}

        {/* Module pages */}
        <main className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Routes>

        {/* Public route */}
        <Route path="/" element={<Login />} />

        {/* Protected routes */}
        <Route element={<ProtectedLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/students" element={<Students />} />
          <Route path="/teachers" element={<Teachers />} />
          <Route path="/academics" element={<Academics />} />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/finance" element={<Finance />} />
          <Route path="/assessments" element={<Assessments />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        {/* Unknown routes */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />

      </Routes>
    </BrowserRouter>
  )
}

export default App
