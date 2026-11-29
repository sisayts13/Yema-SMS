import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = '',
}: {
  title?: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}
    >
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && (
              <h2 className="text-lg font-extrabold tracking-tight text-[#0b1f3d]">
                {title}
              </h2>
            )}
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Stat({
  label,
  value,
  detail,
  tone = 'navy',
}: {
  label: string
  value: ReactNode
  detail?: string
  tone?: 'navy' | 'green' | 'gold' | 'red'
}) {
  const color = {
    navy: 'text-[#0b1f3d]',
    green: 'text-emerald-700',
    gold: 'text-[#8a6508]',
    red: 'text-[#c70036]',
  }[tone]

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-semibold text-slate-500">{label}</p>
      <p className={`mt-2 truncate text-2xl font-extrabold tracking-tighter ${color}`}>
        {value}
      </p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </div>
  )
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; badge?: number }>
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
            value === tab.id
              ? 'bg-[#0b1f3d] text-white shadow'
              : 'text-slate-600 hover:bg-[#eef3fb]'
          }`}
        >
          {tab.label}
          {tab.badge ? (
            <span className="rounded-full bg-[#d4a017] px-2 text-xs font-bold text-[#0b1f3d]">
              {tab.badge}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

const BADGE_TONES: Record<string, string> = {
  Approved: 'bg-emerald-50 text-emerald-700',
  Active: 'bg-emerald-50 text-emerald-700',
  Paid: 'bg-emerald-50 text-emerald-700',
  Received: 'bg-emerald-50 text-emerald-700',
  Accepted: 'bg-emerald-50 text-emerald-700',
  Enrolled: 'bg-emerald-50 text-emerald-700',
  Pending: 'bg-[#fdf6e0] text-[#8a6508]',
  Draft: 'bg-slate-100 text-slate-600',
  Applied: 'bg-[#eef3fb] text-[#173868]',
  Interview: 'bg-[#f3e8ff] text-[#59168b]',
  Rejected: 'bg-[#fff1f2] text-[#c70036]',
  Cancelled: 'bg-slate-100 text-slate-500',
  Resigned: 'bg-slate-100 text-slate-500',
  'On Leave': 'bg-[#fdf6e0] text-[#8a6508]',
  Low: 'bg-[#fff1f2] text-[#c70036]',
}

export function Badge({ children }: { children: string }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
        BADGE_TONES[children] ?? 'bg-[#eef3fb] text-[#173868]'
      }`}
    >
      {children}
    </span>
  )
}

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0b1f3d] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#173868] disabled:cursor-not-allowed disabled:opacity-60'

export const btnGhost =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-[#173868] transition hover:bg-[#eef3fb] disabled:cursor-not-allowed disabled:opacity-60'

export const btnDanger =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-[#fff1f2] px-3 py-1.5 text-sm font-semibold text-[#c70036] transition hover:bg-rose-100 disabled:opacity-60'

export const btnSmall =
  'rounded-lg px-2.5 py-1 text-xs font-semibold text-[#173868] transition hover:bg-[#eef3fb] disabled:opacity-50'

export const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#1f4585] focus:ring-4 focus:ring-[#1f4585]/15'

export function Field({
  label,
  required,
  error,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-slate-700">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-[#c70036]">{error}</span>}
    </label>
  )
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0b1f3d]/50 p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full rounded-2xl border-t-4 border-t-[#d4a017] bg-white p-6 shadow-2xl ${
          wide ? 'max-w-3xl' : 'max-w-xl'
        }`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight text-[#0b1f3d]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Notice({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success' | 'info'
  children: ReactNode
}) {
  const style = {
    error: 'bg-[#fff1f2] text-[#c70036]',
    success: 'bg-emerald-50 text-emerald-700',
    info: 'bg-[#eef3fb] text-[#173868]',
  }[tone]

  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`mb-4 rounded-xl p-3 text-sm font-medium ${style}`}>
      {children}
    </p>
  )
}

export function Table({
  headers,
  children,
  empty,
}: {
  headers: Array<string | { label: string; right?: boolean }>
  children: ReactNode
  empty?: string
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
            {headers.map((header) => {
              const h = typeof header === 'string' ? { label: header, right: false } : header

              return (
                <th key={h.label} className={`px-3 py-3 font-bold ${h.right ? 'text-right' : ''}`}>
                  {h.label}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty && (
        <p className="py-8 text-center text-sm text-slate-500">{empty}</p>
      )}
    </div>
  )
}
