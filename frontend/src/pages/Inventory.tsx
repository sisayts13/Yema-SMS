import { useEffect, useState, type FormEvent } from 'react'
import { ArrowDownUp } from 'lucide-react'
import { api, money, todayString } from '../api'
import { useCurrentUser } from '../auth'
import ResourceTable, { type FieldDef, type Row } from '../components/ResourceTable'
import { Badge, Card, Field, Modal, Notice, PageHeader, Stat, Table, Tabs, btnGhost, btnPrimary, btnSmall, inputClass } from '../components/ui'

interface Movement { id: string; itemName: string; change: number; reason: string; when: string; by: string | null }

const CATEGORIES = ['Textbooks', 'Uniforms', 'Stationery', 'Furniture', 'Electronics', 'Sports', 'Cleaning', 'Other']

const fields: FieldDef[] = [
  { key: 'sku', label: 'SKU', required: true },
  { key: 'name', label: 'Item', required: true },
  { key: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES },
  { key: 'unit', label: 'Unit', initial: 'pcs' },
  { key: 'reorderLevel', label: 'Reorder at', type: 'number', step: '1', required: true, initial: 0, inTable: false },
  { key: 'unitCost', label: 'Unit cost (ETB)', type: 'number', required: true, initial: 0, right: true },
  { key: 'location', label: 'Location', inTable: false },
  {
    key: 'quantity', label: 'In stock', inForm: false, right: true,
    render: (row) => <span className={row.lowStock ? 'font-bold text-[#c70036]' : 'font-bold'}>{String(row.quantity)} {String(row.unit ?? '')}</span>,
  },
  { key: 'stockValue', label: 'Value', inForm: false, right: true, render: (row) => money(Number(row.stockValue)) },
]

export default function Inventory() {
  const user = useCurrentUser()
  const canWrite = user?.role !== 'teacher'
  const [tab, setTab] = useState<'items' | 'movements'>('items')
  const [items, setItems] = useState<Row[]>([])
  const [adjust, setAdjust] = useState<Row | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [notice, setNotice] = useState('')

  const low = items.filter((item) => item.lowStock)
  const value = items.reduce((sum, item) => sum + Number(item.stockValue ?? 0), 0)

  return (
    <>
      <PageHeader title="Inventory" subtitle="Textbooks, uniforms, stationery, furniture and equipment in the school store." />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Items" value={items.length} />
        <Stat label="Low stock" value={low.length} tone={low.length ? 'red' : 'green'} detail={low.slice(0, 3).map((i) => String(i.name)).join(', ')} />
        <Stat label="Stock value" value={money(value)} tone="gold" />
      </div>

      {!canWrite && <Notice tone="info">You can view the stock. Store staff update it.</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      <Tabs tabs={[{ id: 'items', label: 'Stock items' }, { id: 'movements', label: 'Stock movements' }] as const} value={tab} onChange={setTab} />

      {tab === 'items' ? (
        <ResourceTable
          endpoint="/api/inventory/items"
          title="Stock items"
          singular="Item"
          fields={fields}
          canWrite={canWrite}
          reloadKey={refresh}
          onLoaded={setItems}
          extraColumns={[{ label: 'Status', render: (row) => (row.lowStock ? <Badge>Low</Badge> : <Badge>Active</Badge>) }]}
          rowActions={canWrite ? (row) => (
            <button type="button" className={btnSmall} onClick={() => setAdjust(row)}><ArrowDownUp size={14} className="inline" /> Stock in/out</button>
          ) : undefined}
        />
      ) : (
        <Movements reloadKey={refresh} />
      )}

      {adjust && <Adjust item={adjust} onClose={() => setAdjust(null)} onDone={(m) => { setAdjust(null); setNotice(m); setRefresh((n) => n + 1) }} />}
    </>
  )
}

function Adjust({ item, onClose, onDone }: { item: Row; onClose: () => void; onDone: (message: string) => void }) {
  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)

    const amount = Number(quantity)
    const result = await api<{ quantity?: number }>('/api/inventory/movements', {
      method: 'POST',
      body: { itemId: item.id, change: direction === 'in' ? amount : -amount, reason },
    })

    setSaving(false)

    if (!result.ok) { setError(result.message || 'Unable to save.'); return }

    onDone(`${String(item.name)} now has ${result.data.quantity} in stock.`)
  }

  return (
    <Modal title={`Stock in / out: ${String(item.name)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        <p className="text-sm text-slate-600">Currently {String(item.quantity)} {String(item.unit ?? '')} in stock.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Movement"><select className={inputClass} value={direction} onChange={(e) => setDirection(e.target.value as 'in' | 'out')}><option value="in">Stock in (received / returned)</option><option value="out">Stock out (issued / lost)</option></select></Field>
          <Field label="Quantity" required><input className={inputClass} type="number" min={1} step={1} required value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label="Reason" required><input className={inputClass} required placeholder="For example: issued to Grade 3 teachers" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button></div>
      </form>
    </Modal>
  )
}

function Movements({ reloadKey }: { reloadKey: number }) {
  const [items, setItems] = useState<Movement[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ items?: Movement[] }>('/api/inventory/movements').then((r) => {
      if (!active) return
      if (r.ok) setItems(r.data.items ?? []); else setError(r.message)
    })

    return () => { active = false }
  }, [reloadKey])

  return (
    <Card title="Stock movements" subtitle={`Last ${items.length} movements. ${todayString()}`}>
      {error && <Notice>{error}</Notice>}
      <Table headers={['When', 'Item', { label: 'Change', right: true }, 'Reason', 'By']} empty={items.length === 0 ? 'No movements yet.' : undefined}>
        {items.map((m) => (
          <tr key={m.id}>
            <td className="px-3 py-3">{m.when}</td>
            <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{m.itemName}</td>
            <td className={`px-3 py-3 text-right font-bold ${m.change < 0 ? 'text-[#c70036]' : 'text-emerald-700'}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
            <td className="px-3 py-3">{m.reason}</td>
            <td className="px-3 py-3">{m.by ?? '—'}</td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}
