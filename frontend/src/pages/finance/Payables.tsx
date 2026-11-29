import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, Wallet } from 'lucide-react'
import { api, money, todayString } from '../../api'
import { useOptions } from '../../useOptions'
import {
  Card, Field, Modal, Notice, PageHeader, Stat, Table, Tabs,
  btnGhost, btnPrimary, btnSmall, inputClass,
} from '../../components/ui'

interface Bill {
  id: string
  billNo: string
  supplierId: string
  supplierName: string
  supplierRef: string
  category: string
  description: string
  amount: number
  paid: number
  balance: number
  billDate: string
  dueDate: string
  poNo: string | null
}

interface SupplierPayment {
  id: string
  billNo: string
  supplierName: string
  amount: number
  method: string
  date: string
  reference: string
  voucherNo: string | null
}

const CATEGORIES = ['Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport', 'Rent', 'Marketing', 'Equipment', 'Other']
const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other']

export default function Payables() {
  const [tab, setTab] = useState<'bills' | 'payments'>('bills')
  const [bills, setBills] = useState<Bill[]>([])
  const [payments, setPayments] = useState<SupplierPayment[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [paying, setPaying] = useState<Bill | null>(null)
  const [adding, setAdding] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])
  const today = todayString()

  useEffect(() => {
    let active = true

    Promise.all([
      api<{ items?: Bill[] }>('/api/procurement/bills'),
      api<{ items?: SupplierPayment[] }>('/api/procurement/payments'),
    ]).then(([b, p]) => {
      if (!active) return
      if (b.ok) setBills(b.data.items ?? [])
      else setError(b.message)
      if (p.ok) setPayments(p.data.items ?? [])
    })

    return () => { active = false }
  }, [refresh])

  const open = bills.filter((bill) => bill.balance > 0)
  const owed = open.reduce((sum, bill) => sum + bill.balance, 0)
  const overdue = open.filter((bill) => bill.dueDate < today)

  return (
    <>
      <PageHeader
        title="Payables & Payments"
        subtitle="Bills from suppliers and what the school still owes. Goods received on a purchase order create the bill automatically."
        actions={<button type="button" className={btnPrimary} onClick={() => setAdding(true)}><Plus size={16} /> Add bill</button>}
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Open bills" value={open.length} />
        <Stat label="Total owed" value={money(owed)} tone="gold" />
        <Stat label="Overdue bills" value={overdue.length} tone={overdue.length ? 'red' : 'green'} detail={money(overdue.reduce((s, b) => s + b.balance, 0))} />
      </div>

      {error && <Notice>{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      <Tabs tabs={[{ id: 'bills', label: 'Bills' }, { id: 'payments', label: 'Payments made' }] as const} value={tab} onChange={setTab} />

      {tab === 'bills' ? (
        <Card title="Supplier bills">
          <Table
            headers={['Bill', 'Supplier', 'Description', 'Due', { label: 'Amount', right: true }, { label: 'Paid', right: true }, { label: 'Balance', right: true }, '']}
            empty={bills.length === 0 ? 'No bills yet.' : undefined}
          >
            {bills.map((bill) => (
              <tr key={bill.id}>
                <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{bill.billNo}{bill.poNo ? <span className="block text-xs font-normal text-slate-500">{bill.poNo}</span> : null}</td>
                <td className="px-3 py-3">{bill.supplierName}</td>
                <td className="px-3 py-3">{bill.description}</td>
                <td className={`px-3 py-3 ${bill.balance > 0 && bill.dueDate < today ? 'font-bold text-[#c70036]' : ''}`}>{bill.dueDate}</td>
                <td className="px-3 py-3 text-right">{money(bill.amount)}</td>
                <td className="px-3 py-3 text-right">{money(bill.paid)}</td>
                <td className="px-3 py-3 text-right font-bold">{money(bill.balance)}</td>
                <td className="px-3 py-3 text-right">
                  {bill.balance > 0 ? (
                    <button type="button" className={btnSmall} onClick={() => setPaying(bill)}><Wallet size={14} className="inline" /> Pay</button>
                  ) : <span className="text-xs font-bold text-emerald-700">Paid</span>}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <Card title="Payments made to suppliers" subtitle="Each payment creates an expense and a payment voucher.">
          <Table headers={['Date', 'Bill', 'Supplier', 'Method', 'Voucher', 'Reference', { label: 'Amount', right: true }]} empty={payments.length === 0 ? 'No payments yet.' : undefined}>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="px-3 py-3">{p.date}</td>
                <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{p.billNo}</td>
                <td className="px-3 py-3">{p.supplierName}</td>
                <td className="px-3 py-3">{p.method}</td>
                <td className="px-3 py-3">{p.voucherNo ?? '—'}</td>
                <td className="px-3 py-3">{p.reference || '—'}</td>
                <td className="px-3 py-3 text-right font-bold">{money(p.amount)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {paying && (
        <PayModal
          bill={paying}
          onClose={() => setPaying(null)}
          onDone={(message) => { setPaying(null); setNotice(message); reload() }}
        />
      )}
      {adding && (
        <BillModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); setNotice('Bill saved.'); reload() }} />
      )}
    </>
  )
}

function PayModal({ bill, onClose, onDone }: { bill: Bill; onClose: () => void; onDone: (message: string) => void }) {
  const [amount, setAmount] = useState(String(bill.balance))
  const [method, setMethod] = useState('Bank Transfer')
  const [date, setDate] = useState(todayString())
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)

    const result = await api<{ voucherNo?: string; status?: string }>(`/api/procurement/bills/${bill.id}/payments`, {
      method: 'POST',
      body: { amount: Number(amount), method, date, reference },
    })

    setSaving(false)

    if (!result.ok) {
      setError(result.message || 'Unable to record the payment.')
      return
    }

    onDone(`Payment recorded. Voucher ${result.data.voucherNo}${result.data.status === 'Pending' ? ' is waiting for approval.' : '.'}`)
  }

  return (
    <Modal title={`Pay ${bill.billNo}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        <p className="text-sm text-slate-600">{bill.supplierName} · balance {money(bill.balance)}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount" required><input className={inputClass} type="number" step="0.01" min="0.01" max={bill.balance} required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Method" required><select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Date" required><input className={inputClass} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Reference"><input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Record payment'}</button>
        </div>
      </form>
    </Modal>
  )
}

function BillModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const suppliers = useOptions('/api/procurement/suppliers', (row) => ({ value: String(row.id), label: String(row.name) }))
  const [form, setForm] = useState({ supplierId: '', supplierRef: '', category: 'Utilities', description: '', amount: '', billDate: todayString(), dueDate: todayString(30) })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (key: string, value: string) => setForm({ ...form, [key]: value })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)

    const result = await api('/api/procurement/bills', { method: 'POST', body: { ...form, amount: Number(form.amount) } })

    setSaving(false)

    if (!result.ok) {
      setError(result.message || 'Unable to save the bill.')
      return
    }

    onDone()
  }

  return (
    <Modal title="Add supplier bill" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        {suppliers.length === 0 && <Notice tone="info">Add the supplier first in Procurement → Suppliers.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier" required><select className={inputClass} required value={form.supplierId} onChange={(e) => set('supplierId', e.target.value)}><option value="" disabled>Select...</option>{suppliers.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
          <Field label="Supplier invoice no."><input className={inputClass} value={form.supplierRef} onChange={(e) => set('supplierRef', e.target.value)} /></Field>
          <Field label="Category" required><select className={inputClass} value={form.category} onChange={(e) => set('category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Amount" required><input className={inputClass} type="number" step="0.01" min="0.01" required value={form.amount} onChange={(e) => set('amount', e.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label="Description" required><input className={inputClass} required value={form.description} onChange={(e) => set('description', e.target.value)} /></Field></div>
          <Field label="Bill date" required><input className={inputClass} type="date" required value={form.billDate} onChange={(e) => set('billDate', e.target.value)} /></Field>
          <Field label="Due date" required><input className={inputClass} type="date" required value={form.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Save bill'}</button>
        </div>
      </form>
    </Modal>
  )
}
