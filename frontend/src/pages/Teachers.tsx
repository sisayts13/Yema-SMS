
import { API_BASE_URL } from '../config'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { useCurrentUser } from '../auth'
import TeacherFormModal from './teachers/TeacherFormModal'
import { emptyTeacher, fromServer, printTeacherForm } from './teachers/teacherForm'
import type { TeacherDetail } from './teachers/teacherForm'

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

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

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
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [formState, setFormState] = useState<{ initial: TeacherDetail; editing: boolean } | null>(null)
  const user = useCurrentUser()
  const isAdmin = user?.role === 'school_admin'

  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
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

  // Load every registration field, then open the form for editing.
  async function editTeacher(teacher: Teacher) {
    setLoadError('')

    const result = await api<{ teacher: Record<string, unknown> }>(
      `/api/teachers/${encodeURIComponent(teacher.id)}`,
    )

    if (!result.ok) {
      setLoadError(result.message || 'Unable to load the teacher.')
      return
    }

    setFormState({ initial: fromServer(result.data.teacher), editing: true })
  }

  async function printForm(teacher: Teacher) {
    const problem = await printTeacherForm(teacher.id, isAdmin)

    if (problem) setLoadError(problem)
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
          onClick={() => setFormState({ initial: emptyTeacher(), editing: false })}
          className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          + Register Teacher | መምህር ይመዝግቡ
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

      {formState && (
        <TeacherFormModal
          key={formState.initial.teacherId || 'new'}
          initial={formState.initial}
          isEditing={formState.editing}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            void loadTeachers()
          }}
        />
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
                        onClick={() => void printForm(teacher)}
                        className="font-medium text-slate-700 hover:underline"
                      >
                        Print form
                      </button>
                      <button
                        onClick={() => void editTeacher(teacher)}
                        disabled={!!deletingId}
                        className="font-medium text-indigo-600 hover:underline disabled:opacity-50"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => void deleteTeacher(teacher.id)}
                        disabled={!!deletingId}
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
