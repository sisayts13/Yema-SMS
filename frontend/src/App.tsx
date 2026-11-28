
import { API_BASE_URL } from './config'
import { useEffect, useState, type ReactNode } from 'react'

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
  Menu,
  X,
  KeyRound,
  LogOut,
  type LucideIcon,
} from 'lucide-react'

import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  Navigate,
  Outlet,
  useNavigate,
} from 'react-router-dom'

import yemaEmblem from './assets/yema-emblem.png'
import Login from './pages/Login'
import ChangePassword from './pages/ChangePassword'
import { AuthContext, useCurrentUser, type AuthUser } from './auth'
import { canAccessPage, type PageKey } from './permissions'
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


interface ProfileResponse {
  success: boolean
  mustChangePassword?: boolean
  user?: AuthUser
}

const ROLE_LABELS: Record<string, string> = {
  school_admin: 'School Admin',
  registrar: 'Registrar',
  teacher: 'Teacher',
  accountant: 'Accountant',
}

function ProtectedLayout() {
  const navigate = useNavigate()

  const [checking, setChecking] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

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
            setMustChangePassword(
              Boolean(
                result.mustChangePassword ?? result.user.mustChangePassword,
              ),
            )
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

  const menuItems: Array<{
    name: string
    path: string
    page: PageKey
    icon: LucideIcon
  }> = [
    { name: 'Dashboard', path: '/dashboard', page: 'dashboard', icon: LayoutDashboard },
    { name: 'Students', path: '/students', page: 'students', icon: Users },
    { name: 'Teachers', path: '/teachers', page: 'teachers', icon: GraduationCap },
    { name: 'Academics', path: '/academics', page: 'academics', icon: BookOpen },
    { name: 'Subjects', path: '/subjects', page: 'subjects', icon: Library },
    { name: 'Attendance', path: '/attendance', page: 'attendance', icon: CalendarDays },
    { name: 'Finance', path: '/finance', page: 'finance', icon: Wallet },
    { name: 'Assessments', path: '/assessments', page: 'assessments', icon: ClipboardCheck },
    { name: 'Reports', path: '/reports', page: 'reports', icon: FileBarChart },
    { name: 'Settings', path: '/settings', page: 'settings', icon: SettingsIcon },
  ]

  // Show only the pages this user's role may open.
  const visibleMenuItems = menuItems.filter((item) =>
    canAccessPage(currentUser?.role ?? '', item.page),
  )

  if (checking) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#f3f5fa]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#dbe5f5] border-t-[#0b1f3d]" />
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

  // The API blocks every module until the password is changed, so send the
  // user to the change-password page instead of showing pages that would fail.
  if (mustChangePassword) {
    return <Navigate to="/change-password" replace />
  }

  const roleLabel = ROLE_LABELS[currentUser?.role ?? ''] ?? 'Staff'
  const displayName = currentUser?.fullName || currentUser?.username || 'User'

  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'Y'

  const navigation = (
    <nav className="flex-1 overflow-y-auto px-4 py-4">
      <p className="mb-2 px-3 text-xs font-bold uppercase tracking-widest text-slate-400">
        Navigation
      </p>

      <div className="space-y-1">
        {visibleMenuItems.map((item) => {
          const Icon = item.icon

          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-[#0b1f3d] text-white shadow-md shadow-[#0b1f3d]/20'
                    : 'text-slate-600 hover:bg-[#eef3fb] hover:text-[#0b1f3d]'
                }`
              }
            >
              <Icon size={19} />
              {item.name}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )

  const userCard = (
    <div className="m-4 rounded-2xl border border-slate-200 bg-[#f8f9fc] p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0b1f3d] text-sm font-bold text-[#d4a017]">
          {initials}
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-[#0b1f3d]">
            {displayName}
          </p>
          <p className="truncate text-xs text-slate-500">
            {currentUser?.email || currentUser?.username}
          </p>
        </div>
      </div>

      <Link
        to="/change-password"
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2 text-sm font-semibold text-[#173868] transition hover:bg-[#eef3fb]"
      >
        <KeyRound size={16} />
        Change Password
      </Link>

      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#fff1f2] py-2 text-sm font-semibold text-[#c70036] transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <LogOut size={16} />
        {loggingOut ? 'Signing out...' : 'Sign Out'}
      </button>
    </div>
  )

  const brand = (
    <div className="flex h-20 shrink-0 items-center gap-3 border-b border-slate-200 px-5">
      <img
        src={yemaEmblem}
        alt=""
        className="h-12 w-12 shrink-0 object-contain"
      />
      <div className="leading-tight">
        <h1 className="text-xl font-extrabold tracking-tighter text-[#0b1f3d]">
          YEMA
        </h1>
        <p className="text-[11px] font-bold uppercase tracking-wide text-[#b8860b]">
          School Management
        </p>
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh bg-[#f3f5fa] text-slate-800">

      {/* Desktop sidebar */}
      <aside className="fixed left-0 top-0 z-30 hidden h-dvh w-64 flex-col border-r border-slate-200 bg-white md:flex">
        {brand}
        {navigation}
        {userCard}
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="absolute inset-0 bg-[#0b1f3d]/50"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[85%] flex-col bg-white shadow-2xl">
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMenuOpen(false)}
              className="absolute right-3 top-6 text-slate-500"
            >
              <X size={22} />
            </button>
            {brand}
            {navigation}
            {userCard}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="md:ml-64">

        {/* Header */}
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b-4 border-[#d4a017] bg-white px-4 py-2 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="text-[#0b1f3d] md:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={24} />
            </button>

            <div className="leading-tight">
              <h2 className="text-base font-extrabold tracking-tight text-[#0b1f3d] sm:text-lg">
                Yema Education
              </h2>
              <p className="hidden text-xs font-semibold text-[#b8860b] sm:block">
                School Management System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-[#f3e8ff] px-3 py-1 text-xs font-bold text-[#59168b] sm:inline">
              {roleLabel}
            </span>

            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-bold text-[#0b1f3d]">{displayName}</p>
              <p className="text-xs text-slate-500">
                {currentUser?.email || currentUser?.username}
              </p>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 rounded-xl bg-[#fff1f2] px-3 py-2 text-sm font-semibold text-[#c70036] transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Sign Out"
            >
              <LogOut size={17} />
              <span className="hidden sm:inline">
                {loggingOut ? 'Signing out...' : 'Sign Out'}
              </span>
            </button>
          </div>
        </header>

        {/* Logout error */}
        {logoutError && (
          <div
            role="alert"
            className="mx-4 mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:mx-6"
          >
            {logoutError}
          </div>
        )}

        {/* Module pages: every module shares the same page format. */}
        <main className="module-page p-4 sm:p-6">
          <AuthContext.Provider value={currentUser}>
            <Outlet />
          </AuthContext.Provider>
        </main>
      </div>
    </div>
  )
}

// Sends the user back to the dashboard when their role may not open a page.
// The API enforces the same rules; this only avoids showing pages that fail.
function RequirePage({
  page,
  children,
}: {
  page: PageKey
  children: ReactNode
}) {
  const user = useCurrentUser()

  if (!user || !canAccessPage(user.role, page)) {
    return <Navigate to="/dashboard" replace />
  }

  return <>{children}</>
}

function App() {
  return (
    <BrowserRouter>
      <Routes>

        {/* Public route */}
        <Route path="/" element={<Login />} />

        {/* Signed-in users who must set a new password (outside the layout) */}
        <Route path="/change-password" element={<ChangePassword />} />

        {/* Protected routes */}
        <Route element={<ProtectedLayout />}>
          <Route
            path="/dashboard"
            element={<RequirePage page="dashboard"><Dashboard /></RequirePage>}
          />
          <Route
            path="/students"
            element={<RequirePage page="students"><Students /></RequirePage>}
          />
          <Route
            path="/teachers"
            element={<RequirePage page="teachers"><Teachers /></RequirePage>}
          />
          <Route
            path="/academics"
            element={<RequirePage page="academics"><Academics /></RequirePage>}
          />
          <Route
            path="/subjects"
            element={<RequirePage page="subjects"><Subjects /></RequirePage>}
          />
          <Route
            path="/attendance"
            element={<RequirePage page="attendance"><Attendance /></RequirePage>}
          />
          <Route
            path="/finance"
            element={<RequirePage page="finance"><Finance /></RequirePage>}
          />
          <Route
            path="/assessments"
            element={<RequirePage page="assessments"><Assessments /></RequirePage>}
          />
          <Route
            path="/reports"
            element={<RequirePage page="reports"><Reports /></RequirePage>}
          />
          <Route
            path="/settings"
            element={<RequirePage page="settings"><Settings /></RequirePage>}
          />
        </Route>

        {/* Unknown routes */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />

      </Routes>
    </BrowserRouter>
  )
}

export default App
