import { API_BASE_URL } from '../config'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import StudentFormModal from './students/StudentFormModal'
import { emptyStudent, fromServer, printRegistrationForm } from './students/studentForm'
import type { StudentDetail } from './students/studentForm'


type PaymentStatus = 'Paid' | 'Partially Paid' | 'Unpaid'

type Student = {
  id: string
  name: string
  gender: 'Male' | 'Female'
  grade: string
  section: string
  guardian: string
  phone: string
  admissionDate: string
  status: 'Active' | 'Transferred' | 'Withdrawn'
  paymentStatus: PaymentStatus
}

type ApiResponse = {
  success?: boolean
  message?: string
  students?: Student[]
  student?: Student
}

async function apiRequest(
  path: string,
  options: RequestInit = {},
): Promise<ApiResponse> {
  const response = await fetch(`${API_BASE_URL}/api${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })

  let data: ApiResponse = {}

  try {
    data = await response.json()
  } catch {
    data = {}
  }

  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${response.status})`)
  }

  return data
}

function normalizeStudent(student: Student): Student {
  const allowedPaymentStatuses: PaymentStatus[] = [
    'Paid',
    'Partially Paid',
    'Unpaid',
  ]

  return {
    ...student,
    paymentStatus: allowedPaymentStatuses.includes(student.paymentStatus)
      ? student.paymentStatus
      : 'Unpaid',
  }
}

function formatDate(date: string): string {
  if (!date) return '-'

  const parsedDate = new Date(`${date.slice(0, 10)}T00:00:00`)

  if (Number.isNaN(parsedDate.getTime())) return date

  return parsedDate.toLocaleDateString()
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function paymentBadgeClass(status: PaymentStatus): string {
  switch (status) {
    case 'Paid':
      return 'bg-green-100 text-green-800'
    case 'Partially Paid':
      return 'bg-amber-100 text-amber-800'
    default:
      return 'bg-red-100 text-red-800'
  }
}

function enrollmentBadgeClass(status: Student['status']): string {
  switch (status) {
    case 'Active':
      return 'bg-green-100 text-green-800'
    case 'Transferred':
      return 'bg-blue-100 text-blue-800'
    default:
      return 'bg-gray-100 text-gray-700'
  }
}

export default function Students() {
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [search, setSearch] = useState('')
  const [gradeFilter, setGradeFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [reportFilter, setReportFilter] = useState<
    'All' | PaymentStatus
  >('All')

  const [formState, setFormState] = useState<{ initial: StudentDetail; editing: boolean } | null>(null)

  // Load students from the backend.
  const loadStudents = async () => {
    setLoading(true)
    setPageError('')

    try {
      const data = await apiRequest('/students')

      const loadedStudents = (data.students || []).map((student) =>
        normalizeStudent(student),
      )

      setStudents(loadedStudents)
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : 'Unable to load students.',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadStudents()
  }, [])

  // Student statistics.
  const totalStudents = students.length

  const activeCount = students.filter(
    (student) => student.status === 'Active',
  ).length

  const transferredCount = students.filter(
    (student) => student.status === 'Transferred',
  ).length

  const withdrawnCount = students.filter(
    (student) => student.status === 'Withdrawn',
  ).length

  const paidCount = students.filter(
    (student) => student.paymentStatus === 'Paid',
  ).length

  const partiallyPaidCount = students.filter(
    (student) => student.paymentStatus === 'Partially Paid',
  ).length

  const unpaidCount = students.filter(
    (student) => student.paymentStatus === 'Unpaid',
  ).length

  // Grade options are generated from registered students.
  const gradeOptions = useMemo(() => {
    return Array.from(
      new Set(students.map((student) => student.grade).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }, [students])

  // Main student directory filters.
  const filteredStudents = useMemo(() => {
    const searchTerm = search.trim().toLowerCase()

    return students.filter((student) => {
      const matchesSearch =
        !searchTerm ||
        student.id.toLowerCase().includes(searchTerm) ||
        student.name.toLowerCase().includes(searchTerm) ||
        student.guardian.toLowerCase().includes(searchTerm) ||
        student.phone.toLowerCase().includes(searchTerm)

      const matchesGrade =
        gradeFilter === 'All' || student.grade === gradeFilter

      const matchesStatus =
        statusFilter === 'All' || student.status === statusFilter

      return matchesSearch && matchesGrade && matchesStatus
    })
  }, [students, search, gradeFilter, statusFilter])

  // Payment report filter.
  const reportStudents = useMemo(() => {
    if (reportFilter === 'All') return students

    return students.filter(
      (student) => student.paymentStatus === reportFilter,
    )
  }, [students, reportFilter])

  // Open an empty registration form.
  const openCreateModal = () => setFormState({ initial: emptyStudent(), editing: false })

  // Load every registration field, then open the form for editing.
  const editStudent = async (student: Student) => {
    setPageError('')

    const result = await api<{ student: Record<string, unknown> }>(
      `/api/students/${encodeURIComponent(student.id)}`,
    )

    if (!result.ok) {
      setPageError(result.message || 'Unable to load the student.')
      return
    }

    setFormState({ initial: fromServer(result.data.student), editing: true })
  }

  const printForm = async (student: Student) => {
    const problem = await printRegistrationForm(student.id)

    if (problem) setPageError(problem)
  }

  // Delete a student.
  const deleteStudent = async (student: Student) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete ${student.name} (${student.id})?`,
    )

    if (!confirmed) return

    setPageError('')

    try {
      await apiRequest(
        `/students/${encodeURIComponent(student.id)}`,
        { method: 'DELETE' },
      )

      await loadStudents()
    } catch (error) {
      setPageError(
        error instanceof Error
          ? error.message
          : 'Unable to delete student.',
      )
    }
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Student Management
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Register, manage and monitor student information.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadStudents()}
            disabled={loading}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            + Register Student | ተማሪ ይመዝግቡ
          </button>
        </div>
      </div>

      {/* Error message */}
      {pageError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <span>{pageError}</span>
          <button
            type="button"
            onClick={() => setPageError('')}
            className="font-semibold"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      {/* Student statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-gray-500">
            Total Students
          </p>
          <p className="mt-2 text-3xl font-bold text-gray-900">
            {totalStudents}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Registered students
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-gray-500">
            Active Students
          </p>
          <p className="mt-2 text-3xl font-bold text-green-600">
            {activeCount}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Currently enrolled
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-gray-500">
            Transferred
          </p>
          <p className="mt-2 text-3xl font-bold text-blue-600">
            {transferredCount}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Transferred students
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-gray-500">
            Withdrawn
          </p>
          <p className="mt-2 text-3xl font-bold text-gray-600">
            {withdrawnCount}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Withdrawn students
          </p>
        </div>
      </div>

      {/* Student directory */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Student Directory
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Search and manage registered students.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search student..."
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />

              <select
                value={gradeFilter}
                onChange={(event) => setGradeFilter(event.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="All">All Grades</option>
                {gradeOptions.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              >
                <option value="All">All Enrollment Statuses</option>
                <option value="Active">Active</option>
                <option value="Transferred">Transferred</option>
                <option value="Withdrawn">Withdrawn</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Student
                </th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Grade / Section
                </th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Guardian
                </th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Admission Date
                </th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Enrollment
                </th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Payment
                </th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100 bg-white">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-10 text-center text-sm text-gray-500"
                  >
                    Loading students...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-10 text-center text-sm text-gray-500"
                  >
                    No students found.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                          {getInitials(student.name)}
                        </div>

                        <div>
                          <p className="font-semibold text-gray-900">
                            {student.name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {student.id} · {student.gender}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-700">
                      {student.grade}
                      <span className="text-gray-400"> / </span>
                      {student.section}
                    </td>

                    <td className="px-5 py-4">
                      <p className="text-sm font-medium text-gray-800">
                        {student.guardian}
                      </p>
                      <p className="text-xs text-gray-500">
                        {student.phone}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                      {formatDate(student.admissionDate)}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${enrollmentBadgeClass(student.status)}`}
                      >
                        {student.status}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${paymentBadgeClass(student.paymentStatus)}`}
                      >
                        {student.paymentStatus}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void printForm(student)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Print form
                        </button>

                        <button
                          type="button"
                          onClick={() => void editStudent(student)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          onClick={() => void deleteStudent(student)}
                          className="rounded-md px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-gray-200 px-5 py-3 text-sm text-gray-500">
          Showing {filteredStudents.length} of {totalStudents} students
        </div>
      </section>

      {/* Payment status report */}
      <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Student Fee Payment Status
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Payment status is calculated automatically from invoices and
            payments recorded in Finance Management.
          </p>
        </div>

        {/* Payment summary cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => setReportFilter('All')}
            className={`rounded-lg border p-4 text-left transition ${
              reportFilter === 'All'
                ? 'border-indigo-400 bg-indigo-50'
                : 'border-gray-200 bg-white hover:bg-gray-50'
            }`}
          >
            <p className="text-sm font-medium text-gray-500">
              All Students
            </p>
            <p className="mt-2 text-2xl font-bold text-gray-900">
              {totalStudents}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setReportFilter('Paid')}
            className={`rounded-lg border p-4 text-left transition ${
              reportFilter === 'Paid'
                ? 'border-green-400 bg-green-50'
                : 'border-gray-200 bg-white hover:bg-gray-50'
            }`}
          >
            <p className="text-sm font-medium text-gray-500">
              Paid
            </p>
            <p className="mt-2 text-2xl font-bold text-green-700">
              {paidCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setReportFilter('Partially Paid')}
            className={`rounded-lg border p-4 text-left transition ${
              reportFilter === 'Partially Paid'
                ? 'border-amber-400 bg-amber-50'
                : 'border-gray-200 bg-white hover:bg-gray-50'
            }`}
          >
            <p className="text-sm font-medium text-gray-500">
              Partially Paid
            </p>
            <p className="mt-2 text-2xl font-bold text-amber-700">
              {partiallyPaidCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setReportFilter('Unpaid')}
            className={`rounded-lg border p-4 text-left transition ${
              reportFilter === 'Unpaid'
                ? 'border-red-400 bg-red-50'
                : 'border-gray-200 bg-white hover:bg-gray-50'
            }`}
          >
            <p className="text-sm font-medium text-gray-500">
              Unpaid
            </p>
            <p className="mt-2 text-2xl font-bold text-red-700">
              {unpaidCount}
            </p>
          </button>
        </div>

        {/* Payment report table */}
        <div className="overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Student ID
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Student Name
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Grade
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Payment Status
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {reportStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-sm text-gray-500"
                  >
                    No students found for this payment status.
                  </td>
                </tr>
              ) : (
                reportStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-gray-50">
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-600">
                      {student.id}
                    </td>

                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {student.name}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-600">
                      {student.grade}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${paymentBadgeClass(student.paymentStatus)}`}
                      >
                        {student.paymentStatus}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {formState && (
        <StudentFormModal
          key={formState.initial.studentId || 'new'}
          initial={formState.initial}
          isEditing={formState.editing}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            void loadStudents()
          }}
        />
      )}
    </div>
  )
}