import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Printer, Search } from 'lucide-react'
import { api, money, todayString } from '../../api'
import { printFeeReceipt } from '../../documents'
import { Badge, Card, Field, Notice, PageHeader, Table, btnPrimary, btnSmall, inputClass } from '../../components/ui'

const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other']

interface StudentHit { id: string; name: string; grade: string; section: string }
interface Statement {
  student: { studentId: string; name: string; grade: string; section: string }
  invoices: Array<{ invoiceNo: string; feeName: string; dueDate: string; net: number; paid: number; balance: number }>
  totals: { billed: number; discounts: number; paid: number; balance: number }
}
interface Receipt { receiptNo: string; invoiceNo: string; amount: number }
interface Today { feeTotal: number; payments: Array<{ receiptNo: string; studentName: string; amount: number; method: string }> }

export default function FeeDesk() {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<StudentHit[]>([])
  const [chosen, setChosen] = useState<StudentHit | null>(null)
  const [statement, setStatement] = useState<Statement | null>(null)
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [error, setError] = useState('')
  const [today, setToday] = useState<Today | null>(null)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    api<Today>(`/api/finance-reports/daily-collection?date=${todayString()}`).then((r) => {
      if (active && r.ok) setToday(r.data)
    })
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) { setHits([]); return }
    let active = true
    const t = setTimeout(() => {
      api<{ students: StudentHit[] }>(`/api/students?search=${encodeURIComponent(q)}`).then((r) => {
        if (active && r.ok) setHits((r.data.students ?? []).slice(0, 8))
      })
    }, 250)
    return () => { active = false; clearTimeout(t) }
  }, [query])

  // Reloads the student's balance. Keeps the receipts shown after a payment.
  async function loadStatement(s: StudentHit) {
    const r = await api<Statement>(`/api/finance-reports/student-statement/${encodeURIComponent(s.id)}`)
    if (r.ok) setStatement(r.data)
    else setError(r.message)
  }

  async function pick(s: StudentHit) {
    setChosen(s)
    setReceipts([])
    setError('')
    await loadStatement(s)
  }

  return (
    <>
      <PageHeader title="Fee Desk" subtitle="Find a student, take the payment, and print the receipt." />
      {error && <Notice>{error}</Notice>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-2">
          <Card title="1. Find the student">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className={`${inputClass} pl-9`}
                placeholder="Type a name or admission number"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <ul className="mt-3 divide-y divide-slate-100">
              {hits.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => pick(s)} className="flex w-full items-center justify-between px-2 py-2 text-left hover:bg-[#eef3fb]">
                    <span className="font-semibold text-[#0b1f3d]">{s.name}</span>
                    <span className="text-xs text-slate-500">{s.id} · {s.grade} {s.section}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Today at this desk" subtitle={today ? `${today.payments.length} receipts · ${money(today.feeTotal)}` : undefined}>
            <Table headers={['Receipt', 'Student', 'Method', { label: 'Amount', right: true }]} empty={today?.payments.length === 0 ? 'No payments yet today.' : undefined}>
              {today?.payments.map((p) => (
                <tr key={p.receiptNo}>
                  <td className="px-3 py-2 font-semibold">{p.receiptNo}</td>
                  <td className="px-3 py-2">{p.studentName}</td>
                  <td className="px-3 py-2">{p.method}</td>
                  <td className="px-3 py-2 text-right">{money(p.amount)}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-3">
          {!chosen && <Card><p className="py-10 text-center text-sm text-slate-500">Choose a student to see what they owe.</p></Card>}

          {chosen && statement && (
            <>
              <Card title={statement.student.name} subtitle={`${statement.student.studentId} · ${statement.student.grade} ${statement.student.section}`}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[#eef3fb] p-4"><p className="text-xs font-semibold text-slate-500">Total fees</p><p className="text-xl font-extrabold text-[#0b1f3d]">{money(statement.totals.billed)}</p></div>
                  <div className="rounded-xl bg-emerald-50 p-4"><p className="text-xs font-semibold text-slate-500">Paid so far</p><p className="text-xl font-extrabold text-emerald-700">{money(statement.totals.paid)}</p></div>
                  <div className="rounded-xl bg-[#fdf6e0] p-4"><p className="text-xs font-semibold text-slate-500">Still owed</p><p className="text-xl font-extrabold text-[#8a6508]">{money(statement.totals.balance)}</p></div>
                </div>
                <div className="mt-4">
                  <Table headers={['Fee', 'Due', { label: 'Balance', right: true }, 'Status']} empty={statement.invoices.length === 0 ? 'No fees on this student yet.' : undefined}>
                    {statement.invoices.map((i) => (
                      <tr key={i.invoiceNo}>
                        <td className="px-3 py-2">{i.feeName}</td>
                        <td className="px-3 py-2">{i.dueDate}</td>
                        <td className="px-3 py-2 text-right">{money(i.balance)}</td>
                        <td className="px-3 py-2"><Badge>{i.balance <= 0 ? 'Paid' : i.paid > 0 ? 'Partially Paid' : 'Unpaid'}</Badge></td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </Card>

              {statement.totals.balance > 0 && (
                <Card title="2. Take the payment">
                  <PaymentForm
                    studentId={statement.student.studentId}
                    suggested={statement.totals.balance}
                    onError={setError}
                    onDone={(list) => { setReceipts(list); setError(''); setRefresh((n) => n + 1); void loadStatement(chosen) }}
                  />
                </Card>
              )}

              {statement.totals.balance <= 0 && <Notice tone="success">This student has paid everything owed.</Notice>}

              {receipts.length > 0 && (
                <Card title="Receipts">
                  <ul className="space-y-2">
                    {receipts.map((r) => (
                      <li key={r.receiptNo} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                        <span><span className="font-semibold text-[#0b1f3d]">{r.receiptNo}</span> · {r.invoiceNo} · {money(r.amount)}</span>
                        <button type="button" className={btnSmall} onClick={() => printFeeReceipt(r.receiptNo)}><Printer size={14} className="inline" /> Print receipt</button>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}

function PaymentForm({ studentId, suggested, onDone, onError }: { studentId: string; suggested: number; onDone: (r: Receipt[]) => void; onError: (m: string) => void }) {
  const [amount, setAmount] = useState(String(suggested))
  const [method, setMethod] = useState('Cash')
  const [paymentDate, setDate] = useState(todayString())
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const r = await api<{ receipts: Receipt[] }>('/api/payment-control/allocate', {
      method: 'POST',
      body: { studentId, amount: Number(amount), method, paymentDate, reference: reference.trim() },
    })
    setBusy(false)
    if (!r.ok) return onError(r.message || 'The payment could not be recorded.')
    onDone(r.data.receipts ?? [])
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label="Amount received (ETB)" required>
        <input className={inputClass} type="number" min={0.01} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="How was it paid?" required>
        <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
          {METHODS.map((m) => <option key={m}>{m}</option>)}
        </select>
      </Field>
      <Field label="Date" required>
        <input className={inputClass} type="date" required value={paymentDate} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Bank slip or transaction number">
        <input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
      </Field>
      <div className="md:col-span-2 flex justify-end">
        <button type="submit" className={btnPrimary} disabled={busy}>Take payment and create receipt</button>
      </div>
    </form>
  )
}
