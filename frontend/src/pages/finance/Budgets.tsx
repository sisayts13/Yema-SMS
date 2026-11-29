import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, money, todayString, currentYear } from '../../api'
import { useCurrentUser } from '../../auth'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { Card, Notice, PageHeader, Table, Tabs, inputClass } from '../../components/ui'

interface BudgetLine { category: string; budget: number; actual: number }

const CATEGORIES = ['Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport', 'Rent', 'Marketing', 'Equipment', 'Other']

const fields: FieldDef[] = [
  { key: 'academicYear', label: 'Academic year', required: true, placeholder: '2026/2027' },
  { key: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES },
  { key: 'amount', label: 'Budget (ETB)', type: 'number', required: true, right: true },
]

export default function Budgets() {
  const user = useCurrentUser()
  const [tab, setTab] = useState<'budgets' | 'actual' | 'settings'>('budgets')

  return (
    <>
      <PageHeader title="Budgets & Settings" subtitle="Plan spending for the academic year and compare it with what was spent." />

      <Tabs
        tabs={[
          { id: 'budgets', label: 'Budgets' },
          { id: 'actual', label: 'Budget vs actual' },
          { id: 'settings', label: 'Finance settings' },
        ] as const}
        value={tab}
        onChange={setTab}
      />

      {tab === 'budgets' && (
        <>
          {user?.role !== 'school_admin' && <Notice tone="info">Only the school administrator can set budgets.</Notice>}
          <ResourceTable endpoint="/api/accounting/budgets" title="Annual budgets" singular="Budget" fields={fields} canWrite={user?.role === 'school_admin'} />
        </>
      )}
      {tab === 'actual' && <Actual />}
      {tab === 'settings' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Fee structures" subtitle="Tuition, transport, books and other fees by grade.">
            <Link to="/finance" className="text-sm font-bold text-[#1f4585] hover:underline">Open Fees & Invoices →</Link>
          </Card>
          <Card title="School and currency" subtitle="School name, academic year, term and currency.">
            <Link to="/settings" className="text-sm font-bold text-[#1f4585] hover:underline">Open Settings →</Link>
          </Card>
        </div>
      )}
    </>
  )
}

function Actual() {
  const year = currentYear()
  const [academicYear, setAcademicYear] = useState(`${year}/${year + 1}`)
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(todayString())
  const [lines, setLines] = useState<BudgetLine[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ budgets?: BudgetLine[] }>(
      `/api/accounting/summary?from=${from}&to=${to}&academicYear=${encodeURIComponent(academicYear)}`,
    ).then((result) => {
      if (!active) return
      if (result.ok) { setLines(result.data.budgets ?? []); setError('') } else setError(result.message)
    })

    return () => { active = false }
  }, [academicYear, from, to])

  return (
    <Card title="Budget vs actual" subtitle="Approved expenses in the period compared with the budget.">
      {error && <Notice>{error}</Notice>}
      <div className="mb-4 flex flex-wrap gap-3">
        <input className={`${inputClass} w-36`} aria-label="Academic year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
        <input className={`${inputClass} w-40`} type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className={`${inputClass} w-40`} type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <Table headers={['Category', { label: 'Budget', right: true }, { label: 'Spent', right: true }, { label: 'Left', right: true }, 'Used']} empty={lines.length === 0 ? 'No budget set for this academic year.' : undefined}>
        {lines.map((line) => {
          const used = line.budget > 0 ? Math.round((line.actual / line.budget) * 100) : line.actual > 0 ? 100 : 0

          return (
            <tr key={line.category}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{line.category}</td>
              <td className="px-3 py-3 text-right">{money(line.budget)}</td>
              <td className="px-3 py-3 text-right">{money(line.actual)}</td>
              <td className={`px-3 py-3 text-right font-bold ${line.budget - line.actual < 0 ? 'text-[#c70036]' : ''}`}>{money(line.budget - line.actual)}</td>
              <td className="w-40 px-3 py-3">
                <div className="h-2 rounded-full bg-[#eef3fb]">
                  <div className={`h-2 rounded-full ${used > 100 ? 'bg-[#c70036]' : 'bg-[#d4a017]'}`} style={{ width: `${Math.min(used, 100)}%` }} />
                </div>
                <span className="text-xs text-slate-500">{used}%</span>
              </td>
            </tr>
          )
        })}
      </Table>
    </Card>
  )
}
