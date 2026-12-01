import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  UserCheck,
  GraduationCap,
  CalendarCheck,
  Wallet,
  AlertTriangle,
  Library,
  ClipboardCheck,
  CheckCircle2,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import { API_BASE_URL } from '../config'
import emblem from '../assets/yema-emblem.png'
import { useCurrentUser } from '../auth'
import { canAccessPage, type PageKey } from '../permissions'

interface AttendanceDay {
  date: string
  recorded: number
  present: number
  late: number
  absent: number
  excused: number
  rate: number | null
}

interface RecentPayment {
  id: string
  invoiceNo: string
  studentName: string
  feeName: string
  amount: number
  method: string
  date: string
}

interface Finance {
  invoicesTotal: number
  invoiced: number
  collected: number
  collectedThisMonth: number
  outstanding: number
  openInvoices: number
  overdueInvoices: number
  overdueAmount: number
  recentPayments: RecentPayment[]
}

interface Summary {
  today: string
  school: {
    name: string
    academicYear: string
    currentTerm: string
    currency: string
  }
  students: {
    active: number
    total: number
    male: number
    female: number
    byGrade: Array<{ grade: string; count: number }>
  }
  teachers: { active: number; onLeave: number }
  subjects: { active: number }
  assessments: { thisYear: number }
  attendance: { today: AttendanceDay | null; week: AttendanceDay[] }
  finance: Finance | null
}

// The browser's own calendar day, so "today" matches the school's day.
function localToday() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${now.getFullYear()}-${month}-${day}`
}

function parseDay(value: string) {
  const [year, month, day] = value.split('-').map(Number)

  return new Date(year, month - 1, day)
}

const number = new Intl.NumberFormat('en-US')

function KpiCard({
  label,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  label: string
  value: string
  detail: string
  icon: LucideIcon
  tone: string
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-3 truncate text-3xl font-extrabold tracking-tighter text-[#0b1f3d]">
            {value}
          </p>
        </div>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}
        >
          <Icon size={20} />
        </div>
      </div>

      <p className="mt-3 text-sm text-slate-500">{detail}</p>
    </div>
  )
}

function Panel({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-extrabold tracking-tight text-[#0b1f3d]">
        {title}
      </h2>
      {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

const ROLE_TITLES: Record<string, string> = {
  school_admin: 'School Administrator',
  registrar: 'Registrar',
  teacher: 'Teacher',
  accountant: 'Accountant',
}

export default function Dashboard() {
  const user = useCurrentUser()

  const [summary, setSummary] = useState<Summary | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [initialToday] = useState(localToday)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/dashboard?today=${localToday()}`,
          {
            credentials: 'include',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
          },
        )

        const result = (await response.json().catch(() => ({}))) as
          Partial<Summary> & { success?: boolean; message?: string }

        if (!response.ok || !result.success) {
          setError(result.message || 'Unable to load the dashboard.')
          return
        }

        setSummary(result as Summary)
        setError('')
      } catch (caught) {
        if ((caught as Error).name === 'AbortError') {
          return
        }

        setError('Unable to connect to Yema. Please check the backend server.')
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    load()

    return () => controller.abort()
  }, [reloadKey])

  const firstName = (user?.fullName || user?.username || '').split(' ')[0]
  const todayDate = parseDay(summary?.today ?? initialToday)

  const dateLabel = todayDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  const money = (value: number) =>
    `${summary?.school.currency ?? 'ETB'} ${number.format(value)}`

  const today = summary?.attendance.today ?? null
  const week = summary?.attendance.week ?? []
  const finance = summary?.finance ?? null

  // Alerts are derived from the live figures, nothing is invented.
  const alerts: Array<{ text: string; to?: PageKey; tone: 'warn' | 'info' }> = []

  if (summary) {
    if (!today) {
      alerts.push({
        text: "Today's attendance has not been recorded yet.",
        to: 'attendance',
        tone: 'warn',
      })
    }

    if (finance && finance.overdueInvoices > 0) {
      alerts.push({
        text: `${finance.overdueInvoices} overdue invoice${
          finance.overdueInvoices === 1 ? '' : 's'
        } totalling ${money(finance.overdueAmount)}.`,
        to: 'finance',
        tone: 'warn',
      })
    }

    if (summary.teachers.onLeave > 0) {
      alerts.push({
        text: `${summary.teachers.onLeave} teacher${
          summary.teachers.onLeave === 1 ? ' is' : 's are'
        } currently on leave.`,
        to: 'teachers',
        tone: 'info',
      })
    }
  }

  // Kindergarten first, then Grade 1, 2, 3 ... in numeric order.
  const gradeRank = (grade: string) => {
    const level = Number(grade.match(/\d+/)?.[0] ?? 0)

    return (/^kg|kinder|nursery/i.test(grade) ? 0 : 100) + level
  }

  const grades = [...(summary?.students.byGrade ?? [])].sort(
    (a, b) => gradeRank(a.grade) - gradeRank(b.grade),
  )

  const maxGrade = Math.max(1, ...grades.map((g) => g.count))

  return (
    <div className="space-y-6">
      {/* Welcome banner */}
      <section className="flex flex-col gap-4 rounded-3xl bg-[#0b1f3d] p-7 text-white shadow-lg shadow-[#0b1f3d]/20 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-5">
          <img src={emblem} alt="" className="h-20 w-20 shrink-0 rounded-2xl bg-white object-contain p-2" />
          <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-[#cad5e2]">
            {summary?.school.name ?? 'Yema School'}
          </p>
          <h1 className="!text-white text-2xl font-extrabold tracking-tighter sm:text-3xl">
            Welcome{firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="mt-1 text-base text-[#cad5e2]">
            {ROLE_TITLES[user?.role ?? ''] ?? 'Staff'} · School Management System
          </p>
          </div>
        </div>

        <div className="text-sm sm:text-right">
          <p className="font-semibold text-[#e2e8f0]">{dateLabel}</p>
          {summary && (
            <p className="mt-1 text-[#d4a017]">
              Academic Year {summary.school.academicYear}
              {summary.school.currentTerm
                ? ` · ${summary.school.currentTerm}`
                : ''}
            </p>
          )}
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
        <p className="text-sm font-semibold text-slate-600">
          School overview
          <span className="ml-2 font-normal text-slate-400">
            Live figures from your school records
          </span>
        </p>

        <button
          type="button"
          onClick={() => {
            setLoading(true)
            setReloadKey((key) => key + 1)
          }}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl bg-[#0b1f3d] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#173868] disabled:opacity-60"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#fff1f2] p-4 text-sm font-medium text-[#c70036]"
        >
          {error}
        </div>
      )}

      {!summary && loading && (
        <p className="py-10 text-center text-sm font-medium text-slate-500">
          Loading the school overview...
        </p>
      )}

      {summary && (
        <>
          {/* KPI cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total Students"
              value={number.format(summary.students.total)}
              detail={`${number.format(summary.students.active)} active · ${number.format(summary.students.male)} boys, ${number.format(summary.students.female)} girls`}
              icon={Users}
              tone="bg-[#eef3fb] text-[#1f4585]"
            />
            <KpiCard
              label="Teaching Staff"
              value={number.format(summary.teachers.active)}
              detail={
                summary.teachers.onLeave > 0
                  ? `${summary.teachers.onLeave} on leave`
                  : 'All active teachers on duty'
              }
              icon={GraduationCap}
              tone="bg-[#fdf6e0] text-[#b8860b]"
            />
            <KpiCard
              label="Today's Attendance"
              value={today?.rate != null ? `${today.rate}%` : '—'}
              detail={
                today
                  ? `${today.present} present · ${today.late} late · ${today.absent} absent`
                  : 'Not recorded yet today'
              }
              icon={CalendarCheck}
              tone="bg-emerald-50 text-emerald-700"
            />
            {finance ? (
              <KpiCard
                label="Fees Collected"
                value={money(finance.collected)}
                detail={`${money(finance.collectedThisMonth)} this month`}
                icon={Wallet}
                tone="bg-[#f3e8ff] text-[#59168b]"
              />
            ) : (
              <KpiCard
                label="Active Subjects"
                value={number.format(summary.subjects.active)}
                detail={`${number.format(summary.assessments.thisYear)} assessments this year`}
                icon={Library}
                tone="bg-[#f3e8ff] text-[#59168b]"
              />
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Attendance */}
            <div className="min-w-0 lg:col-span-2">
              <Panel
                title="Attendance — last 7 days"
                subtitle="Share of recorded students who were present or late"
              >
                {week.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    No attendance has been recorded this week.
                  </p>
                ) : (
                  <div className="flex items-end gap-1.5 sm:gap-3">
                    {week.map((day) => (
                      <div
                        key={day.date}
                        className="flex min-w-0 flex-1 flex-col items-center gap-2"
                      >
                        <span className="text-[10px] font-bold text-[#0b1f3d] sm:text-xs">
                          {day.rate != null ? `${day.rate}%` : '—'}
                        </span>
                        <div className="flex h-36 w-full max-w-12 items-end rounded-t-lg bg-[#eef3fb]">
                          <div
                            className="w-full rounded-t-lg bg-[#0b1f3d]"
                            style={{ height: `${Math.max(day.rate ?? 0, 2)}%` }}
                            title={`${day.present} present, ${day.late} late, ${day.absent} absent, ${day.excused} excused`}
                          />
                        </div>
                        <span className="text-xs font-semibold text-slate-500">
                          {parseDay(day.date).toLocaleDateString('en-US', {
                            weekday: 'short',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>

            {/* Alerts */}
            <Panel title="Alerts" subtitle="Things that need attention">
              {alerts.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-700">
                  <CheckCircle2 size={20} className="shrink-0" />
                  Everything looks good. Nothing needs attention.
                </div>
              ) : (
                <ul className="space-y-3">
                  {alerts.map((alert) => {
                    const allowed =
                      alert.to && user && canAccessPage(user.role, alert.to)

                    const body = (
                      <>
                        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                        <span>{alert.text}</span>
                      </>
                    )

                    const tone =
                      alert.tone === 'warn'
                        ? 'bg-[#fdf6e0] text-[#8a6508]'
                        : 'bg-[#eef3fb] text-[#173868]'

                    return (
                      <li key={alert.text}>
                        {allowed ? (
                          <Link
                            to={`/${alert.to}`}
                            className={`flex gap-3 rounded-xl p-3 text-sm font-medium ${tone} hover:opacity-80`}
                          >
                            {body}
                          </Link>
                        ) : (
                          <div className={`flex gap-3 rounded-xl p-3 text-sm font-medium ${tone}`}>
                            {body}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Students by grade */}
            <Panel
              title="Students by grade"
              subtitle={`${number.format(summary.students.active)} active students`}
            >
              {grades.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No active students yet.
                </p>
              ) : (
                <ul className="space-y-3">
                  {grades.map((item) => (
                    <li key={item.grade}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-semibold text-slate-700">
                          {item.grade}
                        </span>
                        <span className="font-bold text-[#0b1f3d]">
                          {number.format(item.count)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#eef3fb]">
                        <div
                          className="h-2 rounded-full bg-[#d4a017]"
                          style={{ width: `${(item.count / maxGrade) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            {/* Finance or academics */}
            <div className="min-w-0 lg:col-span-2">
              {finance ? (
                <Panel
                  title="Fees and payments"
                  subtitle={`${number.format(finance.invoicesTotal)} invoices issued`}
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-[#eef3fb] p-4">
                      <p className="text-xs font-semibold text-slate-500">Invoiced</p>
                      <p className="mt-1 text-lg font-extrabold tracking-tight text-[#0b1f3d]">
                        {money(finance.invoiced)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#fdf6e0] p-4">
                      <p className="text-xs font-semibold text-slate-500">Outstanding</p>
                      <p className="mt-1 text-lg font-extrabold tracking-tight text-[#8a6508]">
                        {money(finance.outstanding)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {finance.openInvoices} open invoices
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#fff1f2] p-4">
                      <p className="text-xs font-semibold text-slate-500">Overdue</p>
                      <p className="mt-1 text-lg font-extrabold tracking-tight text-[#c70036]">
                        {money(finance.overdueAmount)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {finance.overdueInvoices} invoices
                      </p>
                    </div>
                  </div>

                  <h3 className="mb-2 mt-5 text-sm font-bold text-[#0b1f3d]">
                    Recent payments
                  </h3>

                  {finance.recentPayments.length === 0 ? (
                    <p className="py-4 text-sm text-slate-500">
                      No payments have been recorded yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {finance.recentPayments.map((payment) => (
                        <li
                          key={payment.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-800">
                              {payment.studentName}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {payment.feeName} · {payment.method} ·{' '}
                              {parseDay(payment.date).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </p>
                          </div>
                          <span className="shrink-0 font-bold text-[#0b1f3d]">
                            {money(payment.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              ) : (
                <Panel title="Academics" subtitle="This academic year">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-[#eef3fb] p-4">
                      <UserCheck size={20} className="text-[#1f4585]" />
                      <p className="mt-2 text-2xl font-extrabold tracking-tighter text-[#0b1f3d]">
                        {number.format(summary.students.active)}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">Active students</p>
                    </div>
                    <div className="rounded-xl bg-[#fdf6e0] p-4">
                      <Library size={20} className="text-[#b8860b]" />
                      <p className="mt-2 text-2xl font-extrabold tracking-tighter text-[#0b1f3d]">
                        {number.format(summary.subjects.active)}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">Active subjects</p>
                    </div>
                    <div className="rounded-xl bg-[#f3e8ff] p-4">
                      <ClipboardCheck size={20} className="text-[#59168b]" />
                      <p className="mt-2 text-2xl font-extrabold tracking-tighter text-[#0b1f3d]">
                        {number.format(summary.assessments.thisYear)}
                      </p>
                      <p className="text-xs font-semibold text-slate-500">Assessments</p>
                    </div>
                  </div>
                </Panel>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}


