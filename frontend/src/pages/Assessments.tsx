import { useMemo, useState, type FormEvent } from "react"

type Assessment = {
  id: number
  title: string
  type: string
  academicYear: string
  term: string
  grade: string
  subject: string
  date: string
  maxMarks: number
  passMark: number
}

type Result = {
  id: number
  assessmentId: number
  studentId: string
  studentName: string
  marks: number
}

const grades = ["KG1", "KG2", ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)]

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const buttonClass =
  "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"

function getGrade(percentage: number) {
  if (percentage >= 90) return "A+"
  if (percentage >= 80) return "A"
  if (percentage >= 75) return "B+"
  if (percentage >= 70) return "B"
  if (percentage >= 60) return "C"
  if (percentage >= 50) return "D"
  return "F"
}

function Assessments() {
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [results, setResults] = useState<Result[]>([])
  const [activeTab, setActiveTab] = useState<"setup" | "marks" | "results">("setup")
  const [message, setMessage] = useState("")
  const [search, setSearch] = useState("")

  const [title, setTitle] = useState("")
  const [type, setType] = useState("Test")
  const [academicYear, setAcademicYear] = useState("2026/2027")
  const [term, setTerm] = useState("Term 1")
  const [grade, setGrade] = useState("Grade 1")
  const [subject, setSubject] = useState("")
  const [date, setDate] = useState("")
  const [maxMarks, setMaxMarks] = useState("100")
  const [passMark, setPassMark] = useState("50")

  const [selectedAssessment, setSelectedAssessment] = useState("")
  const [studentId, setStudentId] = useState("")
  const [studentName, setStudentName] = useState("")
  const [marks, setMarks] = useState("")

  const selected = assessments.find(
    (assessment) => assessment.id === Number(selectedAssessment)
  )

  const filteredResults = useMemo(() => {
    return results.filter((result) => {
      const assessment = assessments.find((item) => item.id === result.assessmentId)
      return `${result.studentId} ${result.studentName} ${assessment?.title ?? ""} ${assessment?.subject ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase())
    })
  }, [results, assessments, search])

  const addAssessment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const maximum = Number(maxMarks)
    const passing = Number(passMark)

    if (!title.trim() || !subject.trim() || !date || maximum <= 0 || passing < 0 || passing > maximum) {
      setMessage("Enter valid assessment details. Pass mark must not exceed maximum marks.")
      return
    }

    const duplicate = assessments.some(
      (item) =>
        item.title.toLowerCase() === title.trim().toLowerCase() &&
        item.grade === grade &&
        item.subject.toLowerCase() === subject.trim().toLowerCase() &&
        item.term === term
    )

    if (duplicate) {
      setMessage("An assessment with this title already exists for this grade, subject, and term.")
      return
    }

    const newAssessment: Assessment = {
      id: Date.now(),
      title: title.trim(),
      type,
      academicYear,
      term,
      grade,
      subject: subject.trim(),
      date,
      maxMarks: maximum,
      passMark: passing,
    }

    setAssessments((current) => [...current, newAssessment])
    setTitle("")
    setSubject("")
    setDate("")
    setMessage("Assessment created successfully.")
  }

  const addResult = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!selected || !studentId.trim() || !studentName.trim() || marks === "") {
      setMessage("Complete all student result fields.")
      return
    }

    const score = Number(marks)

    if (!Number.isFinite(score) || score < 0 || score > selected.maxMarks) {
      setMessage(`Marks must be between 0 and ${selected.maxMarks}.`)
      return
    }

    const duplicate = results.some(
      (result) =>
        result.assessmentId === selected.id &&
        result.studentId.toLowerCase() === studentId.trim().toLowerCase()
    )

    if (duplicate) {
      setMessage("A result for this student has already been entered for this assessment.")
      return
    }

    setResults((current) => [
      ...current,
      {
        id: Date.now(),
        assessmentId: selected.id,
        studentId: studentId.trim(),
        studentName: studentName.trim(),
        marks: score,
      },
    ])

    setStudentId("")
    setStudentName("")
    setMarks("")
    setMessage("Student result recorded successfully.")
  }

  const getAssessment = (id: number) =>
    assessments.find((assessment) => assessment.id === id)

  const getPercentage = (result: Result) => {
    const assessment = getAssessment(result.assessmentId)
    return assessment ? (result.marks / assessment.maxMarks) * 100 : 0
  }

  const average =
    results.length > 0
      ? results.reduce((sum, result) => sum + getPercentage(result), 0) / results.length
      : 0

  const passCount = results.filter((result) => {
    const assessment = getAssessment(result.assessmentId)
    return assessment && result.marks >= assessment.passMark
  }).length

  const tabButton = (tab: "setup" | "marks" | "results", label: string) => (
    <button
      type="button"
      onClick={() => {
        setActiveTab(tab)
        setMessage("")
        setSearch("")
      }}
      className={`rounded-lg px-4 py-2 text-sm font-medium ${
        activeTab === tab ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-100"
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Assessment Management</h1>
        <p className="mt-1 text-sm text-slate-500">
          Create assessments, enter student marks, and review academic performance.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Assessments", value: assessments.length },
          { label: "Results Recorded", value: results.length },
          { label: "Average Score", value: `${average.toFixed(1)}%` },
          { label: "Students Passed", value: passCount },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">{item.label}</p>
            <p className="mt-2 text-xl font-bold text-slate-900">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {tabButton("setup", "Assessment Setup")}
        {tabButton("marks", "Mark Entry")}
        {tabButton("results", "Results")}
      </div>

      {message && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          {message}
        </div>
      )}

      {activeTab === "setup" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form onSubmit={addAssessment} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold">Create Assessment</h2>

            <div>
              <label className="mb-1 block text-sm font-medium">Assessment Title</label>
              <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Mathematics Test 1" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Assessment Type</label>
              <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
                {["Quiz", "Test", "Assignment", "Midterm", "Final Exam", "Project", "Practical"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Academic Year</label>
              <input className={inputClass} value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Term</label>
              <select className={inputClass} value={term} onChange={(e) => setTerm(e.target.value)}>
                {["Term 1", "Term 2", "Term 3", "Semester 1", "Semester 2"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Grade</label>
              <select className={inputClass} value={grade} onChange={(e) => setGrade(e.target.value)}>
                {grades.map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Subject</label>
              <input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Mathematics" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Assessment Date</label>
              <input className={inputClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium">Maximum Marks</label>
                <input className={inputClass} type="number" min="1" value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Pass Mark</label>
                <input className={inputClass} type="number" min="0" value={passMark} onChange={(e) => setPassMark(e.target.value)} />
              </div>
            </div>

            <button className={buttonClass} type="submit">Create Assessment</button>
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-2">
            <div className="border-b border-slate-200 p-5">
              <h2 className="text-lg font-semibold">Assessment List</h2>
              <p className="mt-1 text-sm text-slate-500">All assessments configured for the academic year.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-3">Title</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Grade / Subject</th>
                    <th className="p-3">Term</th>
                    <th className="p-3">Marks</th>
                    <th className="p-3">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {assessments.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="p-3 font-medium">{item.title}</td>
                      <td className="p-3">{item.type}</td>
                      <td className="p-3">{item.grade}<span className="block text-xs text-slate-500">{item.subject}</span></td>
                      <td className="p-3">{item.term}</td>
                      <td className="p-3">{item.maxMarks} <span className="text-xs text-slate-500">(Pass: {item.passMark})</span></td>
                      <td className="p-3">{item.date}</td>
                    </tr>
                  ))}
                  {assessments.length === 0 && (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-500">No assessments created yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "marks" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form onSubmit={addResult} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold">Enter Student Marks</h2>

            <div>
              <label className="mb-1 block text-sm font-medium">Assessment</label>
              <select className={inputClass} value={selectedAssessment} onChange={(e) => setSelectedAssessment(e.target.value)}>
                <option value="">Select assessment</option>
                {assessments.map((item) => (
                  <option key={item.id} value={item.id}>{item.title} — {item.grade} — {item.subject}</option>
                ))}
              </select>
            </div>

            {selected && (
              <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
                Maximum marks: {selected.maxMarks} · Pass mark: {selected.passMark}
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium">Student ID</label>
              <input className={inputClass} value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="Student ID" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Student Name</label>
              <input className={inputClass} value={studentName} onChange={(e) => setStudentName(e.target.value)} placeholder="Full name" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Marks Obtained</label>
              <input className={inputClass} type="number" min="0" max={selected?.maxMarks ?? 100} step="0.01" value={marks} onChange={(e) => setMarks(e.target.value)} placeholder="Enter marks" />
            </div>

            <button className={buttonClass} type="submit" disabled={!selected}>Save Result</button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
            <h2 className="text-lg font-semibold">Mark Entry Guidance</h2>
            <ul className="mt-4 list-disc space-y-3 pl-5 text-sm text-slate-600">
              <li>Create the assessment before entering student marks.</li>
              <li>Select the correct grade, subject, and assessment.</li>
              <li>Enter the student's ID and full name.</li>
              <li>Marks cannot exceed the assessment maximum.</li>
              <li>Duplicate student entries for the same assessment are blocked.</li>
              <li>Results are automatically classified using the configured pass mark and percentage-based grade scale.</li>
            </ul>
          </div>
        </div>
      )}

      {activeTab === "results" && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="text-lg font-semibold">Student Assessment Results</h2>
              <p className="mt-1 text-sm text-slate-500">Marks, percentages, grades, and pass/fail status.</p>
            </div>
            <input className={`${inputClass} max-w-xs`} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student or assessment..." />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-3">Student ID</th>
                  <th className="p-3">Student</th>
                  <th className="p-3">Assessment</th>
                  <th className="p-3">Marks</th>
                  <th className="p-3">Percentage</th>
                  <th className="p-3">Grade</th>
                  <th className="p-3">Result</th>
                </tr>
              </thead>
              <tbody>
                {filteredResults.map((result) => {
                  const assessment = getAssessment(result.assessmentId)
                  const percentage = getPercentage(result)
                  const passed = assessment ? result.marks >= assessment.passMark : false

                  return (
                    <tr key={result.id} className="border-t border-slate-100">
                      <td className="p-3">{result.studentId}</td>
                      <td className="p-3 font-medium">{result.studentName}</td>
                      <td className="p-3">{assessment?.title ?? "Unknown"}</td>
                      <td className="p-3">{result.marks} / {assessment?.maxMarks}</td>
                      <td className="p-3">{percentage.toFixed(1)}%</td>
                      <td className="p-3 font-semibold">{getGrade(percentage)}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2 py-1 text-xs font-medium ${passed ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                          {passed ? "Pass" : "Fail"}
                        </span>
                      </td>
                    </tr>
                  )
                })}
                {filteredResults.length === 0 && (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-500">No student results recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Prototype only: assessment records are stored temporarily in browser memory and will be cleared when the page is refreshed. The percentage grade scale is an initial configurable prototype, not a confirmed school grading policy.
      </p>
    </div>
  )
}

export default Assessments
