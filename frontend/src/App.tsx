
import { API_BASE_URL } from './config'
import { useEffect, useState, type ReactNode } from 'react'

import {
  LayoutDashboard,
  GraduationCap,
  FileBarChart,
  Menu,
  X,
  KeyRound,
  LogOut,
  ChevronDown,
  ChevronRight,
  Landmark,
  ShoppingCart,
  Boxes,
  Briefcase,
  Bus,
  Megaphone,
  ShieldCheck,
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
  useLocation,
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
import Admissions from './pages/Admissions'
import Inventory from './pages/Inventory'
import Communication from './pages/Communication'
import Audit from './pages/Audit'
import { Transport, Library } from './pages/Operations'
import Income from './pages/finance/Income'
import Expenses from './pages/finance/Expenses'
import Receivables from './pages/finance/Receivables'
import Payables from './pages/finance/Payables'
import Cash from './pages/finance/Cash'
import Budgets from './pages/finance/Budgets'
import Approvals from './pages/finance/Approvals'
import Overview from './pages/finance/Overview'
import FeeDesk from './pages/finance/FeeDesk'
import FeeSetup from './pages/finance/FeeSetup'
import Payments from './pages/finance/Payments'
import Adjustments from './pages/finance/Adjustments'
import GeneralLedger from './pages/finance/GeneralLedger'
import FinanceReports from './pages/finance/FinanceReports'
import Statements from './pages/finance/Statements'
import Suppliers from './pages/procurement/Suppliers'
import Orders from './pages/procurement/Orders'
import Staff from './pages/hr/Staff'
import Leave from './pages/hr/Leave'
import Payroll from './pages/hr/Payroll'


interface ProfileResponse {
  success: boolean
  mustChangePassword?: boolean
  user?: AuthUser
}

interface NavItem {
  name: string
  path: string
  page: PageKey
  end?: boolean
  badge?: number
}

interface NavGroup {
  label: string
  icon: LucideIcon
  items: NavItem[]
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
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  const [pendingApprovals, setPendingApprovals] = useState(0)
  const location = useLocation()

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

  // Small school snapshot under the menu (counts and phone).
  const [snapshot, setSnapshot] = useState<{ students: number; teachers: number; phone: string } | null>(null)

  useEffect(() => {
    let active = true
    const today = new Date().toLocaleDateString('en-CA')

    void fetch(`${API_BASE_URL}/api/dashboard?today=${today}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (active && data?.students) {
          setSnapshot({
            students: data.students.active,
            teachers: data.teachers?.active ?? 0,
            phone: data.school?.phone ?? '',
          })
        }
      })
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [location.pathname])

  // The administrator sees how many requests wait for approval.
  const isAdminUser = currentUser?.role === 'school_admin'

  useEffect(() => {
    if (!isAdminUser) return

    let active = true

    const load = async () => {
      const response = await fetch(`${API_BASE_URL}/api/accounting/approvals`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      }).catch(() => null)

      if (!active || !response?.ok) return

      const data = (await response.json().catch(() => null)) as {
        expenses?: unknown[]
        purchaseOrders?: unknown[]
        leave?: unknown[]
        journals?: unknown[]
        reversals?: unknown[]
        discounts?: unknown[]
      } | null

      if (active && data) {
        setPendingApprovals(
          (data.expenses?.length ?? 0) +
            (data.purchaseOrders?.length ?? 0) +
            (data.leave?.length ?? 0) +
            (data.journals?.length ?? 0) +
            (data.reversals?.length ?? 0) +
            (data.discounts?.length ?? 0),
        )
      }
    }

    void load()
    window.addEventListener('yema:approvals-changed', load)

    return () => {
      active = false
      window.removeEventListener('yema:approvals-changed', load)
    }
  }, [isAdminUser, location.pathname])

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

  // The sidebar: single links and collapsible groups.
  const allGroups: NavGroup[] = [
    { label: 'Dashboard', icon: LayoutDashboard, items: [{ name: 'Dashboard', path: '/dashboard', page: 'dashboard' }] },
    {
      label: 'Academics',
      icon: GraduationCap,
      items: [
        { name: 'Students', path: '/students', page: 'students' },
        { name: 'Teachers', path: '/teachers', page: 'teachers' },
        { name: 'Classes & Timetable', path: '/academics', page: 'academics' },
        { name: 'Subjects', path: '/subjects', page: 'subjects' },
        { name: 'Attendance', path: '/attendance', page: 'attendance' },
        { name: 'Assessments & Reports', path: '/assessments', page: 'assessments' },
        { name: 'Admissions', path: '/admissions', page: 'admissions' },
      ],
    },
    {
      label: 'Finance & Accounting',
      icon: Landmark,
      items: [
        { name: 'Fee Desk', path: '/finance/desk', page: 'fee-desk' },
        { name: 'Daily Collection', path: '/finance/payments', page: 'payments' },
        { name: 'Fees & Invoices', path: '/finance', page: 'finance', end: true },
        { name: 'Fee Setup', path: '/finance/fee-setup', page: 'fee-setup' },
        { name: 'Discounts & Corrections', path: '/finance/adjustments', page: 'adjustments' },
        { name: 'School Finance Today', path: '/finance/overview', page: 'finance-overview' },
        { name: 'Income', path: '/finance/income', page: 'income' },
        { name: 'Expenses & Vouchers', path: '/finance/expenses', page: 'expenses' },
        { name: 'Receivables & Receipts', path: '/finance/receivables', page: 'receivables' },
        { name: 'Payables & Payments', path: '/finance/payables', page: 'payables' },
        { name: 'Cash, Petty Cash & Bank', path: '/finance/cash', page: 'cash' },
        { name: 'Budgets & Settings', path: '/finance/budgets', page: 'budgets' },
        { name: 'Approvals', path: '/finance/approvals', page: 'approvals', badge: pendingApprovals },
        { name: 'General Ledger', path: '/finance/ledger', page: 'ledger' },
        { name: 'Finance Reports', path: '/finance/reports', page: 'finance-reports' },
        { name: 'Statements & Reports', path: '/finance/statements', page: 'statements' },
      ],
    },
    {
      label: 'Procurement',
      icon: ShoppingCart,
      items: [
        { name: 'Suppliers', path: '/procurement/suppliers', page: 'suppliers' },
        { name: 'Purchase Orders', path: '/procurement/orders', page: 'orders' },
      ],
    },
    { label: 'Inventory', icon: Boxes, items: [{ name: 'Inventory', path: '/inventory', page: 'inventory' }] },
    {
      label: 'HR & Payroll',
      icon: Briefcase,
      items: [
        { name: 'Staff', path: '/hr/staff', page: 'staff' },
        { name: 'Leave', path: '/hr/leave', page: 'leave' },
        { name: 'Payroll', path: '/hr/payroll', page: 'payroll' },
      ],
    },
    {
      label: 'Operations',
      icon: Bus,
      items: [
        { name: 'Transport', path: '/operations/transport', page: 'transport' },
        { name: 'Library', path: '/operations/library', page: 'library' },
      ],
    },
    { label: 'Announcements', icon: Megaphone, items: [{ name: 'Announcements & Calendar', path: '/communication', page: 'communication' }] },
    { label: 'Reports', icon: FileBarChart, items: [{ name: 'Reports', path: '/reports', page: 'reports' }] },
    {
      label: 'Administration',
      icon: ShieldCheck,
      items: [
        { name: 'Audit Log', path: '/audit', page: 'audit' },
        { name: 'Settings', path: '/settings', page: 'settings' },
      ],
    },
  ]

  const navGroups = allGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessPage(currentUser?.role ?? '', item.page)),
    }))
    .filter((group) => group.items.length > 0)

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

  const linkClass = (isActive: boolean) =>
    `flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[17px] font-medium transition ${
      isActive
        ? 'bg-[#0b1f3d] text-white shadow-md shadow-[#0b1f3d]/20'
        : 'text-slate-600 hover:bg-[#eef3fb] hover:text-[#0b1f3d]'
    }`

  const navigation = (
    <nav className="flex-1 overflow-y-auto px-3 py-4">
      <p className="mb-3 px-3 text-sm font-semibold uppercase tracking-wide text-slate-400">
        Navigation
      </p>

      <div className="space-y-1">
        {navGroups.map((group) => {
          const Icon = group.icon

          // A group with one page is a plain link.
          if (group.items.length === 1) {
            const item = group.items[0]

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => linkClass(isActive)}
              >
                <Icon size={21} />
                {item.name}
              </NavLink>
            )
          }

          const containsActive = group.items.some((item) =>
            item.end
              ? location.pathname === item.path
              : location.pathname === item.path ||
                location.pathname.startsWith(`${item.path}/`),
          )
          const isOpen = openGroups[group.label] ?? containsActive
          const groupBadge = group.items.reduce((sum, item) => sum + (item.badge ?? 0), 0)

          return (
            <div key={group.label}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenGroups({ ...openGroups, [group.label]: !isOpen })}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[17px] font-medium transition ${
                  containsActive ? 'bg-[#eef3fb] text-[#0b1f3d]' : 'text-slate-600 hover:bg-[#eef3fb] hover:text-[#0b1f3d]'
                }`}
              >
                <Icon size={21} />
                <span className="flex-1 text-left">{group.label}</span>
                {groupBadge > 0 && !isOpen && (
                  <span className="rounded-full bg-[#d4a017] px-2 text-xs font-bold text-[#0b1f3d]">{groupBadge}</span>
                )}
                {isOpen ? <ChevronDown size={17} className="text-slate-400" /> : <ChevronRight size={17} className="text-slate-400" />}
              </button>

              {isOpen && (
                <div className="ml-5 mt-1 space-y-0.5 border-l-2 border-[#e6eaf5] pl-3">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.end ?? false}
                      onClick={() => setMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-lg px-3 py-2 text-base font-medium transition ${
                          isActive
                            ? 'bg-[#0b1f3d] text-white'
                            : 'text-slate-600 hover:bg-[#eef3fb] hover:text-[#0b1f3d]'
                        }`
                      }
                    >
                      {item.name}
                      {item.badge ? (
                        <span className="rounded-full bg-[#d4a017] px-2 text-xs font-bold text-[#0b1f3d]">{item.badge}</span>
                      ) : null}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </nav>
  )

  const snapshotCard = snapshot ? (
    <div className="mx-4 mt-2 shrink-0 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <div className="flex justify-between py-0.5"><span className="font-medium text-slate-700">Active students</span><span className="font-bold text-[#0b1f3d]">{snapshot.students}</span></div>
      <div className="flex justify-between py-0.5"><span className="font-medium text-slate-700">Teaching staff</span><span className="font-bold text-[#0b1f3d]">{snapshot.teachers}</span></div>
      {snapshot.phone && <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-[#173868]">Tel: {snapshot.phone}</p>}
    </div>
  ) : null

  const userCard = (
    <div className="m-4 shrink-0 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0b1f3d] text-sm font-bold text-[#d4a017]">
          {initials}
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-[#0b1f3d]">
            {displayName}
          </p>
          <span className="inline-block rounded-full bg-[#eef3fb] px-2 text-[10px] font-bold uppercase text-[#173868]">{roleLabel}</span>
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

      {/* Header: full width, logo on the left, account controls on the right */}
      <header className="sticky top-0 z-20 border-b-2 border-[#d4a017] bg-white">
        <div className="mx-auto flex h-[5.5rem] max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="text-[#0b1f3d] md:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={24} />
            </button>
            <img src={yemaEmblem} alt="" className="h-14 w-14 shrink-0 object-contain" />
            <div className="leading-tight">
              <h2 className="text-xl font-extrabold uppercase tracking-tighter text-[#0b1f3d] sm:text-[1.7rem]">
                Yema Education
              </h2>
              <p className="hidden text-sm font-semibold text-[#b8860b] sm:block">
                የትምህርት ቤት አስተዳደር ሥርዓት
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-[#f3e8ff] px-3 py-1 text-xs font-bold text-[#59168b] sm:inline">
              {roleLabel}
            </span>
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-bold text-[#0b1f3d]">{displayName}</p>
              <p className="text-xs text-slate-500">{currentUser?.email || currentUser?.username}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 rounded-xl bg-[#fff1f2] px-3 py-2 text-sm font-semibold text-[#c70036] transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Sign Out"
            >
              <LogOut size={17} />
              <span className="hidden sm:inline">{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px]">
        {/* Desktop sidebar: sits under the header, inside the page container */}
        <aside className="sticky top-[5.5rem] hidden h-[calc(100dvh-5.5rem)] w-72 shrink-0 flex-col md:flex">
          {navigation}
          {snapshotCard}
          {userCard}
        </aside>

      <div className="min-w-0 flex-1">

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
            path="/assessments"
            element={<RequirePage page="assessments"><Assessments /></RequirePage>}
          />
          <Route
            path="/admissions"
            element={<RequirePage page="admissions"><Admissions /></RequirePage>}
          />
          <Route
            path="/finance"
            element={<RequirePage page="finance"><Finance /></RequirePage>}
          />
          <Route
            path="/finance/income"
            element={<RequirePage page="income"><Income /></RequirePage>}
          />
          <Route
            path="/finance/expenses"
            element={<RequirePage page="expenses"><Expenses /></RequirePage>}
          />
          <Route
            path="/finance/receivables"
            element={<RequirePage page="receivables"><Receivables /></RequirePage>}
          />
          <Route
            path="/finance/payables"
            element={<RequirePage page="payables"><Payables /></RequirePage>}
          />
          <Route
            path="/finance/cash"
            element={<RequirePage page="cash"><Cash /></RequirePage>}
          />
          <Route
            path="/finance/budgets"
            element={<RequirePage page="budgets"><Budgets /></RequirePage>}
          />
          <Route
            path="/finance/approvals"
            element={<RequirePage page="approvals"><Approvals /></RequirePage>}
          />
          <Route
            path="/finance/desk"
            element={<RequirePage page="fee-desk"><FeeDesk /></RequirePage>}
          />
          <Route
            path="/finance/overview"
            element={<RequirePage page="finance-overview"><Overview /></RequirePage>}
          />
          <Route
            path="/finance/fee-setup"
            element={<RequirePage page="fee-setup"><FeeSetup /></RequirePage>}
          />
          <Route
            path="/finance/payments"
            element={<RequirePage page="payments"><Payments /></RequirePage>}
          />
          <Route
            path="/finance/adjustments"
            element={<RequirePage page="adjustments"><Adjustments /></RequirePage>}
          />
          <Route
            path="/finance/reports"
            element={<RequirePage page="finance-reports"><FinanceReports /></RequirePage>}
          />
          <Route
            path="/finance/ledger"
            element={<RequirePage page="ledger"><GeneralLedger /></RequirePage>}
          />
          <Route
            path="/finance/statements"
            element={<RequirePage page="statements"><Statements /></RequirePage>}
          />
          <Route
            path="/procurement/suppliers"
            element={<RequirePage page="suppliers"><Suppliers /></RequirePage>}
          />
          <Route
            path="/procurement/orders"
            element={<RequirePage page="orders"><Orders /></RequirePage>}
          />
          <Route
            path="/inventory"
            element={<RequirePage page="inventory"><Inventory /></RequirePage>}
          />
          <Route
            path="/hr/staff"
            element={<RequirePage page="staff"><Staff /></RequirePage>}
          />
          <Route
            path="/hr/leave"
            element={<RequirePage page="leave"><Leave /></RequirePage>}
          />
          <Route
            path="/hr/payroll"
            element={<RequirePage page="payroll"><Payroll /></RequirePage>}
          />
          <Route
            path="/operations/transport"
            element={<RequirePage page="transport"><Transport /></RequirePage>}
          />
          <Route
            path="/operations/library"
            element={<RequirePage page="library"><Library /></RequirePage>}
          />
          <Route
            path="/communication"
            element={<RequirePage page="communication"><Communication /></RequirePage>}
          />
          <Route
            path="/reports"
            element={<RequirePage page="reports"><Reports /></RequirePage>}
          />
          <Route
            path="/audit"
            element={<RequirePage page="audit"><Audit /></RequirePage>}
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
