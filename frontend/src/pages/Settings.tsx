
import { useEffect, useState, type FormEvent } from "react"
import UsersManagement from "../components/UsersManagement";

const API_BASE_URL = "http://localhost:5000"

type Tab = "school" | "academic" | "finance" | "users" | "system"

type SettingsData = {
  school: {
    schoolName: string
    schoolAddress: string
    schoolPhone: string
    schoolEmail: string
    schoolWebsite: string
  }
  academic: {
    academicYear: string
    currentTerm: string
    passMark: number
    gradingSystem: string
  }
  finance: {
    currency: string
    paymentMethods: string[]
    receiptPrefix: string
  }
  system: {
    dateFormat: string
    language: string
    notifications: boolean
    emailNotifications: boolean
  }
}

const defaultSettings: SettingsData = {
  school: {
    schoolName: "Yema School",
    schoolAddress: "",
    schoolPhone: "",
    schoolEmail: "",
    schoolWebsite: "",
  },
  academic: {
    academicYear: "2026/2027",
    currentTerm: "Term 1",
    passMark: 50,
    gradingSystem: "Percentage",
  },
  finance: {
    currency: "ETB",
    paymentMethods: ["Cash", "Bank Transfer", "Mobile Banking"],
    receiptPrefix: "YEMA",
  },
  system: {
    dateFormat: "DD/MM/YYYY",
    language: "English",
    notifications: true,
    emailNotifications: false,
  },
}

const tabs: { id: Tab; label: string }[] = [
  { id: "school", label: "School Profile" },
  { id: "academic", label: "Academic" },
  { id: "finance", label: "Finance" },
  { id: "users", label: "Users" },
  { id: "system", label: "System" },
]

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"

const labelClass = "mb-1.5 block text-sm font-medium text-gray-700"

const buttonClass =
  "rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"

export default function Settings() {
  const [activeTab, setActiveTab] = useState<Tab>("school")
  const [settings, setSettings] = useState<SettingsData>(defaultSettings)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    const loadSettings = async () => {
      try {
        setIsLoading(true)
        setError("")

        const response = await fetch(`${API_BASE_URL}/api/settings`, {
          method: "GET",
          credentials: "include",
        })

        const result = await response.json()

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to load settings.")
        }

        setSettings({
          school: {
            ...defaultSettings.school,
            ...(result.settings?.school || {}),
          },
          academic: {
            ...defaultSettings.academic,
            ...(result.settings?.academic || {}),
          },
          finance: {
            ...defaultSettings.finance,
            ...(result.settings?.finance || {}),
          },
          system: {
            ...defaultSettings.system,
            ...(result.settings?.system || {}),
          },
        })
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to connect to the settings service."
        )
      } finally {
        setIsLoading(false)
      }
    }

    loadSettings()
  }, [])

  const updateSetting = <
    K extends keyof SettingsData,
    F extends keyof SettingsData[K]
  >(
    category: K,
    field: F,
    value: SettingsData[K][F]
  ) => {
    setSettings((previous) => ({
      ...previous,
      [category]: {
        ...previous[category],
        [field]: value,
      },
    }))
  }

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (activeTab === "users") return

    setIsSaving(true)
    setMessage("")
    setError("")

    try {
      const category = activeTab
      const response = await fetch(
        `${API_BASE_URL}/api/settings/${category}`,
        {
          method: "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            settings: settings[category],
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to save settings.")
      }

      setMessage("Settings saved successfully.")
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An error occurred while saving settings."
      )
    } finally {
      setIsSaving(false)
    }
  }

  const togglePaymentMethod = (method: string) => {
    const current = settings.finance.paymentMethods

    const updated = current.includes(method)
      ? current.filter((item) => item !== method)
      : [...current, method]

    updateSetting("finance", "paymentMethods", updated)
  }

  const renderSchoolProfile = () => (
    <form onSubmit={saveSettings} className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          School Profile
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Manage your school's basic information.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label className={labelClass}>School Name</label>
          <input
            className={inputClass}
            value={settings.school.schoolName}
            onChange={(e) =>
              updateSetting("school", "schoolName", e.target.value)
            }
            required
          />
        </div>

        <div>
          <label className={labelClass}>Phone Number</label>
          <input
            className={inputClass}
            value={settings.school.schoolPhone}
            onChange={(e) =>
              updateSetting("school", "schoolPhone", e.target.value)
            }
          />
        </div>

        <div>
          <label className={labelClass}>Email Address</label>
          <input
            type="email"
            className={inputClass}
            value={settings.school.schoolEmail}
            onChange={(e) =>
              updateSetting("school", "schoolEmail", e.target.value)
            }
          />
        </div>

        <div>
          <label className={labelClass}>Website</label>
          <input
            className={inputClass}
            value={settings.school.schoolWebsite}
            onChange={(e) =>
              updateSetting("school", "schoolWebsite", e.target.value)
            }
            placeholder="https://example.com"
          />
        </div>

        <div className="md:col-span-2">
          <label className={labelClass}>School Address</label>
          <textarea
            className={inputClass}
            rows={3}
            value={settings.school.schoolAddress}
            onChange={(e) =>
              updateSetting("school", "schoolAddress", e.target.value)
            }
          />
        </div>
      </div>

      <button
        className={buttonClass}
        type="submit"
        disabled={isSaving || isLoading}
      >
        {isSaving ? "Saving..." : "Save School Profile"}
      </button>
    </form>
  )

  const renderAcademicSettings = () => (
    <form onSubmit={saveSettings} className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          Academic Settings
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Configure the academic year, terms, and grading system.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label className={labelClass}>Academic Year</label>
          <input
            className={inputClass}
            value={settings.academic.academicYear}
            onChange={(e) =>
              updateSetting("academic", "academicYear", e.target.value)
            }
            required
          />
        </div>

        <div>
          <label className={labelClass}>Current Term</label>
          <select
            className={inputClass}
            value={settings.academic.currentTerm}
            onChange={(e) =>
              updateSetting("academic", "currentTerm", e.target.value)
            }
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
            <option value="Semester 1">Semester 1</option>
            <option value="Semester 2">Semester 2</option>
          </select>
        </div>

        <div>
          <label className={labelClass}>Pass Mark (%)</label>
          <input
            type="number"
            min="0"
            max="100"
            className={inputClass}
            value={settings.academic.passMark}
            onChange={(e) =>
              updateSetting(
                "academic",
                "passMark",
                Number(e.target.value)
              )
            }
            required
          />
        </div>

        <div>
          <label className={labelClass}>Grading System</label>
          <select
            className={inputClass}
            value={settings.academic.gradingSystem}
            onChange={(e) =>
              updateSetting("academic", "gradingSystem", e.target.value)
            }
          >
            <option value="Percentage">Percentage</option>
            <option value="Letter Grade">Letter Grade</option>
            <option value="GPA">GPA</option>
          </select>
        </div>
      </div>

      <button
        className={buttonClass}
        type="submit"
        disabled={isSaving || isLoading}
      >
        {isSaving ? "Saving..." : "Save Academic Settings"}
      </button>
    </form>
  )

  const renderFinanceSettings = () => (
    <form onSubmit={saveSettings} className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          Finance Settings
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Configure school currency, payment methods, and receipt settings.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label className={labelClass}>Currency</label>
          <select
            className={inputClass}
            value={settings.finance.currency}
            onChange={(e) =>
              updateSetting("finance", "currency", e.target.value)
            }
          >
            <option value="ETB">ETB - Ethiopian Birr</option>
            <option value="USD">USD - US Dollar</option>
          </select>
        </div>

        <div>
          <label className={labelClass}>Receipt Prefix</label>
          <input
            className={inputClass}
            value={settings.finance.receiptPrefix}
            onChange={(e) =>
              updateSetting("finance", "receiptPrefix", e.target.value)
            }
            required
          />
        </div>
      </div>

      <div>
        <label className={labelClass}>Accepted Payment Methods</label>

        <div className="mt-3 space-y-3">
          {["Cash", "Bank Transfer", "Mobile Banking"].map((method) => (
            <label
              key={method}
              className="flex cursor-pointer items-center gap-3 text-sm text-gray-700"
            >
              <input
                type="checkbox"
                checked={settings.finance.paymentMethods.includes(method)}
                onChange={() => togglePaymentMethod(method)}
                className="h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              {method}
            </label>
          ))}
        </div>
      </div>

      <button
        className={buttonClass}
        type="submit"
        disabled={isSaving || isLoading}
      >
        {isSaving ? "Saving..." : "Save Finance Settings"}
      </button>
    </form>
  )

  const renderUsers = () => <UsersManagement />; (     
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          User Management
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Manage staff accounts and system access.
        </p>
      </div>

      <div className="rounded-lg border border-blue-200 bg-blue-50 p-5">
        <h3 className="font-medium text-blue-900">
          User account management
        </h3>
        <p className="mt-2 text-sm leading-6 text-blue-800">
          User account creation, role assignment, account activation, and
          password management will be connected to the backend separately.
          This page does not create temporary or fake login accounts.
        </p>
      </div>

      <div className="rounded-lg border border-gray-200 p-5">
        <h3 className="font-medium text-gray-900">Supported system roles</h3>
        <ul className="mt-3 space-y-2 text-sm text-gray-600">
          <li>• School Administrator</li>
          <li>• Registrar</li>
          <li>• Teacher</li>
          <li>• Accountant</li>
        </ul>
      </div>
    </div>
  )

  const renderSystemSettings = () => (
    <form onSubmit={saveSettings} className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          System Settings
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Configure language, date format, and notifications.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div>
          <label className={labelClass}>Language</label>
          <select
            className={inputClass}
            value={settings.system.language}
            onChange={(e) =>
              updateSetting("system", "language", e.target.value)
            }
          >
            <option value="English">English</option>
            <option value="Amharic">Amharic</option>
            <option value="Afaan Oromo">Afaan Oromo</option>
          </select>
        </div>

        <div>
          <label className={labelClass}>Date Format</label>
          <select
            className={inputClass}
            value={settings.system.dateFormat}
            onChange={(e) =>
              updateSetting("system", "dateFormat", e.target.value)
            }
          >
            <option value="DD/MM/YYYY">DD/MM/YYYY</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            <option value="YYYY-MM-DD">YYYY-MM-DD</option>
          </select>
        </div>
      </div>

      <div className="space-y-4">
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-gray-200 p-4">
          <div>
            <p className="text-sm font-medium text-gray-900">
              System Notifications
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Enable notifications within the application.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.system.notifications}
            onChange={(e) =>
              updateSetting("system", "notifications", e.target.checked)
            }
            className="h-4 w-4 rounded border-gray-300 text-blue-600"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-gray-200 p-4">
          <div>
            <p className="text-sm font-medium text-gray-900">
              Email Notifications
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Enable email notification preferences.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.system.emailNotifications}
            onChange={(e) =>
              updateSetting(
                "system",
                "emailNotifications",
                e.target.checked
              )
            }
            className="h-4 w-4 rounded border-gray-300 text-blue-600"
          />
        </label>
      </div>

      <button
        className={buttonClass}
        type="submit"
        disabled={isSaving || isLoading}
      >
        {isSaving ? "Saving..." : "Save System Settings"}
      </button>
    </form>
  )

  const renderActiveTab = () => {
    switch (activeTab) {
      case "school":
        return renderSchoolProfile()
      case "academic":
        return renderAcademicSettings()
      case "finance":
        return renderFinanceSettings()
      case "users":
        return renderUsers()
      case "system":
        return renderSystemSettings()
      default:
        return null
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="mt-1 text-sm text-gray-500">
          Manage school information and system configuration.
        </p>
      </div>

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

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap gap-1 border-b border-gray-200 px-4 pt-3">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id)
                setMessage("")
                setError("")
              }}
              className={`border-b-2 px-4 py-3 text-sm font-medium transition ${
                activeTab === tab.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-5 md:p-7">
          {isLoading ? (
            <div className="py-12 text-center text-sm text-gray-500">
              Loading settings...
            </div>
          ) : (
            renderActiveTab()
          )}
        </div>
      </div>
    </div>
  )
}
