import { useEffect, useMemo, useState } from 'react'
import {
  FileBarChart,
  Users,
  GraduationCap,
  CalendarCheck,
  Wallet,
  ClipboardList,
  Download,
  Search,
  FileText,
  Filter,
} from 'lucide-react'

type ReportCategory =
  | 'Students'
  | 'Teachers'
  | 'Academics'
  | 'Attendance'
  | 'Finance'
  | 'Assessments'

type ReportRecord = {
  id: number
  category: ReportCategory
  title: string
  description: string
  date: string
  grade: string
  records: number
  status: 'Available' | 'Draft'
}

type ReportsApiResponse = {
  success: boolean
  message?: string
  reports?: Array<{
    category: string
    title: string
    description: string
    date: string
    grade: string
    records: number
    status: 'Available' | 'Draft'
  }>
}

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000'
).replace(/\/+$/, '')

const categories: {
  name: ReportCategory
  icon: typeof Users
  description: string
}[] = [
  { name: 'Students', icon: Users, description: 'Enrollment and student records' },
  { name: 'Teachers', icon: GraduationCap, description: 'Teacher information and assignments' },
  { name: 'Academics', icon: FileText, description: 'Grades, subjects, and academic years' },
  { name: 'Attendance', icon: CalendarCheck, description: 'Daily and monthly attendance' },
  { name: 'Finance', icon: Wallet, description: 'Fees, payments, and balances' },
  { name: 'Assessments', icon: ClipboardList, description: 'Marks and academic performance' },
]

export default function Reports() {
  const [reports, setReports] = useState<ReportRecord[]>([])
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [gradeFilter, setGradeFilter] = useState('All Grades')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadReports() {
      setLoading(true)
      setError('')

      try {
        const params = new URLSearchParams()

        if (gradeFilter !== 'All Grades') {
          params.set('grade', gradeFilter)
        }

        if (startDate) params.set('startDate', startDate)
        if (endDate) params.set('endDate', endDate)

        const query = params.toString()
        const response = await fetch(
          `${API_BASE_URL}/api/reports${query ? `?${query}` : ''}`,
          {
            method: 'GET',
            credentials: 'include',
            signal: controller.signal,
          }
        )

        const data = (await response.json()) as ReportsApiResponse

        if (!response.ok || !data.success) {
          throw new Error(
            data.message ||
              (response.status === 401
                ? 'Your session has expired. Please log in again.'
                : 'Unable to load reports from the server.')
          )
        }

        const validCategories: ReportCategory[] = [
          'Students',
          'Teachers',
          'Academics',
          'Attendance',
          'Finance',
          'Assessments',
        ]

        const liveReports: ReportRecord[] = (data.reports || [])
          .filter(report =>
            validCategories.includes(report.category as ReportCategory)
          )
          .map((report, index) => ({
            id: index + 1,
            category: report.category as ReportCategory,
            title: report.title,
            description: report.description,
            date: report.date,
            grade: report.grade || 'All Grades',
            records: Number(report.records) || 0,
            status: report.status === 'Available' ? 'Available' : 'Draft',
          }))

        setReports(liveReports)
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return

        setError(
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while loading reports.'
        )
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadReports()

    return () => controller.abort()
  }, [gradeFilter, startDate, endDate])

  const filteredReports = useMemo(() => {
    return reports.filter(report => {
      const matchesCategory =
        selectedCategory === 'All' || report.category === selectedCategory

      const matchesSearch =
        report.title.toLowerCase().includes(search.toLowerCase()) ||
        report.description.toLowerCase().includes(search.toLowerCase())

      return matchesCategory && matchesSearch
    })
  }, [reports, selectedCategory, search])

  function exportCSV() {
    const headers = [
      'Report Title',
      'Category',
      'Description',
      'Date',
      'Grade',
      'Records',
      'Status',
    ]

    const rows = filteredReports.map(report => [
      report.title,
      report.category,
      report.description,
      report.date,
      report.grade,
      report.records,
      report.status,
    ])

    const csv = [headers, ...rows]
      .map(row =>
        row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')
      )
      .join('\r\n')

    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'yema-reports.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const availableCount = reports.filter(
    report => report.status === 'Available'
  ).length

  const draftCount = reports.length - availableCount

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Reports & Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            View and organize live reports from the school database.
          </p>
        </div>

        <button
          onClick={exportCSV}
          disabled={loading || !!error || filteredReports.length === 0}
          className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download size={18} />
          Export CSV
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="font-semibold text-red-800">Unable to load reports</p>
          <p className="mt-1 text-sm text-red-700">{error}</p>
          <button
            onClick={() => {
              setGradeFilter(current => current)
              window.location.reload()
            }}
            className="mt-3 rounded-lg bg-red-100 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-200"
          >
            Reload page
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Report Categories</p>
            <FileBarChart className="text-indigo-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {categories.length}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Available Reports</p>
            <FileText className="text-green-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? '...' : availableCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Draft Reports</p>
            <ClipboardList className="text-amber-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? '...' : draftCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">Filtered Reports</p>
            <Filter className="text-purple-600" size={22} />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? '...' : filteredReports.length}
          </p>
        </div>
      </div>

      <div>
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          Report Categories
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {categories.map(category => {
            const Icon = category.icon
            const isSelected = selectedCategory === category.name

            return (
              <button
                key={category.name}
                onClick={() =>
                  setSelectedCategory(isSelected ? 'All' : category.name)
                }
                className={`rounded-2xl border bg-white p-5 text-left transition hover:border-indigo-300 hover:shadow-sm ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-100'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-indigo-50 p-3 text-indigo-600">
                    <Icon size={22} />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900">
                      {category.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {category.description}
                    </p>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Report Register
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Search and filter live report summaries from the database.
          </p>
        </div>

        <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={18}
            />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search reports..."
              className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
          >
            <option value="All">All Categories</option>
            {categories.map(category => (
              <option key={category.name} value={category.name}>
                {category.name}
              </option>
            ))}
          </select>

          <select
            value={gradeFilter}
            onChange={e => setGradeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
          >
            <option>All Grades</option>
            <option>KG1</option>
            <option>KG2</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1}>Grade {i + 1}</option>
            ))}
          </select>

          <button
            onClick={() => {
              setSelectedCategory('All')
              setSearch('')
              setGradeFilter('All Grades')
              setStartDate('')
              setEndDate('')
            }}
            className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Clear Filters
          </button>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={e => setEndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="px-4 py-4">Report</th>
                <th className="px-4 py-4">Category</th>
                <th className="px-4 py-4">Date</th>
                <th className="px-4 py-4">Records</th>
                <th className="px-4 py-4">Status</th>
              </tr>
            </thead>

            <tbody>
              {loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                    Loading reports from the database...
                  </td>
                </tr>
              )}

              {!loading && !error && filteredReports.map(report => (
                <tr
                  key={report.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                >
                  <td className="px-4 py-4">
                    <p className="font-semibold text-slate-800">
                      {report.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {report.description}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {report.category}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {report.date}
                  </td>
                  <td className="px-4 py-4 text-slate-600">
                    {report.records.toLocaleString()}
                  </td>
                  <td className="px-4 py-4">
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      report.status === 'Available'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}>
                      {report.status}
                    </span>
                  </td>
                </tr>
              ))}

              {!loading && !error && filteredReports.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center">
                    <FileBarChart
                      className="mx-auto mb-3 text-slate-300"
                      size={36}
                    />
                    <p className="font-medium text-slate-700">
                      No reports found
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Try changing your filters or check whether the database contains records.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-5">
        <h3 className="font-semibold text-indigo-900">Important note</h3>
        <p className="mt-1 text-sm text-indigo-800">
          These report summaries are retrieved from the Yema application
          database. The CSV export contains the visible report summary register.
          Detailed student, attendance, finance, and assessment exports will
          require dedicated report data endpoints.
        </p>
      </div>
    </div>
  )
}
