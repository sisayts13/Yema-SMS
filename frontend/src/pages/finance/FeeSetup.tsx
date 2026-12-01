import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, money, todayString } from '../../api'
import { Card, Field, Notice, PageHeader, Tabs, Table, btnGhost, btnPrimary, btnSmall, inputClass } from '../../components/ui'

type Tab = 'structures' | 'assign' | 'bulk' | 'rules'

interface Structure { id: string; name: string; frequency: string; grade: string; amount: number; academicYear: string; feeType: string; active: boolean; assigned: number; invoices: number }
interface Assignment { id: string; studentName: string; grade: string; section: string; feeName: string; amount: number; status: string; note: string }
interface Settings { graceDays: number; penaltyType: 'None' | 'Percent' | 'Fixed'; penaltyValue: number }

export default function FeeSetup() {
  const [tab, setTab] = useState<Tab>('structures')
  const [structures, setStructures] = useState<Structure[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [settings, setSettings] = useState<Settings>({ graceDays: 0, penaltyType: 'None', penaltyValue: 0 })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    Promise.all([
      api<{ structures: Structure[] }>('/api/fee-setup/structures'),
      api<{ assignments: Assignment[] }>('/api/fee-setup/assignments'),
      api<{ settings: Settings }>('/api/fee-setup/settings'),
    ]).then(([s, a, c]) => {
      if (!active) return
      if (s.ok) setStructures(s.data.structures ?? [])
      if (a.ok) setAssignments(a.data.assignments ?? [])
      if (c.ok && c.data.settings) setSettings(c.data.settings)
      if (!s.ok) setError(s.message)
    })

    return () => { active = false }
  }, [refresh])

  async function run(action: () => Promise<{ ok: boolean; message: string; data: unknown }>, done: string) {
    setBusy(true)
    setError('')
    setNotice('')
    const result = await action()
    setBusy(false)

    if (!result.ok) return setError(result.message)

    setNotice(done)
    reload()
  }

  return (
    <>
      <PageHeader title="Fee Setup" subtitle="Fee structures by year and grade, who pays what, billing periods, and late penalties." />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'structures', label: 'Fee structures' },
          { id: 'assign', label: 'Assign fees' },
          { id: 'bulk', label: 'Bulk invoices' },
          { id: 'rules', label: 'Grace and penalties' },
        ]}
      />

      {tab === 'structures' && (
        <Card title="Fee structures" subtitle="Changing an amount only affects invoices created after the change. Each change is kept in history.">
          <Table headers={['Fee', 'Year', 'Grade', 'Frequency', 'Type', { label: 'Amount', right: true }, 'Assigned', 'Status', '']} empty={structures.length === 0 ? 'No fee structures yet. Create them in Fees & Invoices.' : undefined}>
            {structures.map((s) => (
              <StructureRow key={s.id} row={s} busy={busy} onSave={(body) => run(() => api(`/api/fee-setup/structures/${s.id}`, { method: 'PUT', body }), 'Fee structure saved.')} />
            ))}
          </Table>
        </Card>
      )}

      {tab === 'assign' && (
        <AssignForm structures={structures} busy={busy} onAssigned={(message) => { setNotice(message); reload() }} onError={setError} />
      )}

      {tab === 'assign' && (
        <Card title="Current assignments" className="mt-6">
          <Table headers={['Student', 'Grade', 'Section', 'Fee', { label: 'Amount', right: true }, 'Status', 'Note', '']} empty={assignments.length === 0 ? 'No fees assigned yet.' : undefined}>
            {assignments.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2 font-semibold">{a.studentName}</td>
                <td className="px-3 py-2">{a.grade}</td>
                <td className="px-3 py-2">{a.section}</td>
                <td className="px-3 py-2">{a.feeName}</td>
                <td className="px-3 py-2 text-right">{money(a.amount)}</td>
                <td className="px-3 py-2">{a.status}</td>
                <td className="px-3 py-2 text-slate-500">{a.note}</td>
                <td className="px-3 py-2 text-right">
                  <button type="button" className={btnSmall} disabled={busy} onClick={() => run(() => api(`/api/fee-setup/assignments/${a.id}/status`, { method: 'POST', body: { status: a.status === 'Active' ? 'Stopped' : 'Active' } }), 'Assignment updated.')}>
                    {a.status === 'Active' ? 'Stop' : 'Restart'}
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      {tab === 'bulk' && <BulkForm structures={structures} busy={busy} onDone={(message) => { setNotice(message); reload() }} onError={setError} />}

      {tab === 'rules' && (
        <RulesForm settings={settings} busy={busy} onSave={(body) => run(() => api('/api/fee-setup/settings', { method: 'PUT', body }), 'Settings saved.')} onApply={() => run(() => api('/api/fee-setup/penalties/apply', { method: 'POST', body: { asOf: todayString() } }), 'Late penalties applied for today.')} />
      )}
    </>
  )
}

function StructureRow({ row, busy, onSave }: { row: Structure; busy: boolean; onSave: (body: Record<string, unknown>) => void }) {
  const [amount, setAmount] = useState(String(row.amount))
  const [year, setYear] = useState(row.academicYear)

  return (
    <tr>
      <td className="px-3 py-2 font-semibold">{row.name}</td>
      <td className="px-3 py-2"><input className={`${inputClass} w-28`} value={year} onChange={(e) => setYear(e.target.value)} /></td>
      <td className="px-3 py-2">{row.grade}</td>
      <td className="px-3 py-2">{row.frequency}</td>
      <td className="px-3 py-2">{row.feeType}</td>
      <td className="px-3 py-2 text-right"><input className={`${inputClass} w-28 text-right`} type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></td>
      <td className="px-3 py-2">{row.assigned}</td>
      <td className="px-3 py-2">{row.active ? 'Active' : 'Inactive'}</td>
      <td className="px-3 py-2 text-right">
        <button type="button" className={btnSmall} disabled={busy} onClick={() => onSave({ amount: Number(amount), academicYear: year, active: row.active })}>Save</button>
      </td>
    </tr>
  )
}

function AssignForm({ structures, busy, onAssigned, onError }: { structures: Structure[]; busy: boolean; onAssigned: (m: string) => void; onError: (m: string) => void }) {
  const [feeStructureId, setFee] = useState('')
  const [grade, setGrade] = useState('')
  const [section, setSection] = useState('')
  const [studentIds, setStudentIds] = useState('')
  const [customAmount, setCustom] = useState('')
  const [note, setNote] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const ids = studentIds.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    const body: Record<string, unknown> = { feeStructureId, note }

    if (ids.length) body.studentIds = ids
    else { if (grade) body.grade = grade; if (section) body.section = section }
    if (customAmount) body.customAmount = Number(customAmount)

    const result = await api<{ assigned: number }>('/api/fee-setup/assignments', { method: 'POST', body })

    if (!result.ok) return onError(result.message)

    onAssigned(`${result.data.assigned} student(s) assigned. Students already on this fee were skipped.`)
  }

  return (
    <Card title="Assign a fee" subtitle="Pick students by ID, or leave them blank and choose a grade and section.">
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Fee" required>
          <select className={inputClass} required value={feeStructureId} onChange={(e) => setFee(e.target.value)}>
            <option value="">Choose a fee</option>
            {structures.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.grade} · {money(s.amount)}</option>)}
          </select>
        </Field>
        <Field label="Note">
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. bus route 3" />
        </Field>
        <Field label="Grade">
          <input className={inputClass} value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="e.g. Grade 1" />
        </Field>
        <Field label="Section">
          <input className={inputClass} value={section} onChange={(e) => setSection(e.target.value)} placeholder="e.g. A" />
        </Field>
        <Field label="Student IDs (optional, separated by commas)">
          <input className={inputClass} value={studentIds} onChange={(e) => setStudentIds(e.target.value)} placeholder="S001, S002" />
        </Field>
        <Field label="Custom amount (variable fees only)">
          <input className={inputClass} type="number" value={customAmount} onChange={(e) => setCustom(e.target.value)} />
        </Field>
        <div className="md:col-span-2 flex justify-end">
          <button type="submit" className={btnPrimary} disabled={busy || !feeStructureId}>Assign fee</button>
        </div>
      </form>
    </Card>
  )
}

function BulkForm({ structures, busy, onDone, onError }: { structures: Structure[]; busy: boolean; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [feeStructureId, setFee] = useState('')
  const [period, setPeriod] = useState('')
  const [dueDate, setDue] = useState(todayString(14))
  const [grade, setGrade] = useState('')
  const [section, setSection] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = await api<{ created: number; alreadyBilled: number; coveredByScholarship: number }>('/api/fee-setup/bulk-invoices', {
      method: 'POST',
      body: { feeStructureId, period, dueDate, grade, section },
    })

    if (!result.ok) return onError(result.message)

    onDone(`${result.data.created} invoice(s) created. ${result.data.alreadyBilled} already billed for this period, ${result.data.coveredByScholarship} covered by a scholarship.`)
  }

  return (
    <Card title="Bulk invoices" subtitle="Bill every assigned student for one period. Running it twice for the same period never bills a student twice.">
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Fee" required>
          <select className={inputClass} required value={feeStructureId} onChange={(e) => setFee(e.target.value)}>
            <option value="">Choose a fee</option>
            {structures.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.grade}</option>)}
          </select>
        </Field>
        <Field label="Billing period" required>
          <input className={inputClass} required value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="2026-12, 2026-Q2 or 2026" />
        </Field>
        <Field label="Due date" required>
          <input className={inputClass} type="date" required value={dueDate} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Only grade (optional)">
          <input className={inputClass} value={grade} onChange={(e) => setGrade(e.target.value)} />
        </Field>
        <Field label="Only section (optional)">
          <input className={inputClass} value={section} onChange={(e) => setSection(e.target.value)} />
        </Field>
        <div className="md:col-span-2 flex justify-end">
          <button type="submit" className={btnPrimary} disabled={busy}>Generate invoices</button>
        </div>
      </form>
    </Card>
  )
}

function RulesForm({ settings, busy, onSave, onApply }: { settings: Settings; busy: boolean; onSave: (b: Record<string, unknown>) => void; onApply: () => void }) {
  const [graceDays, setGrace] = useState(String(settings.graceDays))
  const [penaltyType, setType] = useState(settings.penaltyType)
  const [penaltyValue, setValue] = useState(String(settings.penaltyValue))

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card title="Due dates, grace and penalties" subtitle="A penalty is added as a separate invoice when an invoice is past due after the grace period.">
        <form
          className="grid grid-cols-1 gap-4"
          onSubmit={(e) => { e.preventDefault(); onSave({ graceDays: Number(graceDays), penaltyType, penaltyValue: Number(penaltyValue) }) }}
        >
          <Field label="Grace period (days after the due date)">
            <input className={inputClass} type="number" min={0} value={graceDays} onChange={(e) => setGrace(e.target.value)} />
          </Field>
          <Field label="Penalty type">
            <select className={inputClass} value={penaltyType} onChange={(e) => setType(e.target.value as Settings['penaltyType'])}>
              <option value="None">No penalty</option>
              <option value="Percent">Percent of the unpaid amount</option>
              <option value="Fixed">Fixed amount</option>
            </select>
          </Field>
          <Field label="Penalty value">
            <input className={inputClass} type="number" min={0} value={penaltyValue} onChange={(e) => setValue(e.target.value)} />
          </Field>
          <div className="flex justify-end"><button type="submit" className={btnPrimary} disabled={busy}>Save rules</button></div>
        </form>
      </Card>
      <Card title="Apply penalties now" subtitle="Adds penalty invoices for every overdue invoice that is still unpaid. Each invoice is penalised once.">
        <button type="button" className={btnGhost} disabled={busy || settings.penaltyType === 'None'} onClick={onApply}>Apply late penalties for today</button>
      </Card>
    </div>
  )
}
