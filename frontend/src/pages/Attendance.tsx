
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'

type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused'

type AttendanceRecord = {
  id: string
  date: string
  studentId: string
  studentName: string
  grade: string
  section: string
  status: AttendanceStatus
  remarks: string
}

type StudentOption = {
  id: string
  name: string
  grade: string
  section: string
}

type AttendanceForm = {
  date: string
  studentId: string
  status: AttendanceStatus
  remarks: string
}

const API_BASE_URL = 'http://localhost:5000'

function getToday() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

const emptyForm: AttendanceForm = {
  date: getToday(),
  studentId: '',
  status: 'Present',
  remarks: '',
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: string } = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers: options.body
      ? { 'Content-Type': 'application/json' }
      : {},
    body: options.body,
  })

  const data = await response.json().catch(() => ({})) as {
    success?: boolean
    message?: string
  }

  if (!response.ok || data.success === false) {
    throw new Error(
      data.message || `Request failed with status ${response.status}.`,
    )
  }

  return data as T
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export default function Attendance() {
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [students, setStudents] = useState<StudentOption[]>([])

  const [form, setForm] = useState<AttendanceForm>(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [dateFilter, setDateFilter] = useState(getToday())
  const [gradeFilter, setGradeFilter] = useState('All')
  const [sectionFilter, setSectionFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  // Load attendance records and registered students from PostgreSQL.
  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    try {
      const [attendanceResult, studentResult] = await Promise.all([
        apiRequest<{ records: AttendanceRecord[] }>('/api/attendance'),
        apiRequest<{ students: StudentOption[] }>('/api/attendance/students'),
      ])

      setRecords(attendanceResult.records || [])
      setStudents(studentResult.students || [])
    } catch (err) {
      setLoadError(
        getErrorMessage(err, 'Unable to load attendance information.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Available grades and sections are derived from actual student records
  // and attendance history.
  const gradeOptions = useMemo(() => {
    const values = [
      ...students.map(student => student.grade),
      ...records.map(record => record.grade),
    ]

    return [...new Set(values)].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    )
  }, [students, records])

  const sectionOptions = useMemo(() => {
    const values = [
      ...students.map(student => student.section),
      ...records.map(record => record.section),
    ]

    return [...new Set(values)].sort()
  }, [students, records])

  const selectedStudent = students.find(
    student => student.id === form.studentId,
  )

  // Search and apply the selected filters.
  const filteredRecords = useMemo(() => {
    return records.filter(record => {
      const term = search.trim().toLowerCase()

      const matchesSearch =
        record.studentName.toLowerCase().includes(term) ||
        record.studentId.toLowerCase().includes(term)

      const matchesDate =
        !dateFilter || record.date === dateFilter

      const matchesGrade =
        gradeFilter === 'All' || record.grade === gradeFilter

      const matchesSection =
        sectionFilter === 'All' || record.section === sectionFilter

      const matchesStatus =
        statusFilter === 'All' || record.status === statusFilter

      return matchesSearch && matchesDate &&
        matchesGrade && matchesSection && matchesStatus
    })
  }, [records, search, dateFilter, gradeFilter, sectionFilter, statusFilter])

  const presentCount = filteredRecords.filter(
    r => r.status === 'Present',
  ).length

  const absentCount = filteredRecords.filter(
    r => r.status === 'Absent',
  ).length

  const lateCount = filteredRecords.filter(
    r => r.status === 'Late',
  ).length

  const excusedCount = filteredRecords.filter(
    r => r.status === 'Excused',
  ).length

  const attendanceDenominator = filteredRecords.length - excusedCount

  const attendanceRate = attendanceDenominator > 0
    ? ((presentCount + lateCount) / attendanceDenominator) * 100
    : 0

  function updateField(field: keyof AttendanceForm, value: string) {
    setForm(old => ({ ...old, [field]: value }))
  }

  function openNewForm() {
    setForm({
      ...emptyForm,
      date: dateFilter || getToday(),
    })
    setEditingId(null)
    setError('')
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(null)
    setError('')
    setForm(emptyForm)
  }

  // Record a new attendance entry or update an existing entry.
  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    if (!form.studentId) {
      setError('Please select a registered student.')
      return
    }

    const payload = {
      date: form.date,
      studentId: form.studentId,
      status: form.status,
      remarks: form.remarks.trim(),
    }

    setSubmitting(true)

    try {
      if (editingId) {
        const result = await apiRequest<{ record: AttendanceRecord }>(
          `/api/attendance/${encodeURIComponent(editingId)}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        )

        setRecords(old =>
          old.map(record =>
            record.id === editingId ? result.record : record,
          ),
        )
      } else {
        const result = await apiRequest<{ record: AttendanceRecord }>(
          '/api/attendance',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        )

        setRecords(old => [result.record, ...old])
      }

      setDateFilter(form.date)
      setGradeFilter('All')
      setSectionFilter('All')
      setStatusFilter('All')
      setSearch('')

      closeForm()
    } catch (err) {
      setError(
        getErrorMessage(err, 'Unable to save attendance information.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  function editRecord(record: AttendanceRecord) {
    setForm({
      date: record.date,
      studentId: record.studentId,
      status: record.status,
      remarks: record.remarks,
    })

    setEditingId(record.id)
    setShowForm(true)
    setError('')
  }

  // Delete an attendance entry from PostgreSQL.
  async function deleteRecord(id: string) {
    if (!window.confirm('Are you sure you want to delete this attendance record?')) {
      return
    }

    setDeletingId(id)
    setLoadError('')

    try {
      await apiRequest<{ success: boolean }>(
        `/api/attendance/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      )

      setRecords(old => old.filter(record => record.id !== id))
    } catch (err) {
      setLoadError(
        getErrorMessage(err, 'Unable to delete attendance record.'),
      )
    } finally {
      setDeletingId(null)
    }
  }

  function statusClass(status: AttendanceStatus) {
    switch (status) {
      case 'Present':
        return 'bg-green-100 text-green-700'
      case 'Absent':
        return 'bg-red-100 text-red-700'
      case 'Late':
        return 'bg-amber-100 text-amber-700'
      case 'Excused':
        return 'bg-blue-100 text-blue-700'
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Attendance Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Record and monitor daily student attendance.
          </p>
        </div>

        <button
          onClick={openNewForm}
          disabled={students.length === 0}
          className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Record Attendance
        </button>
      </div>

      {loadError && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            onClick={() => void loadData()}
            disabled={loading}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Retry'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { title: 'Total Records', value: filteredRecords.length, color: 'text-indigo-600' },
          { title: 'Present', value: presentCount, color: 'text-green-600' },
          { title: 'Absent', value: absentCount, color: 'text-red-600' },
          { title: 'Late', value: lateCount, color: 'text-amber-600' },
          { title: 'Attendance Rate', value: `${attendanceRate.toFixed(1)}%`, color: 'text-blue-600' },
        ].map(item => (
          <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{item.title}</p>
            <h2 className={`mt-3 text-3xl font-bold ${item.color}`}>
              {item.value}
            </h2>
          </div>
        ))}
      </div>

      {showForm && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              {editingId ? 'Edit Attendance Record' : 'New Attendance Record'}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              disabled={submitting}
              className="text-sm font-medium text-slate-500 hover:text-red-600 disabled:opacity-50"
            >
              Close
            </button>
          </div>

          {error && (
            <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-indigo-700">
                1. Class and Date Information
              </h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="text-sm font-medium">
                  Attendance Date *
                  <input
                    required
                    type="date"
                    value={form.date}
                    disabled={submitting}
                    onChange={e => updateField('date', e.target.value)}
                    className={`${inputClass} mt-2`}
                  />
                </label>
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-indigo-700">
                2. Student Information
              </h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">
                  Select Registered Student *
                  <select
                    required
                    value={form.studentId}
                    disabled={submitting || students.length === 0}
                    onChange={e => updateField('studentId', e.target.value)}
                    className={`${inputClass} mt-2`}
                  >
                    <option value="">Select a student</option>
                    {students.map(student => (
                      <option key={student.id} value={student.id}>
                        {student.id} - {student.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium">
                  Student Full Name
                  <input
                    readOnly
                    value={selectedStudent?.name || ''}
                    className={`${inputClass} mt-2 bg-slate-50`}
                    placeholder="Automatically populated"
                  />
                </label>

                <label className="text-sm font-medium">
                  Grade
                  <input
                    readOnly
                    value={selectedStudent?.grade || ''}
                    className={`${inputClass} mt-2 bg-slate-50`}
                    placeholder="Automatically populated"
                  />
                </label>

                <label className="text-sm font-medium">
                  Section
                  <input
                    readOnly
                    value={selectedStudent?.section || ''}
                    className={`${inputClass} mt-2 bg-slate-50`}
                    placeholder="Automatically populated"
                  />
                </label>
              </div>

              {students.length === 0 && !loading && (
                <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
                  No registered students are available. Register students in
                  Student Management before recording attendance.
                </p>
              )}
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-indigo-700">
                3. Attendance Details
              </h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">
                  Attendance Status *
                  <select
                    required
                    value={form.status}
                    disabled={submitting}
                    onChange={e =>
                      updateField('status', e.target.value as AttendanceStatus)
                    }
                    className={`${inputClass} mt-2`}
                  >
                    <option>Present</option>
                    <option>Absent</option>
                    <option>Late</option>
                    <option>Excused</option>
                  </select>
                </label>

                <label className="text-sm font-medium">
                  Remarks
                  <input
                    value={form.remarks}
                    disabled={submitting}
                    onChange={e => updateField('remarks', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="Optional remarks"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={closeForm}
                disabled={submitting}
                className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={submitting || students.length === 0}
                className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Record'
                    : 'Save Attendance'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">
            Attendance Register
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Search and review recorded student attendance.
          </p>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search student name or ID..."
            className={inputClass}
          />

          <input
            type="date"
            value={dateFilter}
            onChange={e => setDateFilter(e.target.value)}
            className={inputClass}
            title="Filter by attendance date"
          />

          <select
            value={gradeFilter}
            onChange={e => setGradeFilter(e.target.value)}
            className={inputClass}
          >
            <option value="All">All Grades</option>
            {gradeOptions.map(grade => (
              <option key={grade}>{grade}</option>
            ))}
          </select>

          <select
            value={sectionFilter}
            onChange={e => setSectionFilter(e.target.value)}
            className={inputClass}
          >
            <option value="All">All Sections</option>
            {sectionOptions.map(section => (
              <option key={section}>{section}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className={inputClass}
          >
            <option value="All">All Statuses</option>
            <option>Present</option>
            <option>Absent</option>
            <option>Late</option>
            <option>Excused</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Student ID</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Grade</th>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Remarks</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    Loading attendance records...
                  </td>
                </tr>
              )}

              {!loading && filteredRecords.map(record => (
                <tr key={record.id} className="hover:bg-slate-50">
                  <td className="px-4 py-4">{record.date}</td>
                  <td className="px-4 py-4 font-medium text-indigo-600">
                    {record.studentId}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-800">
                    {record.studentName}
                  </td>
                  <td className="px-4 py-4">{record.grade}</td>
                  <td className="px-4 py-4">{record.section}</td>
                  <td className="px-4 py-4">
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(record.status)}`}>
                      {record.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">{record.remarks || '—'}</td>
                  <td className="px-4 py-4">
                    <div className="flex gap-3">
                      <button
                        onClick={() => editRecord(record)}
                        disabled={!!deletingId || submitting}
                        className="font-medium text-indigo-600 hover:underline disabled:opacity-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => void deleteRecord(record.id)}
                        disabled={!!deletingId || submitting}
                        className="font-medium text-red-600 hover:underline disabled:opacity-50"
                      >
                        {deletingId === record.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && filteredRecords.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <p className="font-semibold text-slate-700">
                      No attendance records found
                    </p>
                    <p className="mt-2 text-sm text-slate-500">
                      Select another date or record attendance for a student.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
          <span>Showing {filteredRecords.length} attendance records</span>
          <span>
            Excused records are excluded from the attendance-rate denominator.
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-400">
        Attendance records are stored in the Yema PostgreSQL database and
        linked to registered student records.
      </p>
    </div>
  )
}
