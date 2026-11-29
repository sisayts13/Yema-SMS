import { useEffect, useState } from 'react'
import { api } from '../api'
import { Card, Notice, PageHeader, Table, inputClass } from '../components/ui'

interface Entry { id: string; username: string; action: string; entity: string; entityId: string; details: Record<string, unknown>; when: string }

export default function Audit() {
  const [items, setItems] = useState<Entry[]>([])
  const [entities, setEntities] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [entity, setEntity] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    const timer = window.setTimeout(() => {
      api<{ items?: Entry[]; entities?: string[] }>(`/api/audit?q=${encodeURIComponent(q)}&entity=${encodeURIComponent(entity)}`).then((r) => {
        if (!active) return
        if (r.ok) { setItems(r.data.items ?? []); setEntities(r.data.entities ?? []); setError('') } else setError(r.message)
      })
    }, 250)

    return () => { active = false; window.clearTimeout(timer) }
  }, [q, entity])

  return (
    <>
      <PageHeader title="Audit Log" subtitle="Who created, changed, approved or deleted records in the business modules. Only the school administrator sees this page." />
      <Card>
        {error && <Notice>{error}</Notice>}
        <div className="mb-4 flex flex-wrap gap-3">
          <input className={`${inputClass} w-64`} placeholder="Search user, record or detail" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={`${inputClass} w-52`} aria-label="Record type" value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="">All record types</option>
            {entities.map((e) => <option key={e}>{e}</option>)}
          </select>
        </div>
        <Table headers={['When', 'User', 'Action', 'Record', 'Details']} empty={items.length === 0 ? 'Nothing logged yet.' : undefined}>
          {items.map((i) => (
            <tr key={i.id}>
              <td className="whitespace-nowrap px-3 py-3">{i.when}</td>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{i.username || '—'}</td>
              <td className="px-3 py-3">{i.action}</td>
              <td className="px-3 py-3">{i.entity} <span className="text-xs text-slate-500">{i.entityId}</span></td>
              <td className="max-w-md truncate px-3 py-3 text-xs text-slate-500" title={JSON.stringify(i.details)}>{JSON.stringify(i.details)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}
