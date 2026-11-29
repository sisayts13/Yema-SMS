import { useEffect, useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { api, downloadCsv, money, todayString, currentYear } from '../../api'
import { loadSchool } from '../../documents'
import { esc, letterhead, printDocument } from '../../print'
import { Card, Notice, PageHeader, Stat, Table, Tabs, btnGhost, inputClass } from '../../components/ui'

interface Summary {
  feeIncome: number
  otherIncome: number
  otherIncomeBySource: Array<{ source: string; total: number }>
  income: number
  expenses: number
  net: number
  expensesByCategory: Array<{ category: string; total: number }>
  months: Array<{ month: string; income: number; expenses: number }>
}

interface Bucket { bucket: string; count: number; amount: number }
interface GradeRow { grade: string; invoices: number; invoiced: number; collected: number; outstanding: number }

type Tab = 'income' | 'fees' | 'aging'

export default function Statements() {
  const year = currentYear()
  const [tab, setTab] = useState<Tab>('income')
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(todayString())

  return (
    <>
      <PageHeader title="Statements & Reports" subtitle="Income statement, fee collection and aging reports for the school." />
      <Tabs
        tabs={[
          { id: 'income', label: 'Income statement' },
          { id: 'fees', label: 'Fee collection' },
          { id: 'aging', label: 'Aging' },
        ] as const}
        value={tab}
        onChange={setTab}
      />
      {tab === 'income' && <IncomeStatement from={from} to={to} setFrom={setFrom} setTo={setTo} />}
      {tab === 'fees' && <FeeCollection />}
      {tab === 'aging' && <Aging />}
    </>
  )
}

function IncomeStatement({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  const [data, setData] = useState<Summary | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<Summary>(`/api/accounting/summary?from=${from}&to=${to}`).then((result) => {
      if (!active) return
      if (result.ok) { setData(result.data); setError('') } else setError(result.message)
    })

    return () => { active = false }
  }, [from, to])

  async function print() {
    if (!data) return
    const school = await loadSchool()
    const rows = (items: Array<[string, number]>) => items.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="n">${esc(money(v, school.currency))}</td></tr>`).join('')

    printDocument('Income statement', `${letterhead(school.name, 'Income statement')}
      <p class="muted">Period: ${esc(from)} to ${esc(to)}</p>
      <table><tr><th>Income</th><th class="n">Amount</th></tr>
        ${rows([['School fees', data.feeIncome], ...data.otherIncomeBySource.map((s): [string, number] => [s.source, s.total])])}
        <tr><td><strong>Total income</strong></td><td class="n"><strong>${esc(money(data.income, school.currency))}</strong></td></tr></table>
      <table><tr><th>Expenses</th><th class="n">Amount</th></tr>
        ${rows(data.expensesByCategory.map((c): [string, number] => [c.category, c.total]))}
        <tr><td><strong>Total expenses</strong></td><td class="n"><strong>${esc(money(data.expenses, school.currency))}</strong></td></tr></table>
      <div class="row total"><span>Net result</span><span>${esc(money(data.net, school.currency))}</span></div>`)
  }

  return (
    <>
      {error && <Notice>{error}</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className={`${inputClass} w-40`} type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className={`${inputClass} w-40`} type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
        <button type="button" className={btnGhost} onClick={print} disabled={!data}><Printer size={16} /> Print</button>
        <button type="button" className={btnGhost} disabled={!data} onClick={() => data && downloadCsv(`income-statement-${from}-${to}.csv`, [
          ['Item', 'Amount'], ['School fees', data.feeIncome],
          ...data.otherIncomeBySource.map((s) => [s.source, s.total] as [string, number]),
          ['Total income', data.income],
          ...data.expensesByCategory.map((c) => [`Expense: ${c.category}`, c.total] as [string, number]),
          ['Total expenses', data.expenses], ['Net result', data.net],
        ])}><Download size={16} /> CSV</button>
      </div>

      {data && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-3">
            <Stat label="Total income" value={money(data.income)} tone="green" />
            <Stat label="Total expenses" value={money(data.expenses)} tone="red" />
            <Stat label="Net result" value={money(data.net)} tone={data.net >= 0 ? 'navy' : 'red'} detail={data.net >= 0 ? 'Surplus' : 'Deficit'} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Income">
              <Table headers={['Source', { label: 'Amount', right: true }]}>
                <tr><td className="px-3 py-3">School fees</td><td className="px-3 py-3 text-right font-bold">{money(data.feeIncome)}</td></tr>
                {data.otherIncomeBySource.map((s) => (
                  <tr key={s.source}><td className="px-3 py-3">{s.source}</td><td className="px-3 py-3 text-right font-bold">{money(s.total)}</td></tr>
                ))}
              </Table>
            </Card>
            <Card title="Expenses (approved)">
              <Table headers={['Category', { label: 'Amount', right: true }]} empty={data.expensesByCategory.length === 0 ? 'No approved expenses in this period.' : undefined}>
                {data.expensesByCategory.map((c) => (
                  <tr key={c.category}><td className="px-3 py-3">{c.category}</td><td className="px-3 py-3 text-right font-bold">{money(c.total)}</td></tr>
                ))}
              </Table>
            </Card>
          </div>

          <Card title="By month" className="mt-6">
            <Table headers={['Month', { label: 'Income', right: true }, { label: 'Expenses', right: true }, { label: 'Net', right: true }]}>
              {data.months.map((m) => (
                <tr key={m.month}>
                  <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{m.month}</td>
                  <td className="px-3 py-3 text-right">{money(m.income)}</td>
                  <td className="px-3 py-3 text-right">{money(m.expenses)}</td>
                  <td className={`px-3 py-3 text-right font-bold ${m.income - m.expenses < 0 ? 'text-[#c70036]' : ''}`}>{money(m.income - m.expenses)}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </>
  )
}

function FeeCollection() {
  const [items, setItems] = useState<GradeRow[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ items?: GradeRow[] }>('/api/accounting/fee-collection').then((result) => {
      if (!active) return
      if (result.ok) setItems(result.data.items ?? []); else setError(result.message)
    })

    return () => { active = false }
  }, [])

  const total = items.reduce((t, i) => ({ invoiced: t.invoiced + i.invoiced, collected: t.collected + i.collected, outstanding: t.outstanding + i.outstanding }), { invoiced: 0, collected: 0, outstanding: 0 })

  return (
    <Card title="Fee collection by grade" subtitle={`${total.invoiced ? Math.round((total.collected / total.invoiced) * 100) : 0}% of invoiced fees collected`}>
      {error && <Notice>{error}</Notice>}
      <Table headers={['Grade', { label: 'Invoices', right: true }, { label: 'Invoiced', right: true }, { label: 'Collected', right: true }, { label: 'Outstanding', right: true }, 'Collected %']} empty={items.length === 0 ? 'No invoices yet.' : undefined}>
        {items.map((i) => {
          const pct = i.invoiced ? Math.round((i.collected / i.invoiced) * 100) : 0

          return (
            <tr key={i.grade}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{i.grade}</td>
              <td className="px-3 py-3 text-right">{i.invoices}</td>
              <td className="px-3 py-3 text-right">{money(i.invoiced)}</td>
              <td className="px-3 py-3 text-right">{money(i.collected)}</td>
              <td className="px-3 py-3 text-right font-bold">{money(i.outstanding)}</td>
              <td className="w-40 px-3 py-3"><div className="h-2 rounded-full bg-[#eef3fb]"><div className="h-2 rounded-full bg-[#d4a017]" style={{ width: `${pct}%` }} /></div><span className="text-xs text-slate-500">{pct}%</span></td>
            </tr>
          )
        })}
      </Table>
    </Card>
  )
}

function Aging() {
  const [data, setData] = useState<{ receivables: Bucket[]; payables: Bucket[] }>({ receivables: [], payables: [] })
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ receivables: Bucket[]; payables: Bucket[] }>(`/api/accounting/aging?today=${todayString()}`).then((result) => {
      if (!active) return
      if (result.ok) setData(result.data); else setError(result.message)
    })

    return () => { active = false }
  }, [])

  const table = (title: string, subtitle: string, rows: Bucket[]) => (
    <Card title={title} subtitle={subtitle}>
      <Table headers={['Age', { label: 'Count', right: true }, { label: 'Amount', right: true }]}>
        {rows.map((r) => (
          <tr key={r.bucket}>
            <td className="px-3 py-3">{r.bucket}</td>
            <td className="px-3 py-3 text-right">{r.count}</td>
            <td className={`px-3 py-3 text-right font-bold ${r.amount > 0 && r.bucket !== 'Not yet due' ? 'text-[#c70036]' : ''}`}>{money(r.amount)}</td>
          </tr>
        ))}
        <tr className="bg-[#f8f9fc]"><td className="px-3 py-3 font-bold">Total</td><td className="px-3 py-3 text-right font-bold">{rows.reduce((s, r) => s + r.count, 0)}</td><td className="px-3 py-3 text-right font-bold">{money(rows.reduce((s, r) => s + r.amount, 0))}</td></tr>
      </Table>
    </Card>
  )

  return (
    <>
      {error && <Notice>{error}</Notice>}
      <div className="grid gap-6 lg:grid-cols-2">
        {table('Student fees owed to the school', 'Unpaid invoices by how late they are', data.receivables)}
        {table('Bills the school owes', 'Unpaid supplier bills by how late they are', data.payables)}
      </div>
    </>
  )
}
