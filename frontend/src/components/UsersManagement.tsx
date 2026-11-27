import { useEffect, useState, type FormEvent } from "react"

const API_BASE_URL = "http://localhost:5000"

type UserRole = "school_admin" | "registrar" | "teacher" | "accountant"

type UserRecord = {
  id: string
  username: string
  email: string | null
  fullName: string
  role: UserRole
  isActive: boolean
  lastLoginAt: string | null
  createdAt: string
}

type AuditRecord = {
  id: string
  action: string
  details: Record<string, unknown>
  createdAt: string
  actorUsername: string | null
  targetUsername: string | null
}

type FormMode = "create" | "edit" | "password" | null

const roles: { value: UserRole; label: string }[] = [
  { value: "school_admin", label: "School Administrator" },
  { value: "registrar", label: "Registrar" },
  { value: "teacher", label: "Teacher" },
  { value: "accountant", label: "Accountant" },
]

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const labelClass = "mb-1.5 block text-sm font-medium text-gray-700"

const buttonClass =
  "rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"

function roleLabel(role: UserRole) {
  return roles.find((item) => item.value === role)?.label || role
}

function formatDate(value: string | null) {
  if (!value) return "Never"
  return new Date(value).toLocaleString()
}

export default function UsersManagement() {
  const [users, setUsers] = useState<UserRecord[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditRecord[]>([])
  const [showAuditLogs, setShowAuditLogs] = useState(false)

  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const [mode, setMode] = useState<FormMode>(null)
  const [selectedUser, setSelectedUser] = useState<UserRecord | null>(null)

  const [username, setUsername] = useState("")
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<UserRole>("teacher")
  const [password, setPassword] = useState("")

  const loadUsers = async () => {
    try {
      setIsLoading(true)
      setError("")

      const response = await fetch(`${API_BASE_URL}/api/users`, {
        credentials: "include",
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load users.")
      }

      setUsers(result.users || [])
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load user accounts."
      )
    } finally {
      setIsLoading(false)
    }
  }

  const loadAuditLogs = async () => {
    try {
      setError("")

      const response = await fetch(
        `${API_BASE_URL}/api/users/audit-logs`,
        { credentials: "include" }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load audit logs.")
      }

      setAuditLogs(result.auditLogs || [])
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load audit logs."
      )
    }
  }

  useEffect(() => {
    void loadUsers()
  }, [])

  const resetForm = () => {
    setMode(null)
    setSelectedUser(null)
    setUsername("")
    setFullName("")
    setEmail("")
    setRole("teacher")
    setPassword("")
  }

  const openCreateForm = () => {
    resetForm()
    setMode("create")
    setMessage("")
    setError("")
  }

  const openEditForm = (user: UserRecord) => {
    setSelectedUser(user)
    setUsername(user.username)
    setFullName(user.fullName)
    setEmail(user.email || "")
    setRole(user.role)
    setPassword("")
    setMode("edit")
    setMessage("")
    setError("")
  }

  const openPasswordForm = (user: UserRecord) => {
    setSelectedUser(user)
    setPassword("")
    setMode("password")
    setMessage("")
    setError("")
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    setIsSaving(true)
    setMessage("")
    setError("")

    try {
      let url = `${API_BASE_URL}/api/users`
      let method = "POST"
      let body: Record<string, unknown>

      if (mode === "create") {
        body = {
          username: username.trim(),
          fullName: fullName.trim(),
          email: email.trim(),
          role,
          password,
        }
      } else if (mode === "edit" && selectedUser) {
        url = `${API_BASE_URL}/api/users/${selectedUser.id}`
        method = "PUT"

        body = {
          fullName: fullName.trim(),
          email: email.trim(),
          role,
        }
      } else if (mode === "password" && selectedUser) {
        url = `${API_BASE_URL}/api/users/${selectedUser.id}/password`
        method = "PATCH"
        body = { password }
      } else {
        return
      }

      const response = await fetch(url, {
        method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "The operation could not be completed."
        )
      }

      setMessage(result.message || "Operation completed successfully.")
      resetForm()
      await loadUsers()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred."
      )
    } finally {
      setIsSaving(false)
    }
  }

  const toggleStatus = async (user: UserRecord) => {
    const action = user.isActive ? "deactivate" : "activate"

    if (!window.confirm(`Are you sure you want to ${action} ${user.username}?`)) {
      return
    }

    setMessage("")
    setError("")

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/users/${user.id}/status`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !user.isActive }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to change account status.")
      }

      setMessage(result.message)
      await loadUsers()

      if (showAuditLogs) {
        await loadAuditLogs()
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to change account status."
      )
    }
  }

  const toggleAuditLogs = async () => {
    const next = !showAuditLogs
    setShowAuditLogs(next)

    if (next) {
      await loadAuditLogs()
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            User Management
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Create and manage staff accounts and system access.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleAuditLogs}
            className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {showAuditLogs ? "Hide Audit Logs" : "View Audit Logs"}
          </button>

          <button
            type="button"
            onClick={openCreateForm}
            className={buttonClass}
          >
            + Add User
          </button>
        </div>
      </div>

      {/* Messages */}
      {message && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* User Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-500">Total Users</p>
          <p className="mt-2 text-2xl font-bold text-gray-900">
            {users.length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-500">Active Users</p>
          <p className="mt-2 text-2xl font-bold text-green-600">
            {users.filter((user) => user.isActive).length}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-sm text-gray-500">Inactive Users</p>
          <p className="mt-2 text-2xl font-bold text-gray-500">
            {users.filter((user) => !user.isActive).length}
          </p>
        </div>
      </div>

      {/* User Form */}
      {mode && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-5">
          <div className="mb-5 flex items-center justify-between">
            <h3 className="font-semibold text-gray-900">
              {mode === "create"
                ? "Create User Account"
                : mode === "edit"
                  ? "Edit User Account"
                  : "Reset User Password"}
            </h3>

            <button
              type="button"
              onClick={resetForm}
              className="text-sm font-medium text-gray-500 hover:text-gray-900"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "create" && (
              <div>
                <label className={labelClass}>Username</label>
                <input
                  className={inputClass}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  minLength={3}
                  maxLength={50}
                  autoComplete="off"
                  required
                />
              </div>
            )}

            {mode !== "password" && (
              <>
                <div>
                  <label className={labelClass}>Full Name</label>
                  <input
                    className={inputClass}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={150}
                    required
                  />
                </div>

                <div>
                  <label className={labelClass}>Email Address</label>
                  <input
                    type="email"
                    className={inputClass}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={255}
                  />
                </div>

                <div>
                  <label className={labelClass}>System Role</label>
                  <select
                    className={inputClass}
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                  >
                    {roles.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {(mode === "create" || mode === "password") && (
              <div>
                <label className={labelClass}>
                  {mode === "create" ? "Initial Password" : "New Password"}
                </label>
                <input
                  type="password"
                  className={inputClass}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  required
                />
                <p className="mt-1 text-xs text-gray-500">
                  Use at least 12 characters. The password is securely hashed
                  before storage.
                </p>
              </div>
            )}

            <button
              type="submit"
              className={buttonClass}
              disabled={isSaving}
            >
              {isSaving
                ? "Processing..."
                : mode === "create"
                  ? "Create Account"
                  : mode === "edit"
                    ? "Save Changes"
                    : "Reset Password"}
            </button>
          </form>
        </div>
      )}

      {/* Users Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-gray-500">
            Loading user accounts...
          </div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            No user accounts found.
          </div>
        ) : (
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {users.map((user) => (
                <tr key={user.id} className="hover:bg-gray-50">
                  <td className="px-4 py-4">
                    <p className="font-medium text-gray-900">
                      {user.fullName}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      {user.email || "No email"}
                    </p>
                  </td>

                  <td className="px-4 py-4 text-gray-700">
                    {user.username}
                  </td>

                  <td className="px-4 py-4 text-gray-700">
                    {roleLabel(user.role)}
                  </td>

                  <td className="px-4 py-4">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        user.isActive
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {user.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td className="px-4 py-4 text-xs text-gray-500">
                    {formatDate(user.lastLoginAt)}
                  </td>

                  <td className="px-4 py-4">
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(user)}
                        className="text-xs font-medium text-blue-600 hover:text-blue-800"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => openPasswordForm(user)}
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        Reset Password
                      </button>

                      <button
                        type="button"
                        onClick={() => void toggleStatus(user)}
                        className={`text-xs font-medium ${
                          user.isActive
                            ? "text-red-600 hover:text-red-800"
                            : "text-green-600 hover:text-green-800"
                        }`}
                      >
                        {user.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Audit Logs */}
      {showAuditLogs && (
        <div className="space-y-3">
          <h3 className="font-semibold text-gray-900">
            User Management Audit Logs
          </h3>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            {auditLogs.length === 0 ? (
              <p className="p-6 text-sm text-gray-500">
                No audit records found.
              </p>
            ) : (
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Performed By</th>
                    <th className="px-4 py-3">Target User</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {formatDate(log.createdAt)}
                      </td>

                      <td className="px-4 py-3 font-medium text-gray-800">
                        {log.action.replace(/_/g, " ")}
                      </td>

                      <td className="px-4 py-3 text-gray-600">
                        {log.actorUsername || "System"}
                      </td>

                      <td className="px-4 py-3 text-gray-600">
                        {log.targetUsername || "Unavailable"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Security Notice */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        User accounts are managed by School Administrators. Passwords are
        stored as secure hashes and are never displayed in this interface.
      </div>
    </div>
  )
}