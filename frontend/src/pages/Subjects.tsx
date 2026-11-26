
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  BookOpen,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  BookMarked,
  Users,
  CheckCircle,
  XCircle,
} from 'lucide-react'

type Subject = {
  id: string
  name: string
  code: string
  category: string
  grades: string[]
  teacher: string
  description: string
  status: 'Active' | 'Inactive'
}

type SubjectPayload = {
  name: string
  code: string
  category: string
  grades: string[]
  teacher: string
  description: string
  status: 'Active' | 'Inactive'
}

const API_BASE_URL = 'http://localhost:5000'

const gradeOptions = [
  'KG1', 'KG2',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4',
  'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8',
  'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12',
]

const emptyForm = {
  name: '',
  code: '',
  category: 'Core',
  grades: [] as string[],
  teacher: '',
  description: '',
  status: 'Active' as 'Active' | 'Inactive',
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

export default function Subjects() {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)

  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Retrieve subjects from PostgreSQL.
  const loadSubjects = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    try {
      const result = await apiRequest<{ subjects: Subject[] }>(
        '/api/subjects',
      )

      setSubjects(result.subjects || [])
    } catch (err) {
      setLoadError(
        getErrorMessage(err, 'Unable to retrieve subjects from the server.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSubjects()
  }, [loadSubjects])

  const activeCount = subjects.filter(s => s.status === 'Active').length
  const inactiveCount = subjects.filter(s => s.status === 'Inactive').length

  const filteredSubjects = useMemo(() => {
    return subjects.filter(subject => {
      const term = search.trim().toLowerCase()

      const matchesSearch =
        subject.name.toLowerCase().includes(term) ||
        subject.code.toLowerCase().includes(term) ||
        subject.teacher.toLowerCase().includes(term) ||
        subject.category.toLowerCase().includes(term)

      const matchesStatus =
        statusFilter === 'All' || subject.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [subjects, search, statusFilter])

  function openAddForm() {
    setEditingId(null)
    setForm(emptyForm)
    setError('')
    setShowForm(true)
  }

  function openEditForm(subject: Subject) {
    setEditingId(subject.id)
    setForm({
      name: subject.name,
      code: subject.code,
      category: subject.category,
      grades: [...subject.grades],
      teacher: subject.teacher,
      description: subject.description,
      status: subject.status,
    })
    setError('')
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(null)
    setForm(emptyForm)
    setError('')
  }

  function toggleGrade(grade: string) {
    setForm(current => ({
      ...current,
      grades: current.grades.includes(grade)
        ? current.grades.filter(item => item !== grade)
        : [...current.grades, grade],
    }))
  }

  // Register a new subject or update an existing one.
  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    if (form.grades.length === 0) {
      setError('Please select at least one applicable grade.')
      return
    }

    const payload: SubjectPayload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      category: form.category,
      grades: form.grades,
      teacher: form.teacher.trim(),
      description: form.description.trim(),
      status: form.status,
    }

    setSubmitting(true)

    try {
      if (editingId !== null) {
        const result = await apiRequest<{ subject: Subject }>(
          `/api/subjects/${encodeURIComponent(editingId)}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        )

        setSubjects(current =>
          current.map(subject =>
            subject.id === editingId ? result.subject : subject,
          ),
        )
      } else {
        const result = await apiRequest<{ subject: Subject }>(
          '/api/subjects',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        )

        setSubjects(current => [result.subject, ...current])
      }

      closeForm()
    } catch (err) {
      setError(
        getErrorMessage(err, 'Unable to save subject information.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  // Delete a subject from PostgreSQL after confirmation.
  async function deleteSubject(id: string) {
    const confirmed = window.confirm(
      'Are you sure you want to delete this subject?',
    )

    if (!confirmed) return

    setDeletingId(id)
    setLoadError('')

    try {
      await apiRequest<{ success: boolean }>(
        `/api/subjects/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      )

      setSubjects(current =>
        current.filter(subject => subject.id !== id),
      )
    } catch (err) {
      setLoadError(
        getErrorMessage(err, 'Unable to delete subject.'),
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
            Subject Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Register, organize, and manage school subjects.
          </p>
        </div>

        <button
          onClick={openAddForm}
          className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus size={18} />
          Add Subject
        </button>
      </div>

      {loadError && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            onClick={() => void loadSubjects()}
            disabled={loading}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Retry'}
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Total Subjects</p>
            <BookOpen className="text-indigo-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {subjects.length}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Active Subjects</p>
            <CheckCircle className="text-green-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {activeCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Inactive Subjects</p>
            <XCircle className="text-red-500" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {inactiveCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Grade Levels</p>
            <Users className="text-purple-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {new Set(subjects.flatMap(s => s.grades)).size}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={18}
            />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by subject, code, or teacher..."
              className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="px-4 py-4">Subject</th>
                <th className="px-4 py-4">Code</th>
                <th className="px-4 py-4">Category</th>
                <th className="px-4 py-4">Applicable Grades</th>
                <th className="px-4 py-4">Assigned Teacher</th>
                <th className="px-4 py-4">Status</th>
                <th className="px-4 py-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                    Loading subjects...
                  </td>
                </tr>
              )}

              {!loading && filteredSubjects.map(subject => (
                <tr
                  key={subject.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                >
                  <td className="px-4 py-4">
                    <div className="font-semibold text-slate-800">
                      {subject.name}
                    </div>
                    {subject.description && (
                      <div className="mt-1 max-w-xs truncate text-xs text-slate-500">
                        {subject.description}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-4 font-medium text-slate-600">
                    {subject.code}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {subject.category}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    <div className="max-w-xs">
                      {subject.grades.join(', ')}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {subject.teacher || 'Not assigned'}
                  </td>
                  <td className="px-4 py-4">
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      subject.status === 'Active'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      {subject.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => openEditForm(subject)}
                        disabled={!!deletingId || submitting}
                        title="Edit subject"
                        className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        onClick={() => void deleteSubject(subject.id)}
                        disabled={!!deletingId || submitting}
                        title="Delete subject"
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        {deletingId === subject.id
                          ? '...'
                          : <Trash2 size={17} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && filteredSubjects.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <BookMarked className="mx-auto mb-3 text-slate-300" size={36} />
                    <p className="font-medium text-slate-700">
                      No subjects found
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Add a subject or change your search filters.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <div className="my-8 w-full max-w-2xl rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 p-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingId !== null ? 'Edit Subject' : 'Register New Subject'}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter the subject information below.
                </p>
              </div>
              <button
                onClick={closeForm}
                disabled={submitting}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Subject Name *
                  </label>
                  <input
                    required
                    disabled={submitting}
                    value={form.name}
                    onChange={e => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Mathematics"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Subject Code *
                  </label>
                  <input
                    required
                    disabled={submitting}
                    value={form.code}
                    onChange={e => setForm({ ...form, code: e.target.value })}
                    placeholder="e.g. MAT101"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm uppercase outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Category *
                  </label>
                  <select
                    disabled={submitting}
                    value={form.category}
                    onChange={e => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                  >
                    <option value="Core">Core</option>
                    <option value="Elective">Elective</option>
                    <option value="Practical">Practical</option>
                    <option value="Religious">Religious</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Assigned Teacher
                  </label>
                  <input
                    disabled={submitting}
                    value={form.teacher}
                    onChange={e => setForm({ ...form, teacher: e.target.value })}
                    placeholder="Teacher name (optional)"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Status
                  </label>
                  <select
                    disabled={submitting}
                    value={form.status}
                    onChange={e => setForm({
                      ...form,
                      status: e.target.value as 'Active' | 'Inactive',
                    })}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Applicable Grades *
                </label>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                  {gradeOptions.map(grade => (
                    <label key={grade} className="flex items-center gap-2 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        disabled={submitting}
                        checked={form.grades.includes(grade)}
                        onChange={() => toggleGrade(grade)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      {grade}
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Select all grades where this subject is taught.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  rows={3}
                  disabled={submitting}
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  placeholder="Brief description of the subject..."
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              {error && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={closeForm}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? 'Saving...'
                    : editingId !== null
                      ? 'Update Subject'
                      : 'Save Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
