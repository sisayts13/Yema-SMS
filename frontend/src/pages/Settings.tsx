import { useState, type FormEvent } from "react"

type Tab = "school" | "academic" | "finance" | "users" | "system"

type UserAccount = {
  id: number
  name: string
  email: string
  role: string
  status: "Active" | "Inactive"
}

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const buttonClass =
  "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"

function Settings() {
  const [activeTab, setActiveTab] = useState<Tab>("school")
  const [message, setMessage] = useState("")

  const [schoolName, setSchoolName] = useState("Yema School")
  const [schoolAddress, setSchoolAddress] = useState("")
  const [schoolPhone, setSchoolPhone] = useState("")
  const [schoolEmail, setSchoolEmail] = useState("")
  const [schoolWebsite, setSchoolWebsite] = useState("")

  const [academicYear, setAcademicYear] = useState("2026/2027")
  const [currentTerm, setCurrentTerm] = useState("Term 1")
  const [passMark, setPassMark] = useState("50")
  const [gradingSystem, setGradingSystem] = useState("Percentage")

  const [currency, setCurrency] = useState("ETB")
  const [paymentMethods, setPaymentMethods] = useState<string[]>([
    "Cash",
    "Bank Transfer",
    "Mobile Banking",
  ])
  const [receiptPrefix, setReceiptPrefix] = useState("YEMA")

  const [dateFormat, setDateFormat] = useState("DD/MM/YYYY")
  const [language, setLanguage] = useState("English")
  const [notifications, setNotifications] = useState(true)
  const [emailNotifications, setEmailNotifications] = useState(false)

  const [users, setUsers] = useState<UserAccount[]>([])
  const [showUserForm, setShowUserForm] = useState(false)
  const [userName, setUserName] = useState("")
  const [userEmail, setUserEmail] = useState("")
  const [userRole, setUserRole] = useState("Teacher")

  const tabs: { id: Tab; label: string }[] = [
    { id: "school", label: "School Profile" },
    { id: "academic", label: "Academic" },
    { id: "finance", label: "Finance" },
    { id: "users", label: "Users" },
    { id: "system", label: "System" },
  ]

  const togglePaymentMethod = (method: string) => {
    setPaymentMethods((current) =>
      current.includes(method)
        ? current.filter((item) => item !== method)
        : [...current, method]
    )
  }

  const addUser = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!userName.trim() || !userEmail.trim()) {
      setMessage("Enter the user's name and email address.")
      return
    }

    if (users.some((user) => user.email.toLowerCase() === userEmail.trim().toLowerCase())) {
      setMessage("A user with this email address already exists.")
      return
    }

    setUsers((current) => [
      ...current,
      {
        id: Date.now(),
        name: userName.trim(),
        email: userEmail.trim(),
        role: userRole,
        status: "Active",
      },
    ])

    setUserName("")
    setUserEmail("")
    setUserRole("Teacher")
    setShowUserForm(false)
    setMessage("User account record added.")
  }

  const toggleUserStatus = (id: number) => {
    setUsers((current) =>
      current.map((user) =>
        user.id === id
          ? { ...user, status: user.status === "Active" ? "Inactive" : "Active" }
          : user
      )
    )
    setMessage("User status updated.")
  }

  const deleteUser = (id: number) => {
    setUsers((current) => current.filter((user) => user.id !== id))
    setMessage("User record deleted.")
  }

  const saveSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage("Settings saved in this page's temporary state. Persistent saving will be implemented with the database.")
  }

  const tabButton = (tab: Tab, label: string) => (
    <button
      key={tab}
      type="button"
      onClick={() => {
        setActiveTab(tab)
        setMessage("")
      }}
      className={`rounded-lg px-4 py-2 text-sm font-medium ${
        activeTab === tab
          ? "bg-blue-600 text-white"
          : "bg-white text-slate-600 hover:bg-slate-100"
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure school information, academic policies, finance, users, and system preferences.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => tabButton(tab.id, tab.label))}
      </div>

      {message && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          {message}
        </div>
      )}

      {activeTab === "school" && (
        <form onSubmit={saveSettings} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="text-lg font-semibold">School Profile</h2>
            <p className="mt-1 text-sm text-slate-500">Basic information about the school.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">School Name</label>
              <input className={inputClass} value={schoolName} onChange={(e) => setSchoolName(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Phone Number</label>
              <input className={inputClass} value={schoolPhone} onChange={(e) => setSchoolPhone(e.target.value)} placeholder="+251..." />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Email Address</label>
              <input className={inputClass} type="email" value={schoolEmail} onChange={(e) => setSchoolEmail(e.target.value)} placeholder="school@example.com" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Website</label>
              <input className={inputClass} value={schoolWebsite} onChange={(e) => setSchoolWebsite(e.target.value)} placeholder="https://..." />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium">School Address</label>
              <textarea className={inputClass} rows={3} value={schoolAddress} onChange={(e) => setSchoolAddress(e.target.value)} placeholder="Enter school address" />
            </div>
          </div>

          <button className={buttonClass} type="submit">Save School Profile</button>
        </form>
      )}

      {activeTab === "academic" && (
        <form onSubmit={saveSettings} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="text-lg font-semibold">Academic Settings</h2>
            <p className="mt-1 text-sm text-slate-500">Configure the current academic period and grading policy.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Current Academic Year</label>
              <input className={inputClass} value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Current Term</label>
              <select className={inputClass} value={currentTerm} onChange={(e) => setCurrentTerm(e.target.value)}>
                {["Term 1", "Term 2", "Term 3", "Semester 1", "Semester 2"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Grading System</label>
              <select className={inputClass} value={gradingSystem} onChange={(e) => setGradingSystem(e.target.value)}>
                <option>Percentage</option>
                <option>Letter Grade</option>
                <option>Four Point Scale</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Pass Mark (%)</label>
              <input className={inputClass} type="number" min="0" max="100" value={passMark} onChange={(e) => setPassMark(e.target.value)} required />
            </div>
          </div>

          <button className={buttonClass} type="submit">Save Academic Settings</button>
        </form>
      )}

      {activeTab === "finance" && (
        <form onSubmit={saveSettings} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="text-lg font-semibold">Finance Settings</h2>
            <p className="mt-1 text-sm text-slate-500">Configure currency and accepted payment methods.</p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Currency</label>
            <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="ETB">ETB - Ethiopian Birr</option>
              <option value="USD">USD - US Dollar</option>
            </select>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Accepted Payment Methods</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {["Cash", "Bank Transfer", "Mobile Banking", "POS", "Cheque", "Other"].map((method) => (
                <label key={method} className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={paymentMethods.includes(method)}
                    onChange={() => togglePaymentMethod(method)}
                    className="h-4 w-4"
                  />
                  {method}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Receipt Number Prefix</label>
            <input className={inputClass} value={receiptPrefix} onChange={(e) => setReceiptPrefix(e.target.value)} />
          </div>

          <button className={buttonClass} type="submit">Save Finance Settings</button>
        </form>
      )}

      {activeTab === "users" && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">User Management</h2>
              <p className="mt-1 text-sm text-slate-500">Maintain user records and their assigned roles.</p>
            </div>
            <button type="button" className={buttonClass} onClick={() => setShowUserForm(!showUserForm)}>
              {showUserForm ? "Cancel" : "Add User"}
            </button>
          </div>

          {showUserForm && (
            <form onSubmit={addUser} className="grid grid-cols-1 gap-4 rounded-lg bg-slate-50 p-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Full Name</label>
                <input className={inputClass} value={userName} onChange={(e) => setUserName(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Email Address</label>
                <input className={inputClass} type="email" value={userEmail} onChange={(e) => setUserEmail(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Role</label>
                <select className={inputClass} value={userRole} onChange={(e) => setUserRole(e.target.value)}>
                  {["Administrator", "Principal", "Accountant", "Teacher", "Registrar", "Parent"].map((role) => <option key={role}>{role}</option>)}
                </select>
              </div>
              <div className="flex items-end">
                <button className={buttonClass} type="submit">Add User Record</button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-3">Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-t border-slate-100">
                    <td className="p-3 font-medium">{user.name}</td>
                    <td className="p-3">{user.email}</td>
                    <td className="p-3">{user.role}</td>
                    <td className="p-3">
                      <span className={`rounded-full px-2 py-1 text-xs ${user.status === "Active" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"}`}>
                        {user.status}
                      </span>
                    </td>
                    <td className="space-x-3 p-3">
                      <button type="button" onClick={() => toggleUserStatus(user.id)} className="text-blue-600 hover:underline">
                        {user.status === "Active" ? "Deactivate" : "Activate"}
                      </button>
                      <button type="button" onClick={() => deleteUser(user.id)} className="text-red-600 hover:underline">Delete</button>
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-500">No user records added yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-amber-700">
            This is only a user-record prototype. It does not create login accounts, passwords, or enforce access permissions.
          </p>
        </div>
      )}

      {activeTab === "system" && (
        <form onSubmit={saveSettings} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h2 className="text-lg font-semibold">System Preferences</h2>
            <p className="mt-1 text-sm text-slate-500">Configure display and notification preferences.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Date Format</label>
              <select className={inputClass} value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}>
                <option>DD/MM/YYYY</option>
                <option>MM/DD/YYYY</option>
                <option>YYYY-MM-DD</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Language</label>
              <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option>English</option>
                <option>Amharic</option>
                <option>Afaan Oromo</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" checked={notifications} onChange={(e) => setNotifications(e.target.checked)} className="h-4 w-4" />
              Enable in-app notifications
            </label>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" checked={emailNotifications} onChange={(e) => setEmailNotifications(e.target.checked)} className="h-4 w-4" />
              Enable email notifications
            </label>
          </div>

          <button className={buttonClass} type="submit">Save System Preferences</button>
        </form>
      )}

      <p className="text-xs text-slate-500">
        Prototype only: settings and user records are held temporarily in browser memory. They are not yet saved to PostgreSQL or connected to an authentication service.
      </p>
    </div>
  )
}

export default Settings
