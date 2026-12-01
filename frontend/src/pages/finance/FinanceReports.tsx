import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, money, currentYear, todayString } from '../../api'
import { Card, Field, Notice, PageHeader, Table, Tabs, btnPrimary, inputClass } from '../../components/ui'

type Tab = 'monthly' | 'grades' | 'discounts' | 'cashiers' | 'statement'

export default function FinanceReports() {
  const [tab, setTab] = useState<Tab>('monthly')

  return (
    <>
      <PageHeader title="Finance Reports" subtitle="Collections, outstanding balances, discounts and cashier totals. Figures come from posted receipts and invoices." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'monthly', label: 'Monthly revenue' },
          { id: 'grades', label: 'Collection by grade' },
          { id: 'discounts', label: 'Discounts' },
          { id: 'cashiers', label: 'Cashier totals' },
          { id: 'statement', label: 'Student statement' },
        ]}
      />
      {tab === 'monthly' && <Monthly />}
      {tab === 'grades' && <Grades />}
      {tab === 'discounts' && <Discounts />}
      {tab === 'cashiers' && <Cashiers />}
      {tab === 'statement' && <Statement />}
    </>
  )
}

function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!path) return
    let active = true

    api<T>(path).then((r) => {
      if (!active) return
      if (r.ok) { setData(r.data); setError('') } else setError(r.message)
    })

    return () => { active = false }
  }, [path])

  return { data, error }
}

function Monthly() {
  const [year, setYear] = useState(String(currentYear()))
  const { data, error } = useFetch<{ months: Array<{ month: string; fees: number; other: number }> }>(`/api/finance-reports/monthly-revenue?year=${year}`)

  return (
    <Card title={`Monthly revenue ${year}`} actions={<input className={`${inputClass} w-28`} value={year} onChange={(e) => setYear(e.target.value)} />}>
      {error && <Notice>{error}</Notice>}
      <Table headers={['Month', { label: 'Fees', right: true }, { label: 'Other income', right: true }, { label: 'Total', right: true }]}>
        {data?.months.map((m) => (
          <tr key={m.month}>
            <td className="px-3 py-2 font-semibold">{m.month}</td>
            <td className="px-3 py-2 text-right">{money(m.fees)}</td>
            <td className="px-3 py-2 text-right">{money(m.other)}</td>
            <td className="px-3 py-2 text-right font-bold">{money(m.fees + m.other)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function Grades() {
  const { data, error } = useFetch<{ grades: Array<{ grade: string; students: number; billed: number; discounts: number; collected: number; outstanding: number }> }>('/api/finance-reports/grade-collection')

  return (
    <Card title="Collection by grade">
      {error && <Notice>{error}</Notice>}
      <Table headers={['Grade', 'Students', { label: 'Billed', right: true }, { label: 'Discounts', right: true }, { label: 'Collected', right: true }, { label: 'Outstanding', right: true }]} empty={data?.grades.length === 0 ? 'No invoices yet.' : undefined}>
        {data?.grades.map((g) => (
          <tr key={g.grade}>
            <td className="px-3 py-2 font-semibold">{g.grade}</td><td className="px-3 py-2">{g.students}</td>
            <td className="px-3 py-2 text-right">{money(g.billed)}</td><td className="px-3 py-2 text-right">{money(g.discounts)}</td>
            <td className="px-3 py-2 text-right">{money(g.collected)}</td><td className="px-3 py-2 text-right">{money(g.outstanding)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function DateRange({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <div className="mb-4 flex flex-wrap gap-3">
      <input className={`${inputClass} w-44`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
      <input className={`${inputClass} w-44`} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
    </div>
  )
}

function Discounts() {
  const [from, setFrom] = useState(`${currentYear()}-01-01`)
  const [to, setTo] = useState(todayString())
  const { data, error } = useFetch<{ rows: Array<{ date: string; studentName: string; grade: string; invoiceNo: string; feeName: string; discount: number; reason: string }>; total: number }>(`/api/finance-reports/discounts?from=${from}&to=${to}`)

  return (
    <Card title="Discounts given" subtitle={data ? `Total ${money(data.total)}` : undefined}>
      <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
      {error && <Notice>{error}</Notice>}
      <Table headers={['Date', 'Student', 'Grade', 'Invoice', 'Fee', 'Reason', { label: 'Discount', right: true }]} empty={data?.rows.length === 0 ? 'No discounts in this period.' : undefined}>
        {data?.rows.map((r, i) => (
          <tr key={`${r.invoiceNo}-${i}`}>
            <td className="px-3 py-2">{r.date}</td><td className="px-3 py-2 font-semibold">{r.studentName}</td><td className="px-3 py-2">{r.grade}</td>
            <td className="px-3 py-2">{r.invoiceNo}</td><td className="px-3 py-2">{r.feeName}</td><td className="px-3 py-2">{r.reason}</td>
            <td className="px-3 py-2 text-right">{money(r.discount)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function Cashiers() {
  const [from, setFrom] = useState(todayString(-30))
  const [to, setTo] = useState(todayString())
  const { data, error } = useFetch<{ rows: Array<{ cashier: string; receipts: number; total: number; cash: number | null }> }>(`/api/finance-reports/cashier-performance?from=${from}&to=${to}`)

  return (
    <Card title="Cashier totals">
      <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
      {error && <Notice>{error}</Notice>}
      <Table headers={['Cashier', { label: 'Receipts', right: true }, { label: 'Total', right: true }, { label: 'Cash', right: true }]} empty={data?.rows.length === 0 ? 'No receipts in this period.' : undefined}>
        {data?.rows.map((r) => (
          <tr key={r.cashier}>
            <td className="px-3 py-2 font-semibold">{r.cashier}</td>
            <td className="px-3 py-2 text-right">{r.receipts}</td>
            <td className="px-3 py-2 text-right">{money(r.total)}</td>
            <td className="px-3 py-2 text-right">{money(r.cash ?? 0)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

interface Statement {
  student: { studentId: string; name: string; grade: string; section: string }
  invoices: Array<{ invoiceNo: string; feeName: string; date: string; dueDate: string; gross: number; discount: number; net: number; paid: number; balance: number }>
  payments: Array<{ receiptNo: string; date: string; invoiceNo: string; amount: number; method: string; reference: string }>
  totals: { billed: number; discounts: number; paid: number; balance: number }
}

function Statement() {
  const [studentId, setStudentId] = useState('')
  const [active, setActive] = useState('')
  const { data, error } = useFetch<Statement>(active ? `/api/finance-reports/student-statement/${encodeURIComponent(active)}` : null)

  function submit(event: FormEvent) {
    event.preventDefault()
    setActive(studentId.trim())
  }

  return (
    <>
      <Card title="Student statement" subtitle="Everything billed, discounted, paid and still owed for one student.">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <Field label="Student ID"><input className={`${inputClass} w-48`} value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="S001" /></Field>
          <button type="submit" className={btnPrimary} disabled={!studentId.trim()}>Show statement</button>
        </form>
      </Card>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      {data && (
        <div className="mt-6 space-y-6">
          <Card title={`${data.student.name} · ${data.student.grade} ${data.student.section}`.trim()} subtitle={`Balance owed ${money(data.totals.balance)} · Billed ${money(data.totals.billed)} · Discounts ${money(data.totals.discounts)} · Paid ${money(data.totals.paid)}`}>
            <Table headers={['Invoice', 'Fee', 'Issued', 'Due', { label: 'Gross', right: true }, { label: 'Discount', right: true }, { label: 'Paid', right: true }, { label: 'Balance', right: true }]} empty={data.invoices.length === 0 ? 'No invoices.' : undefined}>
              {data.invoices.map((i) => (
                <tr key={i.invoiceNo}>
                  <td className="px-3 py-2 font-semibold">{i.invoiceNo}</td><td className="px-3 py-2">{i.feeName}</td><td className="px-3 py-2">{i.date}</td><td className="px-3 py-2">{i.dueDate}</td>
                  <td className="px-3 py-2 text-right">{money(i.gross)}</td><td className="px-3 py-2 text-right">{money(i.discount)}</td>
                  <td className="px-3 py-2 text-right">{money(i.paid)}</td><td className="px-3 py-2 text-right font-bold">{money(i.balance)}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Payments received">
            <Table headers={['Receipt', 'Date', 'Invoice', 'Method', 'Reference', { label: 'Amount', right: true }]} empty={data.payments.length === 0 ? 'No payments yet.' : undefined}>
              {data.payments.map((p) => (
                <tr key={p.receiptNo}>
                  <td className="px-3 py-2 font-semibold">{p.receiptNo}</td><td className="px-3 py-2">{p.date}</td><td className="px-3 py-2">{p.invoiceNo}</td>
                  <td className="px-3 py-2">{p.method}</td><td className="px-3 py-2">{p.reference}</td><td className="px-3 py-2 text-right">{money(p.amount)}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}
    </>
  )
}
