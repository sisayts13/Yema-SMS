import { useEffect, useState, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { api, todayString } from '../api'
import ResourceTable, { type FieldDef, type Row } from '../components/ResourceTable'
import { Badge, Card, Field, Modal, Notice, PageHeader, Stat, Table, btnGhost, btnPrimary, btnSmall, inputClass } from '../components/ui'

const GRADES = ['KG1', 'KG2', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)]

const fields: FieldDef[] = [
  { key: 'applicantName', label: 'Applicant', required: true },
  { key: 'gender', label: 'Gender', type: 'select', required: true, options: ['Male', 'Female'] },
  { key: 'birthDate', label: 'Date of birth', type: 'date', inTable: false },
  { key: 'gradeApplied', label: 'Grade applied', type: 'select', required: true, options: GRADES },
  { key: 'guardianName', label: 'Guardian', required: true },
  { key: 'guardianPhone', label: 'Guardian phone', required: true },
  { key: 'email', label: 'Email', inTable: false },
  { key: 'entranceScore', label: 'Entrance score', type: 'number', right: true },
  { key: 'interviewDate', label: 'Interview', type: 'date' },
  { key: 'notes', label: 'Notes', inTable: false },
  { key: 'status', label: 'Stage', type: 'select', required: true, options: ['Applied', 'Interview', 'Accepted', 'Rejected'], inTable: false, initial: 'Applied' },
]

interface Pipeline {
  stages: Array<{ status: string; count: number }>
  seats: Array<{ grade: string; capacity: number; students: number; accepted: number; left: number }>
}

export default function Admissions() {
  const [pipeline, setPipeline] = useState<Pipeline>({ stages: [], seats: [] })
  const [enrolling, setEnrolling] = useState<Row | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true

    api<Pipeline>('/api/admissions/pipeline').then((r) => { if (active && r.ok) setPipeline({ stages: r.data.stages ?? [], seats: r.data.seats ?? [] }) })

    return () => { active = false }
  }, [refresh])

  const count = (status: string) => pipeline.stages.find((s) => s.status === status)?.count ?? 0

  return (
    <>
      <PageHeader title="Admissions" subtitle="Applicants from first enquiry to enrolled student, and the seats left in each grade." />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {['Applied', 'Interview', 'Accepted', 'Enrolled', 'Rejected'].map((stage) => <Stat key={stage} label={stage} value={count(stage)} />)}
      </div>

      {notice && <Notice tone="success">{notice}</Notice>}

      <ResourceTable
        endpoint="/api/admissions/applications"
        title="Applications"
        singular="Application"
        fields={fields}
        canWrite
        reloadKey={refresh}
        onChanged={() => setRefresh((n) => n + 1)}
        extraColumns={[{ label: 'Stage', render: (row) => <Badge>{String(row.status)}</Badge> }]}
        canEditRow={(row) => row.status !== 'Enrolled'}
        canDeleteRow={(row) => row.status !== 'Enrolled'}
        rowActions={(row) => row.status === 'Accepted' ? (
          <button type="button" className={btnSmall} onClick={() => setEnrolling(row)}><UserPlus size={14} className="inline" /> Enroll</button>
        ) : row.status === 'Enrolled' ? <span className="mr-2 text-xs text-slate-500">{String(row.studentId)}</span> : null}
      />

      <Card title="Seats by grade" subtitle="Class capacity minus active students and accepted applicants (from Classes & Timetable)." className="mt-6">
        <Table headers={['Grade', { label: 'Capacity', right: true }, { label: 'Students', right: true }, { label: 'Accepted', right: true }, { label: 'Seats left', right: true }]} empty={pipeline.seats.length === 0 ? 'Add classes to see the seats available.' : undefined}>
          {pipeline.seats.map((s) => (
            <tr key={s.grade}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{s.grade}</td>
              <td className="px-3 py-3 text-right">{s.capacity}</td>
              <td className="px-3 py-3 text-right">{s.students}</td>
              <td className="px-3 py-3 text-right">{s.accepted}</td>
              <td className={`px-3 py-3 text-right font-bold ${s.left === 0 ? 'text-[#c70036]' : 'text-emerald-700'}`}>{s.left}</td>
            </tr>
          ))}
        </Table>
      </Card>

      {enrolling && <Enroll applicant={enrolling} onClose={() => setEnrolling(null)} onDone={(m) => { setEnrolling(null); setNotice(m); setRefresh((n) => n + 1) }} />}
    </>
  )
}

function Enroll({ applicant, onClose, onDone }: { applicant: Row; onClose: () => void; onDone: (message: string) => void }) {
  const [studentId, setStudentId] = useState('')
  const [section, setSection] = useState('A')
  const [admissionDate, setAdmissionDate] = useState(todayString())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)

    const r = await api(`/api/admissions/applications/${applicant.id}/enroll`, { method: 'POST', body: { studentId, section, admissionDate } })

    setSaving(false)

    if (!r.ok) { setError(r.message || 'Unable to enroll.'); return }

    onDone(`${String(applicant.applicantName)} is now student ${studentId} in ${String(applicant.gradeApplied)}.`)
  }

  return (
    <Modal title={`Enroll ${String(applicant.applicantName)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        <p className="text-sm text-slate-600">Creates the student record in {String(applicant.gradeApplied)} with the guardian details from the application.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="New student ID" required><input className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)} /></Field>
          <Field label="Section" required><input className={inputClass} required value={section} onChange={(e) => setSection(e.target.value)} /></Field>
          <Field label="Admission date" required><input className={inputClass} type="date" required value={admissionDate} onChange={(e) => setAdmissionDate(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Enroll student'}</button></div>
      </form>
    </Modal>
  )
}
