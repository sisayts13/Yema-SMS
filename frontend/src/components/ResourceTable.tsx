import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { api } from '../api'
import {
  Card,
  Field,
  Modal,
  Notice,
  Table,
  btnDanger,
  btnGhost,
  btnPrimary,
  btnSmall,
  inputClass,
} from './ui'

export type Row = Record<string, unknown> & { id: string }

export interface Option {
  value: string
  label: string
}

export interface FieldDef {
  key: string
  label: string
  type?: 'text' | 'number' | 'date' | 'time' | 'select' | 'textarea' | 'checkbox'
  options?: Array<string | Option>
  required?: boolean
  placeholder?: string
  // Value used in the form for a new record.
  initial?: unknown
  // Show a column in the table (default true) and/or a field in the form.
  inTable?: boolean
  inForm?: boolean
  // Custom table cell.
  render?: (row: Row) => ReactNode
  step?: string
  right?: boolean
  // A select whose values are sent to the API as numbers.
  numeric?: boolean
}

interface Props {
  endpoint: string
  title: string
  singular: string
  fields: FieldDef[]
  canWrite: boolean
  subtitle?: string
  searchable?: boolean
  // Extra table columns after the fields (for example a status badge).
  extraColumns?: Array<{ label: string; render: (row: Row) => ReactNode }>
  // Extra buttons for each row.
  rowActions?: (row: Row, reload: () => void) => ReactNode
  canEditRow?: (row: Row) => boolean
  canDeleteRow?: (row: Row) => boolean
  // Content above the table (summary cards, notes).
  header?: (rows: Row[]) => ReactNode
  emptyText?: string
  // Changes how a row is turned into the form values.
  toForm?: (row: Row) => Record<string, unknown>
  noDelete?: boolean
  reloadKey?: number
  onChanged?: () => void
  // Called with the loaded rows (for summary cards on the page).
  onLoaded?: (rows: Row[]) => void
}

const asOptions = (options: Array<string | Option> = []): Option[] =>
  options.map((option) =>
    typeof option === 'string' ? { value: option, label: option } : option,
  )

function cell(row: Row, field: FieldDef): ReactNode {
  if (field.render) return field.render(row)

  const value = row[field.key]

  if (field.type === 'checkbox') return value ? 'Yes' : 'No'

  if (field.type === 'select') {
    const match = asOptions(field.options).find((option) => option.value === String(value ?? ''))

    return match ? match.label : String(value ?? '')
  }

  if (field.type === 'number' && typeof value === 'number') {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
  }

  if (value === null || value === undefined || value === '') return '—'

  return String(value)
}

export default function ResourceTable({
  endpoint,
  title,
  singular,
  fields,
  canWrite,
  subtitle,
  searchable = true,
  extraColumns = [],
  rowActions,
  canEditRow,
  canDeleteRow,
  header,
  emptyText,
  toForm,
  noDelete,
  reloadKey = 0,
  onChanged,
  onLoaded,
}: Props) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [refresh, setRefresh] = useState(0)

  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      const result = await api<{ items?: Row[] }>(endpoint, { signal: controller.signal })

      if (controller.signal.aborted) return

      if (result.ok) {
        setRows(result.data.items ?? [])
        onLoaded?.(result.data.items ?? [])
        setError('')
      } else if (result.message) {
        setError(result.message)
      }

      setLoading(false)
    }

    load()

    return () => controller.abort()
    // onLoaded is intentionally not a dependency; it only reports results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, refresh, reloadKey])

  const tableFields = fields.filter((field) => field.inTable !== false)
  const formFields = fields.filter((field) => field.inForm !== false)

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()

    if (!needle) return rows

    return rows.filter((row) =>
      JSON.stringify(Object.values(row)).toLowerCase().includes(needle),
    )
  }, [rows, query])

  function openForm(row: Row | 'new') {
    const base: Record<string, unknown> = {}

    for (const field of formFields) {
      if (row === 'new') {
        base[field.key] =
          field.initial ??
          (field.type === 'checkbox'
            ? true
            : field.type === 'select'
              ? asOptions(field.options)[0]?.value ?? ''
              : '')
      } else {
        base[field.key] = row[field.key] ?? ''
      }
    }

    setValues(toForm && row !== 'new' ? { ...base, ...toForm(row) } : base)
    setFieldErrors({})
    setFormError('')
    setEditing(row)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    setFieldErrors({})

    const body: Record<string, unknown> = {}

    for (const field of formFields) {
      const raw = values[field.key]

      if (field.type === 'number') {
        body[field.key] = raw === '' || raw === null || raw === undefined ? null : Number(raw)
      } else if (field.type === 'date') {
        body[field.key] = raw === '' ? null : raw
      } else if (field.type === 'select' && field.numeric) {
        body[field.key] = Number(raw)
      } else if (field.type === 'select' && raw === '' && !field.required) {
        body[field.key] = null
      } else {
        body[field.key] = raw
      }
    }

    const isNew = editing === 'new'
    const result = await api(isNew ? endpoint : `${endpoint}/${(editing as Row).id}`, {
      method: isNew ? 'POST' : 'PUT',
      body,
    })

    setSaving(false)

    if (!result.ok) {
      setFormError(result.message || 'Unable to save.')
      setFieldErrors(result.errors ?? {})
      return
    }

    setEditing(null)
    setNotice(`${singular} saved.`)
    reload()
    onChanged?.()
  }

  async function remove(row: Row) {
    if (!window.confirm(`Delete this ${singular.toLowerCase()}? This cannot be undone.`)) return

    const result = await api(`${endpoint}/${row.id}`, { method: 'DELETE' })

    if (!result.ok) {
      setError(result.message || 'Unable to delete.')
      return
    }

    setError('')
    setNotice(`${singular} deleted.`)
    reload()
    onChanged?.()
  }

  return (
    <Card
      title={title}
      subtitle={subtitle}
      actions={
        <>
          {searchable && (
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search..."
                aria-label={`Search ${title}`}
                className={`${inputClass} w-48 pl-9`}
              />
            </div>
          )}
          {canWrite && (
            <button type="button" className={btnPrimary} onClick={() => openForm('new')}>
              <Plus size={16} /> Add {singular}
            </button>
          )}
        </>
      }
    >
      {header?.(rows)}
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading...</p>
      ) : (
        <Table
          headers={[
            ...tableFields.map((field) => ({ label: field.label, right: field.right })),
            ...extraColumns.map((column) => column.label),
            ...(canWrite || rowActions ? [{ label: 'Actions', right: true }] : []),
          ]}
          empty={visible.length === 0 ? emptyText ?? `No ${title.toLowerCase()} yet.` : undefined}
        >
          {visible.map((row) => (
            <tr key={row.id} className="hover:bg-[#f8f9fc]">
              {tableFields.map((field) => (
                <td key={field.key} className={`px-3 py-3 text-slate-700 ${field.right ? 'text-right' : ''}`}>
                  {cell(row, field)}
                </td>
              ))}
              {extraColumns.map((column) => (
                <td key={column.label} className="px-3 py-3 text-slate-700">
                  {column.render(row)}
                </td>
              ))}
              {(canWrite || rowActions) && (
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  {rowActions?.(row, reload)}
                  {canWrite && (canEditRow ? canEditRow(row) : true) && (
                    <button type="button" className={btnSmall} onClick={() => openForm(row)} aria-label="Edit">
                      <Pencil size={14} className="inline" /> Edit
                    </button>
                  )}
                  {canWrite && !noDelete && (canDeleteRow ? canDeleteRow(row) : true) && (
                    <button type="button" className={`${btnDanger} ml-1 !px-2.5 !py-1 text-xs`} onClick={() => remove(row)} aria-label="Delete">
                      <Trash2 size={14} /> Delete
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}

      {editing && (
        <Modal
          title={editing === 'new' ? `Add ${singular}` : `Edit ${singular}`}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={save} className="space-y-4">
            {formError && <Notice>{formError}</Notice>}

            <div className="grid gap-4 sm:grid-cols-2">
              {formFields.map((field) => {
                const type = field.type ?? 'text'
                const error = fieldErrors[field.key]?.[0]
                const wide = type === 'textarea'

                return (
                  <div key={field.key} className={wide ? 'sm:col-span-2' : ''}>
                    <Field label={field.label} required={field.required} error={error}>
                      {type === 'select' ? (
                        <select
                          className={inputClass}
                          value={String(values[field.key] ?? '')}
                          required={field.required}
                          onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
                        >
                          {!field.required && <option value="">None</option>}
                          {field.required && <option value="" disabled>Select...</option>}
                          {asOptions(field.options).map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : type === 'textarea' ? (
                        <textarea
                          className={inputClass}
                          rows={4}
                          value={String(values[field.key] ?? '')}
                          required={field.required}
                          placeholder={field.placeholder}
                          onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
                        />
                      ) : type === 'checkbox' ? (
                        <input
                          type="checkbox"
                          className="h-5 w-5 rounded border-slate-300 accent-[#0b1f3d]"
                          checked={Boolean(values[field.key])}
                          onChange={(event) => setValues({ ...values, [field.key]: event.target.checked })}
                        />
                      ) : (
                        <input
                          className={inputClass}
                          type={type}
                          step={type === 'number' ? field.step ?? '0.01' : undefined}
                          value={String(values[field.key] ?? '')}
                          required={field.required}
                          placeholder={field.placeholder}
                          onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
                        />
                      )}
                    </Field>
                  </div>
                )
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={btnGhost} onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className={btnPrimary} disabled={saving}>
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  )
}
