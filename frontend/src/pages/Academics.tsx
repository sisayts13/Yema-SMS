import { useMemo, useState, type FormEvent } from 'react'

type AcademicYear = {
  id: string
  name: string
  startDate: string
  endDate: string
  status: 'Active' | 'Upcoming' | 'Completed'
}

type Term = {
  id: string
  academicYear: string
  name: string
  startDate: string
  endDate: string
  status: 'Active' | 'Upcoming' | 'Completed'
}

type Subject = {
  id: string
  name: string
  code: string
  grades: string
  status: 'Active' | 'Inactive'
}

type Grade = {
  id: string
  name: string
  capacity: number
  sections: string
  status: 'Active' | 'Inactive'
}

type Tab = 'Years' | 'Terms' | 'Grades' | 'Subjects'

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'

const grades = [
  'KG 1', 'KG 2',
  ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`),
]

export default function Academics() {
  const [activeTab, setActiveTab] = useState<Tab>('Years')

  const [years, setYears] = useState<AcademicYear[]>([])
  const [terms, setTerms] = useState<Term[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [gradeList, setGradeList] = useState<Grade[]>([])

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const [yearForm, setYearForm] = useState({
    name: '', startDate: '', endDate: '', status: 'Upcoming' as AcademicYear['status'],
  })

  const [termForm, setTermForm] = useState({
    academicYear: '', name: '', startDate: '', endDate: '',
    status: 'Upcoming' as Term['status'],
  })

  const [subjectForm, setSubjectForm] = useState({
    name: '', code: '', grades: '', status: 'Active' as Subject['status'],
  })

  const [gradeForm, setGradeForm] = useState({
    name: '', capacity: '40', sections: 'A, B', status: 'Active' as Grade['status'],
  })

  const tabs: Tab[] = ['Years', 'Terms', 'Grades', 'Subjects']

  const activeYears = years.filter(y => y.status === 'Active').length
  const activeGrades = gradeList.filter(g => g.status === 'Active').length
  const activeSubjects = subjects.filter(s => s.status === 'Active').length

  const currentRecords = useMemo(() => {
    if (activeTab === 'Years') return years
    if (activeTab === 'Terms') return terms
    if (activeTab === 'Grades') return gradeList
    return subjects
  }, [activeTab, years, terms, gradeList, subjects])

  function closeForm() {
    setShowForm(false)
    setEditingId(null)
    setError('')
  }

  function openNewForm() {
    setEditingId(null)
    setError('')
    setYearForm({ name: '', startDate: '', endDate: '', status: 'Upcoming' })
    setTermForm({ academicYear: '', name: '', startDate: '', endDate: '', status: 'Upcoming' })
    setSubjectForm({ name: '', code: '', grades: '', status: 'Active' })
    setGradeForm({ name: '', capacity: '40', sections: 'A, B', status: 'Active' })
    setShowForm(true)
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    if (activeTab === 'Years') {
      const duplicate = years.some(
        y => y.name.toLowerCase() === yearForm.name.trim().toLowerCase() &&
          y.id !== editingId
      )
      if (duplicate) {
        setError('This academic year already exists.')
        return
      }

      if (yearForm.endDate <= yearForm.startDate) {
        setError('End date must be after the start date.')
        return
      }

      const record: AcademicYear = {
        ...yearForm,
        id: editingId || crypto.randomUUID(),
        name: yearForm.name.trim(),
      }
      setYears(old => editingId
        ? old.map(y => y.id === editingId ? record : y)
        : [...old, record])
    }

    if (activeTab === 'Terms') {
      if (termForm.endDate <= termForm.startDate) {
        setError('End date must be after the start date.')
        return
      }

      const record: Term = {
        ...termForm,
        id: editingId || crypto.randomUUID(),
        name: termForm.name.trim(),
      }
      setTerms(old => editingId
        ? old.map(t => t.id === editingId ? record : t)
        : [...old, record])
    }

    if (activeTab === 'Subjects') {
      const duplicate = subjects.some(
        s => s.code.toLowerCase() === subjectForm.code.trim().toLowerCase() &&
          s.id !== editingId
      )
      if (duplicate) {
        setError('This subject code already exists.')
        return
      }

      const record: Subject = {
        ...subjectForm,
        id: editingId || crypto.randomUUID(),
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim(),
      }
      setSubjects(old => editingId
        ? old.map(s => s.id === editingId ? record : s)
        : [...old, record])
    }

    if (activeTab === 'Grades') {
      const duplicate = gradeList.some(
        g => g.name.toLowerCase() === gradeForm.name.toLowerCase() &&
          g.id !== editingId
      )
      if (duplicate) {
        setError('This grade level already exists.')
        return
      }

      const record: Grade = {
        ...gradeForm,
        id: editingId || crypto.randomUUID(),
        capacity: Number(gradeForm.capacity),
      }
      setGradeList(old => editingId
        ? old.map(g => g.id === editingId ? record : g)
        : [...old, record])
    }

    closeForm()
  }

  function editRecord(record: AcademicYear | Term | Grade | Subject) {
    setEditingId(record.id)
    setError('')

    if (activeTab === 'Years') {
      const y = record as AcademicYear
      setYearForm({ name: y.name, startDate: y.startDate, endDate: y.endDate, status: y.status })
    }

    if (activeTab === 'Terms') {
      const t = record as Term
      setTermForm({ academicYear: t.academicYear, name: t.name, startDate: t.startDate, endDate: t.endDate, status: t.status })
    }

    if (activeTab === 'Subjects') {
      const s = record as Subject
      setSubjectForm({ name: s.name, code: s.code, grades: s.grades, status: s.status })
    }

    if (activeTab === 'Grades') {
      const g = record as Grade
      setGradeForm({ name: g.name, capacity: String(g.capacity), sections: g.sections, status: g.status })
    }

    setShowForm(true)
  }

  function deleteRecord(id: string) {
    if (!window.confirm('Are you sure you want to delete this record?')) return

    if (activeTab === 'Years') {
      if (terms.some(t => t.academicYear === id)) {
        setError('This academic year has terms. Remove its terms first.')
        return
      }
      setYears(old => old.filter(y => y.id !== id))
    }
    if (activeTab === 'Terms') setTerms(old => old.filter(t => t.id !== id))
    if (activeTab === 'Grades') setGradeList(old => old.filter(g => g.id !== id))
    if (activeTab === 'Subjects') setSubjects(old => old.filter(s => s.id !== id))
  }

  function statusClass(status: string) {
    if (status === 'Active') return 'bg-green-100 text-green-700'
    if (status === 'Upcoming') return 'bg-blue-100 text-blue-700'
    if (status === 'Completed') return 'bg-slate-100 text-slate-600'
    return status === 'Inactive'
      ? 'bg-red-100 text-red-700'
      : 'bg-amber-100 text-amber-700'
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Academic Management</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure academic years, terms, grade levels and subjects.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Academic Years', value: years.length },
          { title: 'Active Academic Years', value: activeYears },
          { title: 'Active Grade Levels', value: activeGrades },
          { title: 'Active Subjects', value: activeSubjects },
        ].map(item => (
          <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">{item.title}</p>
            <h2 className="mt-3 text-3xl font-bold text-indigo-600">{item.value}</h2>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {tabs.map(tab => (
          <button key={tab}
            onClick={() => { setActiveTab(tab); closeForm() }}
            className={`px-5 py-3 text-sm font-semibold ${
              activeTab === tab
                ? 'border-b-2 border-indigo-600 text-indigo-600'
                : 'text-slate-500 hover:text-slate-800'
            }`}>
            {tab === 'Years' ? 'Academic Years' : tab}
          </button>
        ))}
      </div>

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {activeTab === 'Years' ? 'Academic Year Directory' :
             activeTab === 'Terms' ? 'Term Directory' :
             activeTab === 'Grades' ? 'Grade Level Directory' : 'Subject Directory'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage your school's {activeTab.toLowerCase()}.
          </p>
        </div>

        <button onClick={openNewForm}
          className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700">
          + Add {activeTab === 'Years' ? 'Academic Year' :
                activeTab === 'Terms' ? 'Term' :
                activeTab === 'Grades' ? 'Grade Level' : 'Subject'}
        </button>
      </div>

      {showForm && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-bold text-slate-900">
              {editingId ? 'Edit' : 'Add'} {
                activeTab === 'Years' ? 'Academic Year' :
                activeTab === 'Terms' ? 'Term' :
                activeTab === 'Grades' ? 'Grade Level' : 'Subject'
              }
            </h3>
            <button onClick={closeForm} className="text-slate-500 hover:text-red-600">?</button>
          </div>

          {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

          <form onSubmit={handleSubmit} className="space-y-5">
            {activeTab === 'Years' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">Academic Year Name *
                  <input required value={yearForm.name}
                    onChange={e => setYearForm(old => ({ ...old, name: e.target.value }))}
                    placeholder="e.g. 2026/2027" className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Start Date *
                  <input required type="date" value={yearForm.startDate}
                    onChange={e => setYearForm(old => ({ ...old, startDate: e.target.value }))}
                    className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">End Date *
                  <input required type="date" value={yearForm.endDate}
                    onChange={e => setYearForm(old => ({ ...old, endDate: e.target.value }))}
                    className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Status
                  <select value={yearForm.status}
                    onChange={e => setYearForm(old => ({ ...old, status: e.target.value as AcademicYear['status'] }))}
                    className={`${inputClass} mt-2`}>
                    <option>Upcoming</option><option>Active</option><option>Completed</option>
                  </select>
                </label>
              </div>
            )}

            {activeTab === 'Terms' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">Academic Year *
                  <select required value={termForm.academicYear}
                    onChange={e => setTermForm(old => ({ ...old, academicYear: e.target.value }))}
                    className={`${inputClass} mt-2`}>
                    <option value="">Select academic year</option>
                    {years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">Term Name *
                  <select required value={termForm.name}
                    onChange={e => setTermForm(old => ({ ...old, name: e.target.value }))}
                    className={`${inputClass} mt-2`}>
                    <option value="">Select term</option>
                    <option>Semester 1</option><option>Semester 2</option>
                    <option>Term 1</option><option>Term 2</option><option>Term 3</option>
                  </select>
                </label>
                <label className="text-sm font-medium">Start Date *
                  <input required type="date" value={termForm.startDate}
                    onChange={e => setTermForm(old => ({ ...old, startDate: e.target.value }))}
                    className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">End Date *
                  <input required type="date" value={termForm.endDate}
                    onChange={e => setTermForm(old => ({ ...old, endDate: e.target.value }))}
                    className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Status
                  <select value={termForm.status}
                    onChange={e => setTermForm(old => ({ ...old, status: e.target.value as Term['status'] }))}
                    className={`${inputClass} mt-2`}>
                    <option>Upcoming</option><option>Active</option><option>Completed</option>
                  </select>
                </label>
              </div>
            )}

            {activeTab === 'Grades' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">Grade Level *
                  <select required value={gradeForm.name}
                    onChange={e => setGradeForm(old => ({ ...old, name: e.target.value }))}
                    className={`${inputClass} mt-2`}>
                    <option value="">Select grade</option>
                    {grades.map(g => <option key={g}>{g}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium">Class Capacity *
                  <input required type="number" min="1" value={gradeForm.capacity}
                    onChange={e => setGradeForm(old => ({ ...old, capacity: e.target.value }))}
                    className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Sections *
                  <input required value={gradeForm.sections}
                    onChange={e => setGradeForm(old => ({ ...old, sections: e.target.value }))}
                    placeholder="e.g. A, B, C" className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Status
                  <select value={gradeForm.status}
                    onChange={e => setGradeForm(old => ({ ...old, status: e.target.value as Grade['status'] }))}
                    className={`${inputClass} mt-2`}>
                    <option>Active</option><option>Inactive</option>
                  </select>
                </label>
              </div>
            )}

            {activeTab === 'Subjects' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <label className="text-sm font-medium">Subject Name *
                  <input required value={subjectForm.name}
                    onChange={e => setSubjectForm(old => ({ ...old, name: e.target.value }))}
                    placeholder="e.g. Mathematics" className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Subject Code *
                  <input required value={subjectForm.code}
                    onChange={e => setSubjectForm(old => ({ ...old, code: e.target.value }))}
                    placeholder="e.g. MAT-01" className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Applicable Grades *
                  <input required value={subjectForm.grades}
                    onChange={e => setSubjectForm(old => ({ ...old, grades: e.target.value }))}
                    placeholder="e.g. Grade 7, Grade 8" className={`${inputClass} mt-2`} />
                </label>
                <label className="text-sm font-medium">Status
                  <select value={subjectForm.status}
                    onChange={e => setSubjectForm(old => ({ ...old, status: e.target.value as Subject['status'] }))}
                    className={`${inputClass} mt-2`}>
                    <option>Active</option><option>Inactive</option>
                  </select>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
              <button type="button" onClick={closeForm}
                className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium">
                Cancel
              </button>
              <button type="submit"
                className="rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                {editingId ? 'Update Record' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {error && !showForm && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        {activeTab === 'Years' && (
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Academic Year</th><th className="px-4 py-3">Start Date</th><th className="px-4 py-3">End Date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {years.map(y => (
                <tr key={y.id}>
                  <td className="px-4 py-4 font-medium">{y.name}</td>
                  <td className="px-4 py-4">{y.startDate}</td>
                  <td className="px-4 py-4">{y.endDate}</td>
                  <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(y.status)}`}>{y.status}</span></td>
                  <td className="px-4 py-4"><button onClick={() => editRecord(y)} className="mr-3 text-indigo-600">Edit</button><button onClick={() => deleteRecord(y.id)} className="text-red-600">Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeTab === 'Terms' && (
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Term</th><th className="px-4 py-3">Academic Year</th><th className="px-4 py-3">Start Date</th><th className="px-4 py-3">End Date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {terms.map(t => (
                <tr key={t.id}>
                  <td className="px-4 py-4 font-medium">{t.name}</td>
                  <td className="px-4 py-4">{years.find(y => y.id === t.academicYear)?.name || 'Unknown'}</td>
                  <td className="px-4 py-4">{t.startDate}</td>
                  <td className="px-4 py-4">{t.endDate}</td>
                  <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(t.status)}`}>{t.status}</span></td>
                  <td className="px-4 py-4"><button onClick={() => editRecord(t)} className="mr-3 text-indigo-600">Edit</button><button onClick={() => deleteRecord(t.id)} className="text-red-600">Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeTab === 'Grades' && (
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Grade Level</th><th className="px-4 py-3">Class Capacity</th><th className="px-4 py-3">Sections</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gradeList.map(g => (
                <tr key={g.id}>
                  <td className="px-4 py-4 font-medium">{g.name}</td>
                  <td className="px-4 py-4">{g.capacity}</td>
                  <td className="px-4 py-4">{g.sections}</td>
                  <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(g.status)}`}>{g.status}</span></td>
                  <td className="px-4 py-4"><button onClick={() => editRecord(g)} className="mr-3 text-indigo-600">Edit</button><button onClick={() => deleteRecord(g.id)} className="text-red-600">Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {activeTab === 'Subjects' && (
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Subject Code</th><th className="px-4 py-3">Subject Name</th><th className="px-4 py-3">Applicable Grades</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subjects.map(s => (
                <tr key={s.id}>
                  <td className="px-4 py-4 font-medium text-indigo-600">{s.code}</td>
                  <td className="px-4 py-4">{s.name}</td>
                  <td className="px-4 py-4">{s.grades}</td>
                  <td className="px-4 py-4"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass(s.status)}`}>{s.status}</span></td>
                  <td className="px-4 py-4"><button onClick={() => editRecord(s)} className="mr-3 text-indigo-600">Edit</button><button onClick={() => deleteRecord(s.id)} className="text-red-600">Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {currentRecords.length === 0 && (
          <div className="px-5 py-12 text-center">
            <p className="font-semibold text-slate-700">No records found</p>
            <p className="mt-2 text-sm text-slate-500">
              Use the Add button above to create your first record.
            </p>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-400">
        Development version: academic records are temporarily stored in browser memory.
        They are not yet connected to PostgreSQL.
      </p>
    </div>
  )
}
