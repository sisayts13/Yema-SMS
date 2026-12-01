import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, money } from '../../api'
import { Badge, Card, Field, Notice, PageHeader, Table, Tabs, btnPrimary, btnSmall, inputClass } from '../../components/ui'

type Tab = 'discounts' | 'corrections' | 'history'

interface Discount { id: string; studentName: string; kind: string; discountType: string; discountValue: number; invoiceNo: string | null; reason: string; status: string; requestedOn: string; requestedBy: string | null }
interface Invoice { id: string; invoiceNo: string; studentId: string; studentName: string; feeName: string; amount: number; discountAmount: number; paid: number }
interface History { cancelled: Array<{ invoiceNo: string; studentName: string; feeName: string; amount: number; reason: string; date: string; by: string | null }>; adjusted: Array<{ invoiceNo: string; oldAmount: number; newAmount: number; reason: string; date: string; by: string | null }> }

const KINDS = ['Sibling', 'Staff Child', 'Sponsored', 'Merit', 'Other', 'Fee Waiver']

export default function Adjustments() {
  const [tab, setTab] = useState<Tab>('discounts')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)

  function done(message: string) { setError(''); setNotice(message); setRefresh((n) => n + 1) }
  function fail(message: string) { setNotice(''); setError(message) }

  return (
    <>
      <PageHeader title="Discounts & Invoice Corrections" subtitle="Discounts and waivers need approval. Cancelling or correcting an invoice is an administrator action and is always recorded." />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'discounts', label: 'Discounts & waivers' },
          { id: 'corrections', label: 'Cancel or correct' },
          { id: 'history', label: 'History' },
        ]}
      />
      {tab === 'discounts' && <DiscountsTab key={refresh} onDone={done} onError={fail} />}
      {tab === 'corrections' && <CorrectionsTab key={refresh} onDone={done} onError={fail} />}
      {tab === 'history' && <HistoryTab key={refresh} />}
    </>
  )
}

function DiscountsTab({ onDone, onError }: { onDone: (m: string) => void; onError: (m: string) => void }) {
  const [rows, setRows] = useState<Discount[]>([])
  const [studentId, setStudentId] = useState('')
  const [kind, setKind] = useState('Sibling')
  const [discountType, setType] = useState<'Percent' | 'Fixed'>('Percent')
  const [discountValue, setValue] = useState('')
  const [invoiceId, setInvoiceId] = useState('')
  const [reason, setReason] = useState('')
  const [documentNote, setDocument] = useState('')
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    let active = true

    api<{ discounts: Discount[] }>('/api/payment-control/discounts').then((r) => {
      if (active && r.ok) setRows(r.data.discounts ?? [])
    })
    api<{ invoices: Invoice[] }>('/api/finance/invoices').then((r) => {
      if (active && r.ok) setInvoices(r.data.invoices ?? [])
    })

    return () => { active = false }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setLocalError('')
    const body: Record<string, unknown> = {
      studentId: studentId.trim(), kind, discountType, discountValue: Number(discountValue), reason: reason.trim(), documentNote: documentNote.trim(),
    }
    if (invoiceId) body.invoiceId = invoiceId
    const result = await api<{ status: string }>('/api/payment-control/discounts', { method: 'POST', body })
    setBusy(false)

    if (!result.ok) return onError(result.message)

    setReason('')
    setValue('')
    onDone(result.data.status === 'Approved' ? 'Discount applied.' : 'Sent to the school administrator for approval.')
  }

  async function decide(id: string, decision: 'Approved' | 'Rejected') {
    const result = await api(`/api/payment-control/discounts/${id}/decision`, { method: 'POST', body: { decision } })

    if (!result.ok) return onError(result.message)

    onDone(`Discount ${decision.toLowerCase()}.`)
  }

  return (
    <>
      <Card title="Request a discount or fee waiver" subtitle="A standing discount (no invoice) applies to every future bill. A fee waiver reduces one invoice." className="mb-6">
        {localError && <Notice>{localError}</Notice>}
        <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Student ID" required><input className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="S001" /></Field>
          <Field label="Type" required>
            <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value)}>
              {KINDS.map((k) => <option key={k}>{k}</option>)}
            </select>
          </Field>
          <Field label="Discount basis" required>
            <select className={inputClass} value={discountType} onChange={(e) => setType(e.target.value as 'Percent' | 'Fixed')}>
              <option value="Percent">Percent</option>
              <option value="Fixed">Fixed amount</option>
            </select>
          </Field>
          <Field label={discountType === 'Percent' ? 'Percent (max 100)' : 'Amount (ETB)'} required>
            <input className={inputClass} type="number" min={0.01} step="0.01" required value={discountValue} onChange={(e) => setValue(e.target.value)} />
          </Field>
          <Field label="Invoice (required for a fee waiver)">
            <select className={inputClass} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}>
              <option value="">No invoice (standing discount)</option>
              {invoices.filter((i) => !studentId || i.studentId === studentId.trim()).map((i) => (
                <option key={i.id} value={i.id}>{i.invoiceNo} · {i.feeName} · {money(i.amount)}</option>
              ))}
            </select>
          </Field>
          <Field label="Supporting document note">
            <input className={inputClass} value={documentNote} onChange={(e) => setDocument(e.target.value)} placeholder="e.g. sponsor letter ref. 44" />
          </Field>
          <Field label="Reason" required>
            <input className={inputClass} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex items-end justify-end">
            <button type="submit" className={btnPrimary} disabled={busy}>Submit</button>
          </div>
        </form>
      </Card>

      <Card title="Discount requests">
        <Table headers={['Student', 'Type', 'Basis', 'Value', 'Invoice', 'Reason', 'Requested', 'Status', '']} empty={rows.length === 0 ? 'No discount requests yet.' : undefined}>
          {rows.map((d) => (
            <tr key={d.id}>
              <td className="px-3 py-2 font-semibold">{d.studentName}</td>
              <td className="px-3 py-2">{d.kind}</td>
              <td className="px-3 py-2">{d.discountType}</td>
              <td className="px-3 py-2">{d.discountType === 'Percent' ? `${d.discountValue}%` : money(d.discountValue)}</td>
              <td className="px-3 py-2">{d.invoiceNo ?? 'Standing'}</td>
              <td className="px-3 py-2">{d.reason}</td>
              <td className="px-3 py-2">{d.requestedOn}{d.requestedBy ? ` · ${d.requestedBy}` : ''}</td>
              <td className="px-3 py-2"><Badge>{d.status}</Badge></td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                {d.status === 'Pending' && (
                  <>
                    <button type="button" className={btnSmall} onClick={() => decide(d.id, 'Approved')}>Approve</button>
                    <button type="button" className={btnSmall} onClick={() => decide(d.id, 'Rejected')}>Reject</button>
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

function CorrectionsTab({ onDone, onError }: { onDone: (m: string) => void; onError: (m: string) => void }) {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [invoiceId, setInvoiceId] = useState('')
  const [reason, setReason] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true

    api<{ invoices: Invoice[] }>('/api/finance/invoices').then((r) => {
      if (active && r.ok) setInvoices(r.data.invoices ?? [])
    })

    return () => { active = false }
  }, [])

  const chosen = invoices.find((i) => i.id === invoiceId)

  async function act(kind: 'cancel' | 'adjust') {
    if (!chosen) return
    setBusy(true)
    const result = kind === 'cancel'
      ? await api(`/api/payment-control/invoices/${chosen.id}/cancel`, { method: 'POST', body: { reason: reason.trim() } })
      : await api(`/api/payment-control/invoices/${chosen.id}/adjust`, { method: 'POST', body: { newAmount: Number(newAmount), reason: reason.trim() } })
    setBusy(false)

    if (!result.ok) return onError(result.message)

    setReason('')
    setNewAmount('')
    setInvoiceId('')
    onDone(kind === 'cancel' ? 'Invoice cancelled.' : 'Invoice corrected.')
  }

  return (
    <Card title="Cancel or correct an invoice" subtitle="An invoice with payments cannot be cancelled; reverse the payments first. A correction cannot go below what has already been paid.">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Invoice" required>
          <select className={inputClass} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}>
            <option value="">Choose an invoice</option>
            {invoices.map((i) => <option key={i.id} value={i.id}>{i.invoiceNo} · {i.studentName} · {i.feeName} · paid {money(i.paid)}</option>)}
          </select>
        </Field>
        <Field label="Reason" required>
          <input className={inputClass} minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label={chosen ? `Corrected amount (currently ${money(chosen.amount)})` : 'Corrected amount'}>
          <input className={inputClass} type="number" min={0.01} step="0.01" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-end justify-end gap-2">
          <button type="button" className={btnPrimary} disabled={busy || !chosen || reason.trim().length < 3 || !newAmount} onClick={() => act('adjust')}>Correct amount</button>
          <button type="button" className={btnSmall} disabled={busy || !chosen || reason.trim().length < 3} onClick={() => act('cancel')}>Cancel invoice</button>
        </div>
      </div>
    </Card>
  )
}

function HistoryTab() {
  const [data, setData] = useState<History | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<History>('/api/payment-control/invoice-history').then((r) => {
      if (!active) return
      if (r.ok) setData(r.data)
      else setError(r.message)
    })

    return () => { active = false }
  }, [])

  if (error) return <Notice>{error}</Notice>

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card title="Cancelled invoices">
        <Table headers={['Invoice', 'Student', 'Fee', { label: 'Amount', right: true }, 'Reason', 'Date', 'By']} empty={data?.cancelled.length === 0 ? 'None.' : undefined}>
          {data?.cancelled.map((c) => (
            <tr key={c.invoiceNo}>
              <td className="px-3 py-2 font-semibold">{c.invoiceNo}</td><td className="px-3 py-2">{c.studentName}</td><td className="px-3 py-2">{c.feeName}</td>
              <td className="px-3 py-2 text-right">{money(c.amount)}</td><td className="px-3 py-2">{c.reason}</td><td className="px-3 py-2">{c.date}</td><td className="px-3 py-2">{c.by ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Corrected invoices">
        <Table headers={['Invoice', { label: 'Was', right: true }, { label: 'Now', right: true }, 'Reason', 'Date', 'By']} empty={data?.adjusted.length === 0 ? 'None.' : undefined}>
          {data?.adjusted.map((a, i) => (
            <tr key={`${a.invoiceNo}-${i}`}>
              <td className="px-3 py-2 font-semibold">{a.invoiceNo}</td><td className="px-3 py-2 text-right">{money(a.oldAmount)}</td><td className="px-3 py-2 text-right">{money(a.newAmount)}</td>
              <td className="px-3 py-2">{a.reason}</td><td className="px-3 py-2">{a.date}</td><td className="px-3 py-2">{a.by ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}
