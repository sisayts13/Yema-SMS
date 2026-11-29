import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Printer, Plus } from 'lucide-react'
import { api, todayString, currentYear } from '../api'
import { useCurrentUser } from '../auth'
import { loadSchool } from '../documents'
import { esc, letterhead, printDocument } from '../print'
import { Badge, Card, Field, Modal, Notice, PageHeader, Table, Tabs, btnDanger, btnGhost, btnPrimary, btnSmall, inputClass } from '../components/ui'

interface Assessment {
  id: string; title: string; type: string; academicYear: string; term: string; grade: string
  subjectId: string; subject: string; date: string; maxMarks: number; passMark: number
}
interface Subject { id: string; name: string }
interface Student { id: string; name: string; grade: string; section: string }
interface Result { id: string; assessmentId: string; studentId: string; studentName: string; marks: number }
interface Report {
  school: string
  student: { id: string; name: string; gender: string; grade: string; section: string }
  academicYear: string; term: string
  subjects: Array<{ subject: string; marks: number; maxMarks: number; assessments: number; percentage: number; grade: string }>
  average: number | null; overallGrade: string | null; position: number | null; classSize: number
  attendance: { present: number; late: number; absent: number; excused: number; recorded: number }
}

const GRADES = ['KG1', 'KG2', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)]
const TYPES = ['Quiz', 'Test', 'Assignment', 'Midterm', 'Final Exam', 'Project', 'Practical']
const TERMS = ['Term 1', 'Term 2', 'Term 3', 'Semester 1', 'Semester 2']

export default function Assessments() {
  const user = useCurrentUser()
  const canWrite = user?.role === 'school_admin' || user?.role === 'teacher'
  const [tab, setTab] = useState<'setup' | 'marks' | 'reports'>('setup')
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<Assessment | 'new' | null>(null)
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    Promise.all([
      api<{ assessments?: Assessment[] }>('/api/assessments'),
      api<{ subjects?: Subject[] }>('/api/subjects'),
    ]).then(([a, s]) => {
      if (!active) return
      if (a.ok) setAssessments(a.data.assessments ?? []); else setError(a.message)
      if (s.ok) setSubjects(s.data.subjects ?? [])
    })

    return () => { active = false }
  }, [refresh])

  async function remove(item: Assessment) {
    if (!window.confirm(`Delete "${item.title}"?`)) return

    const r = await api(`/api/assessments/${item.id}`, { method: 'DELETE' })

    if (!r.ok) { setError(r.message); return }

    setError('')
    setNotice('Assessment deleted.')
    reload()
  }

  return (
    <>
      <PageHeader title="Assessments & Report Cards" subtitle="Set up tests and exams, enter marks, and print each student's report card." />
      {!canWrite && <Notice tone="info">You can view results and print report cards. Teachers and the administrator enter marks.</Notice>}
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}

      <Tabs tabs={[{ id: 'setup', label: 'Assessments' }, { id: 'marks', label: 'Enter marks' }, { id: 'reports', label: 'Report cards' }] as const} value={tab} onChange={setTab} />

      {tab === 'setup' && (
        <Card title="Assessments" actions={canWrite ? <button type="button" className={btnPrimary} onClick={() => setEditing('new')}><Plus size={16} /> New assessment</button> : undefined}>
          <Table headers={['Date', 'Title', 'Type', 'Grade', 'Subject', 'Term', { label: 'Max', right: true }, { label: 'Pass', right: true }, '']} empty={assessments.length === 0 ? 'No assessments yet.' : undefined}>
            {assessments.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-3">{a.date}</td>
                <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{a.title}</td>
                <td className="px-3 py-3">{a.type}</td>
                <td className="px-3 py-3">{a.grade}</td>
                <td className="px-3 py-3">{a.subject}</td>
                <td className="px-3 py-3">{a.term}<span className="block text-xs text-slate-500">{a.academicYear}</span></td>
                <td className="px-3 py-3 text-right">{a.maxMarks}</td>
                <td className="px-3 py-3 text-right">{a.passMark}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  {canWrite && <><button type="button" className={btnSmall} onClick={() => setEditing(a)}>Edit</button><button type="button" className={`${btnDanger} ml-1 !px-2 !py-1 text-xs`} onClick={() => remove(a)}>Delete</button></>}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {tab === 'marks' && <Marks assessments={assessments} canWrite={canWrite} />}
      {tab === 'reports' && <ReportCards />}

      {editing && (
        <AssessmentForm
          item={editing === 'new' ? null : editing}
          subjects={subjects}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); setNotice('Assessment saved.'); reload() }}
        />
      )}
    </>
  )
}

function AssessmentForm({ item, subjects, onClose, onDone }: { item: Assessment | null; subjects: Subject[]; onClose: () => void; onDone: () => void }) {
  const year = currentYear()
  const [form, setForm] = useState({
    title: item?.title ?? '', type: item?.type ?? 'Test', academicYear: item?.academicYear ?? `${year}/${year + 1}`,
    term: item?.term ?? 'Term 1', grade: item?.grade ?? 'Grade 1', subjectId: item?.subjectId ?? '',
    date: item?.date ?? todayString(), maxMarks: String(item?.maxMarks ?? 100), passMark: String(item?.passMark ?? 50),
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k: string, v: string) => setForm({ ...form, [k]: v })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)

    const r = await api(item ? `/api/assessments/${item.id}` : '/api/assessments', {
      method: item ? 'PUT' : 'POST',
      body: { ...form, maxMarks: Number(form.maxMarks), passMark: Number(form.passMark) },
    })

    setSaving(false)

    if (!r.ok) { setError(r.message || 'Unable to save.'); return }

    onDone()
  }

  return (
    <Modal title={item ? 'Edit assessment' : 'New assessment'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Title" required><input className={inputClass} required value={form.title} onChange={(e) => set('title', e.target.value)} /></Field></div>
          <Field label="Type" required><select className={inputClass} value={form.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Subject" required><select className={inputClass} required value={form.subjectId} onChange={(e) => set('subjectId', e.target.value)}><option value="" disabled>Select...</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Grade" required><select className={inputClass} value={form.grade} onChange={(e) => set('grade', e.target.value)}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></Field>
          <Field label="Term" required><select className={inputClass} value={form.term} onChange={(e) => set('term', e.target.value)}>{TERMS.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Academic year" required><input className={inputClass} required value={form.academicYear} onChange={(e) => set('academicYear', e.target.value)} /></Field>
          <Field label="Date" required><input className={inputClass} type="date" required value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Maximum marks" required><input className={inputClass} type="number" min={1} step="0.01" required value={form.maxMarks} onChange={(e) => set('maxMarks', e.target.value)} /></Field>
          <Field label="Pass mark" required><input className={inputClass} type="number" min={0} step="0.01" required value={form.passMark} onChange={(e) => set('passMark', e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></div>
      </form>
    </Modal>
  )
}

function Marks({ assessments, canWrite }: { assessments: Assessment[]; canWrite: boolean }) {
  const [assessmentId, setAssessmentId] = useState('')
  const [students, setStudents] = useState<Student[]>([])
  const [results, setResults] = useState<Result[]>([])
  const [marks, setMarks] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const chosen = assessments.find((a) => a.id === assessmentId)

  useEffect(() => {
    if (!chosen) return

    let active = true

    Promise.all([
      api<{ students?: Student[] }>(`/api/assessments/students?grade=${encodeURIComponent(chosen.grade)}`),
      api<{ results?: Result[] }>(`/api/assessments/results?assessmentId=${chosen.id}`),
    ]).then(([s, r]) => {
      if (!active) return
      setStudents(s.ok ? s.data.students ?? [] : [])
      const list = r.ok ? r.data.results ?? [] : []
      setResults(list)
      setMarks(Object.fromEntries(list.map((x) => [x.studentId, String(x.marks)])))
    })

    return () => { active = false }
  }, [chosen])

  async function saveAll() {
    if (!chosen) return
    setSaving(true)
    setError('')
    setNotice('')

    let saved = 0
    const problems: string[] = []

    for (const student of students) {
      const raw = marks[student.id]

      if (raw === undefined || raw === '') continue

      const value = Number(raw)

      if (value > chosen.maxMarks) { problems.push(`${student.name}: more than ${chosen.maxMarks}`); continue }

      const existing = results.find((x) => x.studentId === student.id)

      if (existing && existing.marks === value) continue

      const r = await api(existing ? `/api/assessments/results/${existing.id}` : '/api/assessments/results', {
        method: existing ? 'PUT' : 'POST',
        body: { assessmentId: chosen.id, studentId: student.id, marks: value },
      })

      if (r.ok) saved += 1; else problems.push(`${student.name}: ${r.message}`)
    }

    const refreshed = await api<{ results?: Result[] }>(`/api/assessments/results?assessmentId=${chosen.id}`)
    if (refreshed.ok) setResults(refreshed.data.results ?? [])

    setSaving(false)
    if (problems.length) setError(problems.join(' · '))
    setNotice(`${saved} marks saved.`)
  }

  return (
    <Card title="Enter marks" subtitle="Choose an assessment, type each student's marks, then save.">
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      <select className={`${inputClass} mb-4 max-w-md`} aria-label="Assessment" value={assessmentId} onChange={(e) => setAssessmentId(e.target.value)}>
        <option value="">Choose an assessment...</option>
        {assessments.map((a) => <option key={a.id} value={a.id}>{a.grade} · {a.subject} · {a.title} ({a.term})</option>)}
      </select>

      {chosen && (
        <>
          <Table headers={['Student', 'Section', { label: `Marks (out of ${chosen.maxMarks})`, right: true }, 'Result']} empty={students.length === 0 ? `No students in ${chosen.grade}.` : undefined}>
            {students.map((s) => {
              const value = marks[s.id] ?? ''
              const passed = value !== '' ? Number(value) >= chosen.passMark : null

              return (
                <tr key={s.id}>
                  <td className="px-3 py-2 font-semibold text-[#0b1f3d]">{s.name}<span className="block text-xs font-normal text-slate-500">{s.id}</span></td>
                  <td className="px-3 py-2">{s.section}</td>
                  <td className="px-3 py-2 text-right"><input className={`${inputClass} ml-auto w-28 text-right`} type="number" min={0} max={chosen.maxMarks} step="0.01" disabled={!canWrite} aria-label={`Marks for ${s.name}`} value={value} onChange={(e) => setMarks({ ...marks, [s.id]: e.target.value })} /></td>
                  <td className="px-3 py-2">{passed === null ? '—' : <Badge>{passed ? 'Approved' : 'Rejected'}</Badge>}</td>
                </tr>
              )
            })}
          </Table>
          {canWrite && <div className="mt-4 flex justify-end"><button type="button" className={btnPrimary} disabled={saving} onClick={saveAll}>{saving ? 'Saving...' : 'Save marks'}</button></div>}
        </>
      )}
    </Card>
  )
}

function ReportCards() {
  const year = currentYear()
  const [students, setStudents] = useState<Student[]>([])
  const [studentId, setStudentId] = useState('')
  const [academicYear, setAcademicYear] = useState(`${year}/${year + 1}`)
  const [term, setTerm] = useState('Term 1')
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ students?: Student[] }>('/api/assessments/students').then((r) => { if (active && r.ok) setStudents(r.data.students ?? []) })

    return () => { active = false }
  }, [])

  async function build(event: FormEvent) {
    event.preventDefault()
    setError('')
    setReport(null)

    const r = await api<Report>(`/api/academics/report-card?studentId=${encodeURIComponent(studentId)}&academicYear=${encodeURIComponent(academicYear)}&term=${encodeURIComponent(term)}`)

    if (!r.ok) { setError(r.message || 'Unable to build the report card.'); return }

    setReport(r.data)
  }

  async function print() {
    if (!report) return
    await loadSchool()

    printDocument(`Report card ${report.student.name}`, `${letterhead(report.school, 'Student report card')}
      <div class="row"><span class="muted">Student</span><strong>${esc(report.student.name)} (${esc(report.student.id)})</strong></div>
      <div class="row"><span class="muted">Grade / section</span><strong>${esc(report.student.grade)} ${esc(report.student.section)}</strong></div>
      <div class="row"><span class="muted">Academic year / term</span><strong>${esc(report.academicYear)} · ${esc(report.term)}</strong></div>
      <table><tr><th>Subject</th><th class="n">Marks</th><th class="n">Out of</th><th class="n">%</th><th>Grade</th></tr>
      ${report.subjects.map((s) => `<tr><td>${esc(s.subject)}</td><td class="n">${s.marks}</td><td class="n">${s.maxMarks}</td><td class="n">${s.percentage}</td><td>${esc(s.grade)}</td></tr>`).join('')}</table>
      <div class="row total"><span>Average</span><span>${report.average ?? '-'}% · ${esc(report.overallGrade ?? '-')}</span></div>
      <div class="row"><span class="muted">Position in grade</span><strong>${report.position ?? '-'} of ${report.classSize}</strong></div>
      <div class="row"><span class="muted">Attendance</span><strong>${report.attendance.present} present, ${report.attendance.late} late, ${report.attendance.absent} absent, ${report.attendance.excused} excused</strong></div>
      <div class="sign"><div>Class teacher</div><div>Principal</div><div>Parent / guardian</div></div>`)
  }

  return (
    <Card title="Report card" subtitle="Totals each subject for the term, ranks the student within the grade and shows attendance.">
      {error && <Notice>{error}</Notice>}
      <form onSubmit={build} className="mb-5 grid gap-4 sm:grid-cols-4">
        <div className="sm:col-span-2"><Field label="Student" required><select className={inputClass} required value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="" disabled>Select...</option>{students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id}) - {s.grade}</option>)}</select></Field></div>
        <Field label="Academic year" required><input className={inputClass} required value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} /></Field>
        <Field label="Term" required><select className={inputClass} value={term} onChange={(e) => setTerm(e.target.value)}>{TERMS.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <div><button type="submit" className={btnPrimary}>Build report card</button></div>
      </form>

      {report && (
        <div className="rounded-2xl border border-slate-200 p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div><h3 className="text-lg font-extrabold text-[#0b1f3d]">{report.student.name}</h3><p className="text-sm text-slate-500">{report.student.grade} {report.student.section} · {report.academicYear} · {report.term}</p></div>
            <button type="button" className={btnGhost} onClick={print}><Printer size={16} /> Print</button>
          </div>
          <Table headers={['Subject', { label: 'Marks', right: true }, { label: 'Out of', right: true }, { label: '%', right: true }, 'Grade']} empty={report.subjects.length === 0 ? 'No marks recorded for this term.' : undefined}>
            {report.subjects.map((s) => (
              <tr key={s.subject}><td className="px-3 py-2 font-semibold text-[#0b1f3d]">{s.subject}</td><td className="px-3 py-2 text-right">{s.marks}</td><td className="px-3 py-2 text-right">{s.maxMarks}</td><td className="px-3 py-2 text-right">{s.percentage}</td><td className="px-3 py-2 font-bold">{s.grade}</td></tr>
            ))}
          </Table>
          <p className="mt-4 text-sm text-slate-700">Average <strong>{report.average ?? '—'}%</strong> ({report.overallGrade ?? '—'}) · Position <strong>{report.position ?? '—'}</strong> of {report.classSize} · Attendance: {report.attendance.present} present, {report.attendance.late} late, {report.attendance.absent} absent.</p>
        </div>
      )}
    </Card>
  )
}
