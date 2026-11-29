import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus, Printer, Trash2 } from 'lucide-react'
import { api, money, todayString } from '../../api'
import { useCurrentUser } from '../../auth'
import { loadSchool } from '../../documents'
import { esc, letterhead, printDocument } from '../../print'
import { useOptions } from '../../useOptions'
import { Badge, Card, Field, Modal, Notice, PageHeader, Table, btnDanger, btnGhost, btnPrimary, btnSmall, inputClass } from '../../components/ui'

interface Order {
  id: string; poNo: string; supplierName: string; orderDate: string; expectedDate: string | null
  status: string; notes: string; total: number; itemCount: number; createdBy: string | null
}
interface Item { id: string; itemName: string; inventoryItemId: string | null; quantity: number; unitCost: number; total: number }
interface Line { itemName: string; inventoryItemId: string; quantity: string; unitCost: string }

export default function Orders() {
  const user = useCurrentUser()
  const isAdmin = user?.role === 'school_admin'
  const [orders, setOrders] = useState<Order[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [viewing, setViewing] = useState<Order | null>(null)
  const [receiving, setReceiving] = useState<Order | null>(null)
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    api<{ items?: Order[] }>('/api/procurement/orders').then((result) => {
      if (!active) return
      if (result.ok) setOrders(result.data.items ?? []); else setError(result.message)
    })

    return () => { active = false }
  }, [refresh])

  async function act(order: Order, action: 'submit' | 'cancel' | 'delete') {
    if (action !== 'submit' && !window.confirm(`${action === 'cancel' ? 'Cancel' : 'Delete'} ${order.poNo}?`)) return

    const result = action === 'delete'
      ? await api(`/api/procurement/orders/${order.id}`, { method: 'DELETE' })
      : await api(`/api/procurement/orders/${order.id}/${action}`, { method: 'POST' })

    if (!result.ok) { setError(result.message); return }

    setError('')
    setNotice('Done.')
    window.dispatchEvent(new Event('yema:approvals-changed'))
    reload()
  }

  return (
    <>
      <PageHeader
        title="Purchase Orders"
        subtitle="Order goods from suppliers. Orders wait for the administrator's approval, then goods are received into the store and the bill is created."
        actions={<button type="button" className={btnPrimary} onClick={() => setCreating(true)}><Plus size={16} /> New purchase order</button>}
      />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}

      <Card>
        <Table headers={['PO', 'Date', 'Supplier', 'Items', { label: 'Total', right: true }, 'Status', { label: '', right: true }]} empty={orders.length === 0 ? 'No purchase orders yet.' : undefined}>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{o.poNo}</td>
              <td className="px-3 py-3">{o.orderDate}</td>
              <td className="px-3 py-3">{o.supplierName}</td>
              <td className="px-3 py-3">{o.itemCount}</td>
              <td className="px-3 py-3 text-right font-bold">{money(o.total)}</td>
              <td className="px-3 py-3"><Badge>{o.status}</Badge></td>
              <td className="whitespace-nowrap px-3 py-3 text-right">
                <button type="button" className={btnSmall} onClick={() => setViewing(o)}>View</button>
                {(o.status === 'Draft' || o.status === 'Rejected') && <button type="button" className={btnSmall} onClick={() => act(o, 'submit')}>{isAdmin ? 'Approve' : 'Submit'}</button>}
                {o.status === 'Approved' && <button type="button" className={btnSmall} onClick={() => setReceiving(o)}>Receive goods</button>}
                {['Draft', 'Pending', 'Approved'].includes(o.status) && <button type="button" className={btnSmall} onClick={() => act(o, 'cancel')}>Cancel</button>}
                {['Draft', 'Rejected', 'Cancelled'].includes(o.status) && <button type="button" className={`${btnDanger} ml-1 !px-2 !py-1 text-xs`} onClick={() => act(o, 'delete')}><Trash2 size={12} /></button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {creating && <NewOrder isAdmin={isAdmin} onClose={() => setCreating(false)} onDone={(m) => { setCreating(false); setNotice(m); window.dispatchEvent(new Event('yema:approvals-changed')); reload() }} />}
      {viewing && <OrderView order={viewing} onClose={() => setViewing(null)} />}
      {receiving && <Receive order={receiving} onClose={() => setReceiving(null)} onDone={(m) => { setReceiving(null); setNotice(m); reload() }} />}
    </>
  )
}

function NewOrder({ isAdmin, onClose, onDone }: { isAdmin: boolean; onClose: () => void; onDone: (message: string) => void }) {
  const suppliers = useOptions('/api/procurement/suppliers', (r) => ({ value: String(r.id), label: String(r.name) }))
  const stock = useOptions('/api/inventory/items', (r) => ({ value: String(r.id), label: `${r.name} (${r.sku})` }))
  const [supplierId, setSupplierId] = useState('')
  const [orderDate, setOrderDate] = useState(todayString())
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<Line[]>([{ itemName: '', inventoryItemId: '', quantity: '1', unitCost: '' }])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
  const total = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitCost || 0), 0)

  async function save(submit: boolean) {
    setSaving(true)
    setError('')

    const result = await api<{ poNo?: string; status?: string }>('/api/procurement/orders', {
      method: 'POST',
      body: {
        supplierId, orderDate, expectedDate: expectedDate || null, notes, submit,
        items: lines.map((l) => ({ itemName: l.itemName, inventoryItemId: l.inventoryItemId || null, quantity: Number(l.quantity), unitCost: Number(l.unitCost || 0) })),
      },
    })

    setSaving(false)

    if (!result.ok) { setError(result.message || 'Unable to save the order.'); return }

    onDone(`${result.data.poNo} saved as ${result.data.status}.`)
  }

  function submit(event: FormEvent) { event.preventDefault(); void save(true) }

  return (
    <Modal title="New purchase order" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        {suppliers.length === 0 && <Notice tone="info">Add a supplier first in Procurement → Suppliers.</Notice>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Supplier" required><select className={inputClass} required value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="" disabled>Select...</option>{suppliers.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
          <Field label="Order date" required><input className={inputClass} type="date" required value={orderDate} onChange={(e) => setOrderDate(e.target.value)} /></Field>
          <Field label="Expected delivery"><input className={inputClass} type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-700">Items</p>
          {lines.map((line, i) => (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1.4fr_1.2fr_90px_110px_auto]">
              <input className={inputClass} placeholder="Item name" required aria-label="Item name" value={line.itemName} onChange={(e) => setLine(i, { itemName: e.target.value })} />
              <select className={inputClass} aria-label="Stock item" value={line.inventoryItemId} onChange={(e) => {
                const match = stock.find((s) => s.value === e.target.value)
                setLine(i, { inventoryItemId: e.target.value, itemName: line.itemName || (match ? match.label.replace(/ \(.*\)$/, '') : '') })
              }}>
                <option value="">Not in stock list</option>
                {stock.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <input className={inputClass} type="number" min={1} required aria-label="Quantity" placeholder="Qty" value={line.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
              <input className={inputClass} type="number" min={0} step="0.01" required aria-label="Unit cost" placeholder="Unit cost" value={line.unitCost} onChange={(e) => setLine(i, { unitCost: e.target.value })} />
              <button type="button" className={btnDanger} aria-label="Remove item" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, idx) => idx !== i))}><Trash2 size={14} /></button>
            </div>
          ))}
          <button type="button" className={btnGhost} onClick={() => setLines([...lines, { itemName: '', inventoryItemId: '', quantity: '1', unitCost: '' }])}><Plus size={14} /> Add item</button>
        </div>

        <Field label="Notes"><input className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-lg font-extrabold text-[#0b1f3d]">Total {money(total)}</p>
          <div className="flex gap-2">
            <button type="button" className={btnGhost} disabled={saving} onClick={() => void save(false)}>Save as draft</button>
            <button type="submit" className={btnPrimary} disabled={saving}>{isAdmin ? 'Create and approve' : 'Submit for approval'}</button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

function OrderView({ order, onClose }: { order: Order; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>([])

  useEffect(() => {
    let active = true

    api<{ items?: Item[] }>(`/api/procurement/orders/${order.id}`).then((r) => { if (active && r.ok) setItems(r.data.items ?? []) })

    return () => { active = false }
  }, [order.id])

  async function print() {
    const school = await loadSchool()

    printDocument(`Purchase order ${order.poNo}`, `${letterhead(school.name, 'Purchase order')}
      <div class="row"><span class="muted">PO no.</span><strong>${esc(order.poNo)}</strong></div>
      <div class="row"><span class="muted">Supplier</span><strong>${esc(order.supplierName)}</strong></div>
      <div class="row"><span class="muted">Date</span><strong>${esc(order.orderDate)}</strong></div>
      <table><tr><th>Item</th><th class="n">Qty</th><th class="n">Unit cost</th><th class="n">Total</th></tr>
      ${items.map((i) => `<tr><td>${esc(i.itemName)}</td><td class="n">${i.quantity}</td><td class="n">${esc(money(i.unitCost, school.currency))}</td><td class="n">${esc(money(i.total, school.currency))}</td></tr>`).join('')}</table>
      <div class="row total"><span>Total</span><span>${esc(money(order.total, school.currency))}</span></div>
      <p class="muted">${esc(order.notes)}</p>
      <div class="sign"><div>Prepared by</div><div>Approved by</div><div>Supplier</div></div>`)
  }

  return (
    <Modal title={`${order.poNo} · ${order.supplierName}`} onClose={onClose} wide>
      <p className="mb-3 text-sm text-slate-600">Status <Badge>{order.status}</Badge> · {order.orderDate}{order.notes ? ` · ${order.notes}` : ''}</p>
      <Table headers={['Item', { label: 'Qty', right: true }, { label: 'Unit cost', right: true }, { label: 'Total', right: true }]}>
        {items.map((i) => (
          <tr key={i.id}><td className="px-3 py-2">{i.itemName}{i.inventoryItemId ? <span className="ml-2 text-xs text-slate-500">in stock list</span> : null}</td><td className="px-3 py-2 text-right">{i.quantity}</td><td className="px-3 py-2 text-right">{money(i.unitCost)}</td><td className="px-3 py-2 text-right font-bold">{money(i.total)}</td></tr>
        ))}
      </Table>
      <div className="mt-4 flex items-center justify-between">
        <p className="text-lg font-extrabold text-[#0b1f3d]">Total {money(order.total)}</p>
        <button type="button" className={btnGhost} onClick={print}><Printer size={16} /> Print</button>
      </div>
    </Modal>
  )
}

function Receive({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: (message: string) => void }) {
  const [receivedDate, setReceivedDate] = useState(todayString())
  const [dueDate, setDueDate] = useState(todayString(30))
  const [supplierRef, setSupplierRef] = useState('')
  const [category, setCategory] = useState('Supplies')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)

    const result = await api<{ billNo?: string }>(`/api/procurement/orders/${order.id}/receive`, { method: 'POST', body: { receivedDate, dueDate, supplierRef, category } })

    setSaving(false)

    if (!result.ok) { setError(result.message || 'Unable to receive the order.'); return }

    onDone(`Goods received. Stock updated${result.data.billNo ? ` and bill ${result.data.billNo} created` : ''}.`)
  }

  return (
    <Modal title={`Receive goods for ${order.poNo}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice>{error}</Notice>}
        <p className="text-sm text-slate-600">Items linked to the stock list are added to inventory. A supplier bill of {money(order.total)} is created.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Received on" required><input className={inputClass} type="date" required value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} /></Field>
          <Field label="Bill due date" required><input className={inputClass} type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          <Field label="Supplier invoice no."><input className={inputClass} value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} /></Field>
          <Field label="Expense category"><select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>{['Supplies', 'Equipment', 'Maintenance', 'Transport', 'Other'].map((c) => <option key={c}>{c}</option>)}</select></Field>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Receive goods'}</button></div>
      </form>
    </Modal>
  )
}
