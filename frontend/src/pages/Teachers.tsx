
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'

type Teacher = {
  id: string
  name: string
  gender: string
  phone: string
  email: string
  qualification: string
  specialization: string
  subjects: string
  grades: string
  employmentDate: string
  status: 'Active' | 'On Leave' | 'Resigned'
}

type TeacherPayload = {
  teacherId: string
  fullName: string
  gender: string
  phone: string
  email: string
  qualification: string
  specialization: string
  subjects: string
  grades: string
  employmentDate: string
  status: Teacher['status']
}

const API_BASE_URL = 'http://localhost:5000'

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

const emptyForm: Teacher = {
  id: '',
  name: '',
  gender: '',
  phone: '',
  email: '',
  qualification: '',
  specialization: '',
  subjects: '',
  grades: '',
  employmentDate: '',
  status: 'Active',
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

// Common API request helper.
// credentials: include is required for the authenticated HTTP-only cookie.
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

export default function Teachers() {
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [form, setForm] = useState<Teacher>(emptyForm)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Load teacher records from PostgreSQL.
  const loadTeachers = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    try {
      const result = await apiRequest<{ teachers: Teacher[] }>(
        '/api/teachers',
      )

      setTeachers(result.teachers || [])
    } catch (err) {
      setLoadError(
        getErrorMessage(err, 'Unable to load teachers from the server.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTeachers()
  }, [loadTeachers])

  // Search and filter teachers.
  const filteredTeachers = useMemo(() => {
    return teachers.filter(teacher => {
      const term = search.trim().toLowerCase()

      const matchesSearch =
        teacher.name.toLowerCase().includes(term) ||
        teacher.id.toLowerCase().includes(term) ||
        teacher.subjects.toLowerCase().includes(term) ||
        teacher.specialization.toLowerCase().includes(term) ||
        teacher.phone.toLowerCase().includes(term)

      const matchesStatus =
        statusFilter === 'All' || teacher.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [teachers, search, statusFilter])

  const activeCount = teachers.filter(t => t.status === 'Active').length
  const leaveCount = teachers.filter(t => t.status === 'On Leave').length
  const resignedCount = teachers.filter(t => t.status === 'Resigned').length

  function updateField(field: keyof Teacher, value: string) {
    setForm(old => ({ ...old, [field]: value }))
  }

  function closeForm() {
    setForm(emptyForm)
    setEditingId(null)
    setShowForm(false)
    setError('')
  }

  // Register a new teacher or update an existing teacher.
  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    const payload: TeacherPayload = {
      teacherId: form.id.trim(),
      fullName: form.name.trim(),
      gender: form.gender,
      phone: form.phone.trim(),
      email: form.email.trim(),
      qualification: form.qualification.trim(),
      specialization: form.specialization.trim(),
      subjects: form.subjects.trim(),
      grades: form.grades.trim(),
      employmentDate: form.employmentDate,
      status: form.status,
    }

    setSubmitting(true)

    try {
      if (editingId) {
        const result = await apiRequest<{ teacher: Teacher }>(
          `/api/teachers/${encodeURIComponent(editingId)}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        )

        setTeachers(old =>
          old.map(teacher =>
            teacher.id === editingId ? result.teacher : teacher,
          ),
        )
      } else {
        const result = await apiRequest<{ teacher: Teacher }>(
          '/api/teachers',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        )

        setTeachers(old => [result.teacher, ...old])
      }

      closeForm()
    } catch (err) {
      setError(
        getErrorMessage(err, 'Unable to save teacher information.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  function editTeacher(teacher: Teacher) {
    setForm({ ...teacher })
    setEditingId(teacher.id)
    setShowForm(true)
    setError('')
  }

  // Delete a teacher from PostgreSQL after confirmation.
  async function deleteTeacher(id: string) {
    if (!window.confirm('Are you sure you want to delete this teacher?')) {
      return
    }

    setDeletingId(id)
    setLoadError('')

    try {
      await apiRequest<{ success: boolean }>(
        `/api/teachers/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      )

      setTeachers(old => old.filter(teacher => teacher.id !== id))
    } catch (err) {
      setLoadError(
        getErrorMessage(err, 'Unable to delete teacher.'),
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Teacher Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Register and manage teaching staff information.
          </p>
        </div>

        <button
          onClick={() => {
            setForm(emptyForm)
            setEditingId(null)
            setError('')
            setShowForm(!showForm)
          }}
          className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          + Register Teacher
        </button>
      </div>

      {loadError && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            onClick={() => void loadTeachers()}
            disabled={loading}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Retry'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Total Teachers', value: teachers.length, color: 'text-indigo-600' },
          { title: 'Active Teachers', value: activeCount, color: 'text-green-600' },
          { title: 'On Leave', value: leaveCount, color: 'text-amber-600' },
          { title: 'Resigned', value: resignedCount, color: 'text-red-600' },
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
              {editingId ? 'Edit Teacher' : 'New Teacher Registration'}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              className="text-sm font-medium text-slate-500 hover:text-red-600"
            >
              Close
            </button>
          </div>

          {error && (
            <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-indigo-700">
                1. Personal Information
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <label className="text-sm font-medium">
                  Teacher ID *
                  <input
                    required
                    value={form.id}
                    disabled={!!editingId || submitting}
                    onChange={e => updateField('id', e.target.value)}
                    className={`${inputClass} mt-2 disabled:bg-slate-100`}
                    placeholder="e.g. TCH-001"
                  />
                </label>

                <label className="text-sm font-medium">
                  Full Name *
                  <input
                    required
                    value={form.name}
                    disabled={submitting}
                    onChange={e => updateField('name', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="Teacher full name"
                  />
                </label>

                <label className="text-sm font-medium">
                  Gender *
                  <select
                    required
                    value={form.gender}
                    disabled={submitting}
                    onChange={e => updateField('gender', e.target.value)}
                    className={`${inputClass} mt-2`}
                  >
                    <option value="">Select gender</option>
                    <option>Male</option>
                    <option>Female</option>
                  </select>
                </label>

                <label className="text-sm font-medium">
                  Phone Number *
                  <input
                    required
                    type="tel"
                    value={form.phone}
                    disabled={submitting}
                    onChange={e => updateField('phone', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="Phone number"
                  />
                </label>

                <label className="text-sm font-medium">
                  Email Address
                  <input
                    type="email"
                    value={form.email}
                    disabled={submitting}
                    onChange={e => updateField('email', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="teacher@example.com"
                  />
                </label>

                <label className="text-sm font-medium">
                  Employment Date *
                  <input
                    required
                    type="date"
                    value={form.employmentDate}
                    disabled={submitting}
                    onChange={e => updateField('employmentDate', e.target.value)}
                    className={`${inputClass} mt-2`}
                  />
                </label>
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-indigo-700">
                2. Professional Information
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">
                  Qualification *
                  <input
                    required
                    value={form.qualification}
                    disabled={submitting}
                    onChange={e => updateField('qualification', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="e.g. BA, BSc, MA"
                  />
                </label>

                <label className="text-sm font-medium">
                  Specialization *
                  <input
                    required
                    value={form.specialization}
                    disabled={submitting}
                    onChange={e => updateField('specialization', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="e.g. Mathematics"
                  />
                </label>

                <label className="text-sm font-medium">
                  Assigned Subjects *
                  <input
                    required
                    value={form.subjects}
                    disabled={submitting}
                    onChange={e => updateField('subjects', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="e.g. Mathematics, Physics"
                  />
                </label>

                <label className="text-sm font-medium">
                  Assigned Grades *
                  <input
                    required
                    value={form.grades}
                    disabled={submitting}
                    onChange={e => updateField('grades', e.target.value)}
                    className={`${inputClass} mt-2`}
                    placeholder="e.g. Grade 9, Grade 10"
                  />
                </label>

                <label className="text-sm font-medium">
                  Employment Status
                  <select
                    value={form.status}
                    disabled={submitting}
                    onChange={e => updateField('status', e.target.value)}
                    className={`${inputClass} mt-2`}
                  >
                    <option>Active</option>
                    <option>On Leave</option>
                    <option>Resigned</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                disabled={submitting}
                onClick={closeForm}
                className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? 'Saving...'
                  : editingId
                    ? 'Update Teacher'
                    : 'Save Teacher'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-slate-900">Teacher Directory</h2>
          <p className="mt-1 text-sm text-slate-500">
            Search and manage registered teaching staff.
          </p>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, ID or subject..."
            className={inputClass}
          />

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className={inputClass}
          >
            <option value="All">All Employment Statuses</option>
            <option>Active</option>
            <option>On Leave</option>
            <option>Resigned</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <th className="px-4 py-3">Teacher ID</th>
                <th className="px-4 py-3">Full Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Qualification</th>
                <th className="px-4 py-3">Specialization</th>
                <th className="px-4 py-3">Subjects</th>
                <th className="px-4 py-3">Grades</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                    Loading teachers...
                  </td>
                </tr>
              )}

              {!loading && filteredTeachers.map(teacher => (
                <tr key={teacher.id} className="hover:bg-slate-50">
                  <td className="px-4 py-4 font-medium text-indigo-600">
                    {teacher.id}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-800">
                    {teacher.name}
                  </td>
                  <td className="px-4 py-4">{teacher.phone}</td>
                  <td className="px-4 py-4">{teacher.qualification}</td>
                  <td className="px-4 py-4">{teacher.specialization}</td>
                  <td className="px-4 py-4">{teacher.subjects}</td>
                  <td className="px-4 py-4">{teacher.grades}</td>
                  <td className="px-4 py-4">
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      teacher.status === 'Active'
                        ? 'bg-green-100 text-green-700'
                        : teacher.status === 'On Leave'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-red-100 text-red-700'
                    }`}>
                      {teacher.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex gap-3">
                      <button
                        onClick={() => editTeacher(teacher)}
                        disabled={!!deletingId || submitting}
                        className="font-medium text-indigo-600 hover:underline disabled:opacity-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => void deleteTeacher(teacher.id)}
                        disabled={!!deletingId || submitting}
                        className="font-medium text-red-600 hover:underline disabled:opacity-50"
                      >
                        {deletingId === teacher.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && filteredTeachers.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <p className="font-semibold text-slate-700">
                      No teachers found
                    </p>
                    <p className="mt-2 text-sm text-slate-500">
                      Register a teacher to populate the directory.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Showing {filteredTeachers.length} of {teachers.length} teachers
        </p>
      </div>

      <p className="text-xs text-slate-400">
        Teacher records are retrieved from the Yema PostgreSQL database.
      </p>
    </div>
  )
}
