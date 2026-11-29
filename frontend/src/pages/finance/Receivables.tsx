import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Printer, MessageSquare } from 'lucide-react'
import { api, money, todayString } from '../../api'
import { useCurrentUser } from '../../auth'
import { printFeeReceipt } from '../../documents'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { useOptions } from '../../useOptions'
import {
  Card, Field, Modal, Notice, PageHeader, Stat, Table, Tabs,
  btnGhost, btnPrimary, btnSmall, inputClass,
} from '../../components/ui'

interface Overdue {
  id: string
  invoiceNo: string
  studentId: string
  studentName: string
  grade: string
  feeName: string
  balance: number
  dueDate: string
  daysLate: number
  guardianName: string
  guardianPhone: string
  reminders: number
  lastReminder: string | null
}

interface Payment {
  id: string
  receiptNo: string
  invoiceNo: string
  studentName: string
  amount: number
  method: string
  date: string
}

type Tab = 'overdue' | 'installments' | 'scholarships' | 'receipts'

export default function Receivables() {
  const user = useCurrentUser()
  const [tab, setTab] = useState<Tab>('overdue')

  const students = useOptions('/api/finance/students', (row) => ({
    value: String(row.id),
    label: `${row.name} (${row.id}) - ${row.grade}`,
  }))

  return (
    <>
      <PageHeader
        title="Receivables & Receipts"
        subtitle="Follow up unpaid school fees, split fees into installments, manage scholarships and reprint receipts."
      />

      <Tabs
        tabs={[
          { id: 'overdue', label: 'Overdue & reminders' },
          { id: 'installments', label: 'Installments' },
          { id: 'scholarships', label: 'Scholarships' },
          { id: 'receipts', label: 'Receipts' },
        ] as const}
        value={tab}
        onChange={setTab}
      />

      {tab === 'overdue' && <OverduePanel />}
      {tab === 'installments' && <InstallmentPanel students={students} />}
      {tab === 'scholarships' && (
        <ScholarshipPanel students={students} canWrite={user?.role === 'school_admin'} />
      )}
      {tab === 'receipts' && <ReceiptPanel />}
    </>
  )
}

function OverduePanel() {
  const [items, setItems] = useState<Overdue[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [target, setTarget] = useState<Overdue | null>(null)
  const [channel, setChannel] = useState('SMS')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [refresh, setRefresh] = useState(0)

  const load = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    api<{ items?: Overdue[] }>(`/api/fee-tools/overdue?today=${todayString()}`).then((result) => {
      if (!active) return
      if (result.ok) setItems(result.data.items ?? [])
      else setError(result.message)
    })

    return () => { active = false }
  }, [refresh])

  const total = items.reduce((sum, item) => sum + item.balance, 0)

  function open(item: Overdue) {
    setTarget(item)
    setChannel('SMS')
    setMessage(
      `Dear ${item.guardianName}, this is a reminder from the school that ${item.feeName} of ${money(item.balance)} for ${item.studentName} (${item.grade}) was due on ${item.dueDate}. Please pay as soon as possible. Thank you.`,
    )
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!target) return
    setSaving(true)

    const result = await api('/api/fee-tools/reminders', {
      method: 'POST',
      body: { invoiceId: target.id, channel, message },
    })

    setSaving(false)

    if (!result.ok) {
      setError(result.message)
      return
    }

    setTarget(null)
    setNotice('Reminder recorded.')
    load()
  }

  return (
    <>
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <Stat label="Overdue invoices" value={items.length} tone={items.length ? 'red' : 'green'} />
        <Stat label="Overdue amount" value={money(total)} tone={items.length ? 'red' : 'green'} />
      </div>

      <Card
        title="Overdue fees"
        subtitle="Yema writes the message and records the follow-up. Send it by SMS, phone or Telegram yourself, then record it."
      >
        {error && <Notice>{error}</Notice>}
        {notice && <Notice tone="success">{notice}</Notice>}

        <Table
          headers={['Student', 'Invoice', 'Fee', 'Due', 'Days late', { label: 'Balance', right: true }, 'Guardian', 'Reminders', '']}
          empty={items.length === 0 ? 'No overdue fees. Well done.' : undefined}
        >
          {items.map((item) => (
            <tr key={item.id}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{item.studentName}<span className="block text-xs font-normal text-slate-500">{item.grade}</span></td>
              <td className="px-3 py-3">{item.invoiceNo}</td>
              <td className="px-3 py-3">{item.feeName}</td>
              <td className="px-3 py-3">{item.dueDate}</td>
              <td className="px-3 py-3 font-bold text-[#c70036]">{item.daysLate}</td>
              <td className="px-3 py-3 text-right font-bold">{money(item.balance)}</td>
              <td className="px-3 py-3">{item.guardianName}<span className="block text-xs text-slate-500">{item.guardianPhone}</span></td>
              <td className="px-3 py-3">{item.reminders}{item.lastReminder ? <span className="block text-xs text-slate-500">last {item.lastReminder}</span> : null}</td>
              <td className="px-3 py-3 text-right">
                <button type="button" className={btnSmall} onClick={() => open(item)}>
                  <MessageSquare size={14} className="inline" /> Remind
                </button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {target && (
        <Modal title={`Reminder for ${target.studentName}`} onClose={() => setTarget(null)}>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Channel">
              <select className={inputClass} value={channel} onChange={(e) => setChannel(e.target.value)}>
                {['SMS', 'Phone Call', 'Telegram', 'In Person', 'Other'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Message">
              <textarea className={inputClass} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <p className="text-xs text-slate-500">Guardian phone: {target.guardianPhone}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => navigator.clipboard?.writeText(message)}>Copy message</button>
              <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Record as sent'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

function InstallmentPanel({ students }: { students: Array<{ value: string; label: string }> }) {
  const fees = useOptions('/api/finance/fees', (row) => ({
    value: String(row.id),
    label: `${row.name} - ${row.grade} - ${money(Number(row.amount))}`,
  }))

  const [studentId, setStudentId] = useState('')
  const [feeId, setFeeId] = useState('')
  const [count, setCount] = useState('3')
  const [firstDue, setFirstDue] = useState(todayString(30))
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')

    const result = await api<{ invoices?: string[] }>('/api/fee-tools/installments', {
      method: 'POST',
      body: { studentId, feeStructureId: feeId, count: Number(count), firstDueDate: firstDue },
    })

    setSaving(false)

    if (!result.ok) {
      setError(result.message)
      return
    }

    setMessage(`Created ${result.data.invoices?.length} invoices: ${result.data.invoices?.join(', ')}.`)
  }

  return (
    <Card title="Installment plan" subtitle="Splits one fee into equal monthly invoices. An active scholarship is applied first.">
      {error && <Notice>{error}</Notice>}
      {message && <Notice tone="success">{message}</Notice>}

      <form onSubmit={submit} className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <Field label="Student" required>
          <select className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="" disabled>Select...</option>
            {students.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Fee" required>
          <select className={inputClass} required value={feeId} onChange={(e) => setFeeId(e.target.value)}>
            <option value="" disabled>Select...</option>
            {fees.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Number of installments (2-12)" required>
          <input className={inputClass} type="number" min={2} max={12} required value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="First due date" required>
          <input className={inputClass} type="date" required value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Creating...' : 'Create installments'}</button>
        </div>
      </form>
    </Card>
  )
}

function ScholarshipPanel({ students, canWrite }: { students: Array<{ value: string; label: string }>; canWrite: boolean }) {
  const fields: FieldDef[] = [
    { key: 'studentId', label: 'Student', type: 'select', required: true, options: students, inTable: false },
    { key: 'studentName', label: 'Student', inForm: false },
    { key: 'kind', label: 'Kind', type: 'select', required: true, options: ['Sibling', 'Staff Child', 'Sponsored', 'Merit', 'Other'] },
    { key: 'discountType', label: 'Type', type: 'select', required: true, options: ['Percent', 'Fixed'] },
    { key: 'discountValue', label: 'Value', type: 'number', required: true, right: true },
    { key: 'reason', label: 'Reason' },
    { key: 'active', label: 'Active', type: 'checkbox' },
  ]

  return (
    <>
      {!canWrite && <Notice tone="info">Only the school administrator can approve scholarships and discounts.</Notice>}
      <ResourceTable
        endpoint="/api/fee-tools/scholarships"
        title="Scholarships and discounts"
        subtitle="Active scholarships are applied automatically when a student is invoiced."
        singular="Scholarship"
        fields={fields}
        canWrite={canWrite}
      />
    </>
  )
}

function ReceiptPanel() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ payments?: Payment[] }>('/api/finance/payments').then((result) => {
      if (!active) return
      if (result.ok) setPayments(result.data.payments ?? [])
      else setError(result.message)
    })

    return () => { active = false }
  }, [])

  const needle = query.trim().toLowerCase()
  const shown = payments.filter((p) => !needle || `${p.receiptNo} ${p.studentName} ${p.invoiceNo}`.toLowerCase().includes(needle))

  return (
    <Card title="Receipts" subtitle="Find a payment and print the receipt again.">
      {error && <Notice>{error}</Notice>}
      <input className={`${inputClass} mb-4 max-w-sm`} placeholder="Search receipt, student or invoice" value={query} onChange={(e) => setQuery(e.target.value)} />
      <Table headers={['Receipt', 'Date', 'Student', 'Invoice', { label: 'Amount', right: true }, '']} empty={shown.length === 0 ? 'No receipts found.' : undefined}>
        {shown.slice(0, 100).map((p) => (
          <tr key={p.id}>
            <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{p.receiptNo}</td>
            <td className="px-3 py-3">{p.date}</td>
            <td className="px-3 py-3">{p.studentName}</td>
            <td className="px-3 py-3">{p.invoiceNo}</td>
            <td className="px-3 py-3 text-right font-bold">{money(p.amount)}</td>
            <td className="px-3 py-3 text-right">
              <button type="button" className={btnSmall} onClick={async () => setError(await printFeeReceipt(p.receiptNo))}>
                <Printer size={14} className="inline" /> Print
              </button>
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
