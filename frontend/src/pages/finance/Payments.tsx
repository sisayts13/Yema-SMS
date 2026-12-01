import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, money, todayString } from '../../api'
import { Card, Field, Notice, PageHeader, Table, Tabs, Badge, btnPrimary, btnSmall, inputClass } from '../../components/ui'

type Tab = 'collect' | 'daily' | 'reversals'
const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other']

interface Payment { id: string; receiptNo: string; invoiceNo: string; studentName: string; amount: number; method: string; date: string }
interface Reversal { id: string; kind: string; status: string; receiptNo: string; studentName: string; amount: number; reason: string; requestedOn: string; requestedBy: string | null }
interface Daily {
  date: string
  payments: Array<{ receiptNo: string; studentName: string; invoiceNo: string; feeName: string; amount: number; method: string; cashier: string }>
  income: Array<{ receiptNo: string; source: string; description: string; amount: number; method: string }>
  byMethod: Array<{ method: string; total: number; count: number }>
  feeTotal: number
  incomeTotal: number
}

export default function Payments() {
  const [tab, setTab] = useState<Tab>('collect')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)

  function done(message: string) { setError(''); setNotice(message); setRefresh((n) => n + 1) }
  function fail(message: string) { setNotice(''); setError(message) }

  return (
    <>
      <PageHeader title="Payments & Receipts" subtitle="Collect fees, check today's collection, and request reversals or refunds. Every receipt is numbered and logged." />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'collect', label: 'Collect fee' },
          { id: 'daily', label: 'Daily collection' },
          { id: 'reversals', label: 'Reversals & refunds' },
        ]}
      />
      {tab === 'collect' && <CollectForm onDone={done} onError={fail} />}
      {tab === 'daily' && <DailyCollection key={refresh} />}
      {tab === 'reversals' && <ReversalsTab key={refresh} onDone={done} onError={fail} />}
    </>
  )
}

function CollectForm({ onDone, onError }: { onDone: (m: string) => void; onError: (m: string) => void }) {
  const [studentId, setStudentId] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Cash')
  const [paymentDate, setDate] = useState(todayString())
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const result = await api<{ receipts?: unknown[] }>('/api/payment-control/allocate', {
      method: 'POST',
      body: { studentId: studentId.trim(), amount: Number(amount), method, paymentDate, reference: reference.trim() },
    })
    setBusy(false)

    if (!result.ok) return onError(result.message || 'The payment could not be recorded.')

    const count = result.data.receipts?.length ?? 1
    setAmount('')
    setReference('')
    onDone(`Payment recorded. ${count} receipt${count > 1 ? 's' : ''} issued, oldest invoices first.`)
  }

  return (
    <Card title="Collect a fee payment" subtitle="The amount is spread over the student's oldest unpaid invoices. A payment larger than the balance is refused.">
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Student ID" required>
          <input className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="S001" />
        </Field>
        <Field label="Amount (ETB)" required>
          <input className={inputClass} type="number" min={0.01} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Method" required>
          <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Payment date" required>
          <input className={inputClass} type="date" required value={paymentDate} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Reference (bank slip or transaction number)">
          <input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <div className="flex items-end justify-end">
          <button type="submit" className={btnPrimary} disabled={busy}>Record payment and print receipt</button>
        </div>
      </form>
    </Card>
  )
}

function DailyCollection() {
  const [date, setDate] = useState(todayString())
  const [data, setData] = useState<Daily | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<Daily>(`/api/finance-reports/daily-collection?date=${date}`).then((result) => {
      if (!active) return
      if (result.ok) { setData(result.data); setError('') } else setError(result.message)
    })

    return () => { active = false }
  }, [date])

  return (
    <>
      {error && <Notice>{error}</Notice>}
      <Card title="Daily collection" actions={<input className={inputClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}>
        {data && (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-[#eef3fb] p-4"><p className="text-xs font-semibold text-slate-500">Fees collected</p><p className="text-xl font-extrabold text-[#0b1f3d]">{money(data.feeTotal)}</p></div>
              <div className="rounded-xl bg-[#eef3fb] p-4"><p className="text-xs font-semibold text-slate-500">Other income</p><p className="text-xl font-extrabold text-[#0b1f3d]">{money(data.incomeTotal)}</p></div>
              <div className="rounded-xl bg-[#eef3fb] p-4"><p className="text-xs font-semibold text-slate-500">Receipts today</p><p className="text-xl font-extrabold text-[#0b1f3d]">{data.payments.length}</p></div>
            </div>
            <Table headers={['Receipt', 'Student', 'Invoice', 'Fee', 'Method', 'Cashier', { label: 'Amount', right: true }]} empty={data.payments.length === 0 ? 'No fee payments on this day.' : undefined}>
              {data.payments.map((p) => (
                <tr key={p.receiptNo}>
                  <td className="px-3 py-2 font-semibold">{p.receiptNo}</td>
                  <td className="px-3 py-2">{p.studentName}</td>
                  <td className="px-3 py-2">{p.invoiceNo}</td>
                  <td className="px-3 py-2">{p.feeName}</td>
                  <td className="px-3 py-2">{p.method}</td>
                  <td className="px-3 py-2">{p.cashier}</td>
                  <td className="px-3 py-2 text-right">{money(p.amount)}</td>
                </tr>
              ))}
            </Table>
            {data.byMethod.length > 0 && (
              <p className="mt-4 text-sm text-slate-600">
                By method: {data.byMethod.map((m) => `${m.method} ${money(m.total)} (${m.count})`).join(' · ')}
              </p>
            )}
          </>
        )}
      </Card>
    </>
  )
}

function ReversalsTab({ onDone, onError }: { onDone: (m: string) => void; onError: (m: string) => void }) {
  const [rows, setRows] = useState<Reversal[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [paymentId, setPaymentId] = useState('')
  const [kind, setKind] = useState<'Reversal' | 'Refund'>('Reversal')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true

    Promise.all([
      api<{ reversals: Reversal[] }>('/api/payment-control/reversals'),
      api<{ payments: Payment[] }>('/api/finance/payments'),
    ]).then(([r, p]) => {
      if (!active) return
      if (r.ok) setRows(r.data.reversals ?? [])
      if (p.ok) setPayments((p.data as unknown as { payments?: Payment[] }).payments ?? [])
    })

    return () => { active = false }
  }, [])

  async function request(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const result = await api<{ status: string }>('/api/payment-control/reversals', { method: 'POST', body: { paymentId, kind, reason: reason.trim() } })
    setBusy(false)

    if (!result.ok) return onError(result.message)

    setReason('')
    onDone(result.data.status === 'Approved' ? 'Reversal completed.' : 'Request sent to the school administrator for approval.')
  }

  async function decide(id: string, decision: 'Approved' | 'Rejected') {
    const result = await api(`/api/payment-control/reversals/${id}/decision`, { method: 'POST', body: { decision } })

    if (!result.ok) return onError(result.message)

    onDone(`Reversal ${decision.toLowerCase()}.`)
  }

  return (
    <>
      <Card title="Request a reversal or refund" subtitle="Payments are never edited or deleted. A reversal cancels a receipt; a refund returns money to the parent. The administrator approves the request." className="mb-6">
        <form onSubmit={request} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Receipt" required>
            <select className={inputClass} required value={paymentId} onChange={(e) => setPaymentId(e.target.value)}>
              <option value="">Choose a receipt</option>
              {payments.map((p) => <option key={p.id} value={p.id}>{p.receiptNo} · {p.studentName} · {money(p.amount)}</option>)}
            </select>
          </Field>
          <Field label="Type" required>
            <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as 'Reversal' | 'Refund')}>
              <option>Reversal</option>
              <option>Refund</option>
            </select>
          </Field>
          <Field label="Reason" required>
            <input className={inputClass} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. entered for the wrong student" />
          </Field>
          <div className="flex items-end justify-end">
            <button type="submit" className={btnPrimary} disabled={busy || !paymentId}>Send request</button>
          </div>
        </form>
      </Card>

      <Card title="Reversal and refund requests">
        <Table headers={['Receipt', 'Student', 'Type', { label: 'Amount', right: true }, 'Reason', 'Requested', 'Status', '']} empty={rows.length === 0 ? 'No requests yet.' : undefined}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-3 py-2 font-semibold">{r.receiptNo}</td>
              <td className="px-3 py-2">{r.studentName}</td>
              <td className="px-3 py-2">{r.kind}</td>
              <td className="px-3 py-2 text-right">{money(r.amount)}</td>
              <td className="px-3 py-2">{r.reason}</td>
              <td className="px-3 py-2">{r.requestedOn}{r.requestedBy ? ` · ${r.requestedBy}` : ''}</td>
              <td className="px-3 py-2"><Badge>{r.status}</Badge></td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                {r.status === 'Pending' && (
                  <>
                    <button type="button" className={btnSmall} onClick={() => decide(r.id, 'Approved')}>Approve</button>
                    <button type="button" className={btnSmall} onClick={() => decide(r.id, 'Rejected')}>Reject</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}
