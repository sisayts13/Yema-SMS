import { useEffect, useMemo, useState } from 'react'
import { api, todayString, currentYear } from '../api'
import { useCurrentUser } from '../auth'
import ResourceTable, { type FieldDef, type Row } from '../components/ResourceTable'
import { useOptions } from '../useOptions'
import { Card, Notice, PageHeader, Table, Tabs, btnDanger, inputClass } from '../components/ui'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const GRADES = ['KG1', 'KG2', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)]

export default function Academics() {
  const user = useCurrentUser()
  const canWrite = user?.role === 'school_admin' || user?.role === 'registrar'
  const [tab, setTab] = useState<'classes' | 'timetable' | 'promotion'>('classes')
  const [classes, setClasses] = useState<Row[]>([])

  const teachers = useOptions('/api/teachers', (r) => ({ value: String(r.id), label: `${r.name} (${r.id})` }))
  const subjects = useOptions('/api/subjects', (r) => ({ value: String(r.id), label: String(r.name) }))
  const classOptions = useMemo(
    () => classes.map((c) => ({ value: c.id, label: `${c.grade} ${c.section} (${c.academicYear})` })),
    [classes],
  )

  const year = currentYear()

  const classFields: FieldDef[] = [
    { key: 'academicYear', label: 'Academic year', required: true, initial: `${year}/${year + 1}` },
    { key: 'grade', label: 'Grade', type: 'select', required: true, options: GRADES },
    { key: 'section', label: 'Section', required: true, initial: 'A' },
    { key: 'homeroomTeacherId', label: 'Homeroom teacher', type: 'select', options: teachers, inTable: false },
    { key: 'homeroomTeacher', label: 'Homeroom teacher', inForm: false },
    { key: 'room', label: 'Room' },
    { key: 'capacity', label: 'Capacity', type: 'number', step: '1', required: true, initial: 40, right: true },
    { key: 'students', label: 'Students', inForm: false, right: true },
  ]

  const slotFields: FieldDef[] = [
    { key: 'classId', label: 'Class', type: 'select', required: true, options: classOptions, inTable: false },
    { key: 'className', label: 'Class', inForm: false },
    { key: 'dayOfWeek', label: 'Day', type: 'select', numeric: true, required: true, options: DAYS.map((d, i) => ({ value: String(i + 1), label: d })), render: (r) => DAYS[Number(r.dayOfWeek) - 1] },
    { key: 'period', label: 'Period', type: 'number', step: '1', required: true, right: true },
    { key: 'startTime', label: 'Start', type: 'time', required: true },
    { key: 'endTime', label: 'End', type: 'time', required: true },
    { key: 'subjectId', label: 'Subject', type: 'select', required: true, options: subjects, inTable: false },
    { key: 'subject', label: 'Subject', inForm: false },
    { key: 'teacherId', label: 'Teacher', type: 'select', options: teachers, inTable: false },
    { key: 'teacher', label: 'Teacher', inForm: false },
  ]

  return (
    <>
      <PageHeader title="Classes & Timetable" subtitle="Sections, homeroom teachers, weekly timetables and the year-end promotion." />
      {!canWrite && <Notice tone="info">You can view classes and timetables. The administrator and registrar edit them.</Notice>}

      <Tabs tabs={[{ id: 'classes', label: 'Classes' }, { id: 'timetable', label: 'Timetable' }, { id: 'promotion', label: 'Year-end promotion' }] as const} value={tab} onChange={setTab} />

      {tab === 'classes' && (
        <ResourceTable endpoint="/api/academics/classes" title="Classes" singular="Class" fields={classFields} canWrite={canWrite} onLoaded={setClasses}
          toForm={(row) => ({ homeroomTeacherId: row.homeroomTeacherId ?? '' })} />
      )}
      {tab === 'timetable' && (
        <>
          <WeekView classes={classOptions} />
          <div className="mt-6">
            <ResourceTable endpoint="/api/academics/timetable" title="Timetable slots" singular="Slot" fields={slotFields} canWrite={canWrite}
              toForm={(row) => ({ dayOfWeek: String(row.dayOfWeek), teacherId: row.teacherId ?? '' })} />
          </div>
        </>
      )}
      {tab === 'promotion' && <Promotion canWrite={user?.role === 'school_admin'} />}
    </>
  )
}

interface Slot { id: string; classId: string; dayOfWeek: number; period: number; startTime: string; endTime: string; subject: string; teacher: string | null }

function WeekView({ classes }: { classes: Array<{ value: string; label: string }> }) {
  const [classId, setClassId] = useState('')
  const [slots, setSlots] = useState<Slot[]>([])

  useEffect(() => {
    let active = true

    api<{ items?: Slot[] }>('/api/academics/timetable').then((r) => { if (active && r.ok) setSlots(r.data.items ?? []) })

    return () => { active = false }
  }, [])

  const chosen = classId || classes[0]?.value || ''
  const mine = slots.filter((s) => s.classId === chosen)
  const periods = [...new Set(mine.map((s) => s.period))].sort((a, b) => a - b)
  const days = [1, 2, 3, 4, 5, 6].filter((d) => d <= 5 || mine.some((s) => s.dayOfWeek === d))

  return (
    <Card title="Week view" actions={
      <select className={`${inputClass} w-56`} aria-label="Class" value={chosen} onChange={(e) => setClassId(e.target.value)}>
        {classes.length === 0 && <option value="">No classes yet</option>}
        {classes.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
    }>
      {periods.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">No timetable slots for this class yet.</p>
      ) : (
        <Table headers={['Period', ...days.map((d) => DAYS[d - 1])]}>
          {periods.map((period) => (
            <tr key={period}>
              <td className="px-3 py-3 font-bold text-[#0b1f3d]">{period}</td>
              {days.map((day) => {
                const slot = mine.find((s) => s.period === period && s.dayOfWeek === day)

                return (
                  <td key={day} className="px-3 py-3 align-top">
                    {slot ? (<><span className="font-semibold text-[#0b1f3d]">{slot.subject}</span><span className="block text-xs text-slate-500">{slot.startTime}-{slot.endTime}{slot.teacher ? ` · ${slot.teacher}` : ''}</span></>) : <span className="text-slate-300">—</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

function Promotion({ canWrite }: { canWrite: boolean }) {
  const [rows, setRows] = useState<Array<{ grade: string; students: number }>>([])
  const [target, setTarget] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true

    api<{ items?: Array<{ grade: string; students: number }> }>('/api/academics/promotion-preview').then((r) => {
      if (active && r.ok) setRows(r.data.items ?? [])
    })

    return () => { active = false }
  }, [refresh])

  async function promote(from: string) {
    const to = target[from]

    if (!to) { setError('Choose the grade to move these students to.'); return }
    if (!window.confirm(`Move every active student of ${from} to ${to}? Do the highest grade first.`)) return

    const result = await api<{ promoted?: number }>('/api/academics/promote', { method: 'POST', body: { fromGrade: from, toGrade: to } })

    if (!result.ok) { setError(result.message); return }

    setError('')
    setMessage(`${result.data.promoted} students moved from ${from} to ${to} on ${todayString()}.`)
    setRefresh((n) => n + 1)
  }

  return (
    <Card title="Year-end promotion" subtitle="Move students to the next grade. Start with the highest grade so classes do not mix.">
      {!canWrite && <Notice tone="info">Only the school administrator can promote students.</Notice>}
      {error && <Notice>{error}</Notice>}
      {message && !error && <Notice tone="success">{message}</Notice>}
      <Table headers={['Grade', { label: 'Active students', right: true }, 'Move to', '']} empty={rows.length === 0 ? 'No active students.' : undefined}>
        {[...rows].reverse().map((row) => (
          <tr key={row.grade}>
            <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{row.grade}</td>
            <td className="px-3 py-3 text-right">{row.students}</td>
            <td className="px-3 py-3">
              <select className={`${inputClass} w-44`} aria-label={`Move ${row.grade} to`} disabled={!canWrite} value={target[row.grade] ?? ''} onChange={(e) => setTarget({ ...target, [row.grade]: e.target.value })}>
                <option value="">Choose grade...</option>
                {GRADES.filter((g) => g !== row.grade).map((g) => <option key={g}>{g}</option>)}
              </select>
            </td>
            <td className="px-3 py-3 text-right"><button type="button" className={btnDanger} disabled={!canWrite} onClick={() => promote(row.grade)}>Promote</button></td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
