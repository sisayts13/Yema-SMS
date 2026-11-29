import { useEffect, useState, type FormEvent } from 'react'
import { RotateCcw, Plus } from 'lucide-react'
import { api, money, todayString } from '../api'
import { useCurrentUser } from '../auth'
import ResourceTable, { type FieldDef } from '../components/ResourceTable'
import { useOptions } from '../useOptions'
import { Badge, Card, Field, Modal, Notice, PageHeader, Table, Tabs, btnGhost, btnPrimary, btnSmall, inputClass } from '../components/ui'

export function Transport() {
  const user = useCurrentUser()
  const canWrite = user?.role === 'school_admin' || user?.role === 'registrar'
  const [tab, setTab] = useState<'routes' | 'riders'>('routes')
  const [refresh, setRefresh] = useState(0)

  const routes = useOptions('/api/operations/transport/routes', (r) => ({ value: String(r.id), label: String(r.name) }))
  const students = useOptions('/api/assessments/students', (r) => ({ value: String(r.id), label: `${r.name} (${r.id})` }))

  const routeFields: FieldDef[] = [
    { key: 'name', label: 'Route', required: true },
    { key: 'vehicle', label: 'Vehicle plate' },
    { key: 'driverName', label: 'Driver' },
    { key: 'driverPhone', label: 'Driver phone' },
    { key: 'capacity', label: 'Seats', type: 'number', step: '1', required: true, initial: 30, right: true },
    { key: 'assigned', label: 'Riders', inForm: false, right: true },
    { key: 'monthlyFee', label: 'Monthly fee', type: 'number', required: true, initial: 0, right: true },
    { key: 'active', label: 'Active', type: 'checkbox' },
  ]

  const riderFields: FieldDef[] = [
    { key: 'routeId', label: 'Route', type: 'select', required: true, options: routes, inTable: false },
    { key: 'routeName', label: 'Route', inForm: false },
    { key: 'studentId', label: 'Student', type: 'select', required: true, options: students, inTable: false },
    { key: 'studentName', label: 'Student', inForm: false },
    { key: 'pickupPoint', label: 'Pick-up point' },
  ]

  return (
    <>
      <PageHeader title="Transport" subtitle="School bus routes, drivers and the students who ride. The transport fee is invoiced in Fees & Invoices." />
      {!canWrite && <Notice tone="info">You can view transport. The administrator and registrar edit it.</Notice>}
      <Tabs tabs={[{ id: 'routes', label: 'Routes' }, { id: 'riders', label: 'Students on routes' }] as const} value={tab} onChange={setTab} />
      {tab === 'routes' ? (
        <ResourceTable endpoint="/api/operations/transport/routes" title="Routes" singular="Route" fields={routeFields} canWrite={canWrite} reloadKey={refresh} onChanged={() => setRefresh((n) => n + 1)} />
      ) : (
        <ResourceTable endpoint="/api/operations/transport/assignments" title="Students on routes" singular="Rider" fields={riderFields} canWrite={canWrite} />
      )}
    </>
  )
}

interface Loan { id: string; bookTitle: string; studentId: string; studentName: string; borrowedOn: string; dueOn: string; returnedOn: string | null; fine: number }

export function Library() {
  const user = useCurrentUser()
  const canWrite = user?.role === 'school_admin' || user?.role === 'registrar'
  const [tab, setTab] = useState<'books' | 'loans'>('books')

  const bookFields: FieldDef[] = [
    { key: 'title', label: 'Title', required: true },
    { key: 'author', label: 'Author' },
    { key: 'isbn', label: 'ISBN' },
    { key: 'category', label: 'Category' },
    { key: 'copies', label: 'Copies', type: 'number', step: '1', required: true, initial: 1, right: true },
    { key: 'available', label: 'Available', inForm: false, right: true },
  ]

  return (
    <>
      <PageHeader title="Library" subtitle="Books, borrowing and returns." />
      <Tabs tabs={[{ id: 'books', label: 'Books' }, { id: 'loans', label: 'Borrowing' }] as const} value={tab} onChange={setTab} />
      {tab === 'books' ? <ResourceTable endpoint="/api/operations/library/books" title="Books" singular="Book" fields={bookFields} canWrite={canWrite} /> : <Loans canWrite={canWrite} />}
    </>
  )
}

function Loans({ canWrite }: { canWrite: boolean }) {
  const [loans, setLoans] = useState<Loan[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [lending, setLending] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const today = todayString()

  useEffect(() => {
    let active = true

    api<{ items?: Loan[] }>('/api/operations/library/loans').then((r) => {
      if (!active) return
      if (r.ok) setLoans(r.data.items ?? []); else setError(r.message)
    })

    return () => { active = false }
  }, [refresh])

  async function giveBack(loan: Loan) {
    const raw = window.prompt('Fine per late day (ETB). Leave 0 for no fine.', '0')

    if (raw === null) return

    const r = await api<{ fine?: number }>(`/api/operations/library/loans/${loan.id}/return`, { method: 'POST', body: { returnedOn: today, finePerDay: Number(raw) || 0 } })

    if (!r.ok) { setError(r.message); return }

    setError('')
    setNotice(`Returned.${r.data.fine ? ` Fine: ${money(r.data.fine)}.` : ''}`)
    setRefresh((n) => n + 1)
  }

  return (
    <Card title="Borrowing" actions={canWrite ? <button type="button" className={btnPrimary} onClick={() => setLending(true)}><Plus size={16} /> Lend a book</button> : undefined}>
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      <Table headers={['Book', 'Student', 'Borrowed', 'Due', 'Status', { label: 'Fine', right: true }, '']} empty={loans.length === 0 ? 'No loans yet.' : undefined}>
        {loans.map((loan) => {
          const late = !loan.returnedOn && loan.dueOn < today

          return (
            <tr key={loan.id}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{loan.bookTitle}</td>
              <td className="px-3 py-3">{loan.studentName}<span className="block text-xs text-slate-500">{loan.studentId}</span></td>
              <td className="px-3 py-3">{loan.borrowedOn}</td>
              <td className={`px-3 py-3 ${late ? 'font-bold text-[#c70036]' : ''}`}>{loan.dueOn}</td>
              <td className="px-3 py-3">{loan.returnedOn ? <Badge>Received</Badge> : late ? <Badge>Rejected</Badge> : <Badge>Pending</Badge>}<span className="ml-1 text-xs text-slate-500">{loan.returnedOn ? `returned ${loan.returnedOn}` : late ? 'overdue' : 'out'}</span></td>
              <td className="px-3 py-3 text-right">{loan.fine ? money(loan.fine) : '—'}</td>
              <td className="px-3 py-3 text-right">{canWrite && !loan.returnedOn && <button type="button" className={btnSmall} onClick={() => giveBack(loan)}><RotateCcw size={14} className="inline" /> Return</button>}</td>
            </tr>
          )
        })}
      </Table>
      {lending && <Lend onClose={() => setLending(false)} onDone={() => { setLending(false); setNotice('Loan recorded.'); setRefresh((n) => n + 1) }} />}
    </Card>
  )
}

function Lend({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const books = useOptions('/api/operations/library/books', (r) => ({ value: String(r.id), label: `${r.title} (${r.available} available)` }))
  const students = useOptions('/api/assessments/students', (r) => ({ value: String(r.id), label: `${r.name} (${r.id})` }))
  const [bookId, setBookId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [dueOn, setDueOn] = useState(todayString(14))
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()

    const r = await api('/api/operations/library/loans', { method: 'POST', body: { bookId, studentId, borrowedOn: todayString(), dueOn } })

    if (!r.ok) { setError(r.message || 'Unable to record the loan.'); return }

    onDone()
  }

  return (
    <Modal title="Lend a book" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        <Field label="Book" required><select className={inputClass} required value={bookId} onChange={(e) => setBookId(e.target.value)}><option value="" disabled>Select...</option>{books.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
        <Field label="Student" required><select className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="" disabled>Select...</option>{students.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
        <Field label="Due date" required><input className={inputClass} type="date" required value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary}>Lend</button></div>
      </form>
    </Modal>
  )
}
