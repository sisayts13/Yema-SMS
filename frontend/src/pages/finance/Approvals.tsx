import { useCallback, useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { api, money } from '../../api'
import { Card, Notice, PageHeader, Table, btnDanger, btnPrimary } from '../../components/ui'

interface Item { id: string; ref: string; description: string; amount: number; date: string; requestedBy: string }
interface Queue { expenses: Item[]; purchaseOrders: Item[]; leave: Item[]; journals: Item[]; reversals: Item[]; discounts: Item[] }

// Each queue is decided through its own endpoint, so the server applies the right rules.
const ENDPOINT: Record<string, (id: string) => string> = {
  expense: (id) => `/api/accounting/approvals/${id}`,
  'purchase-order': (id) => `/api/accounting/approvals/${id}`,
  leave: (id) => `/api/accounting/approvals/${id}`,
  journal: (id) => `/api/gl/journals/${id}/decision`,
  reversal: (id) => `/api/payment-control/reversals/${id}/decision`,
  discount: (id) => `/api/payment-control/discounts/${id}/decision`,
}

export default function Approvals() {
  const [queue, setQueue] = useState<Queue>({ expenses: [], purchaseOrders: [], leave: [], journals: [], reversals: [], discounts: [] })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    api<Queue>('/api/accounting/approvals').then((result) => {
      if (!active) return
      if (result.ok) {
        setQueue({
          expenses: result.data.expenses ?? [],
          purchaseOrders: result.data.purchaseOrders ?? [],
          leave: result.data.leave ?? [],
          journals: result.data.journals ?? [],
          reversals: result.data.reversals ?? [],
          discounts: result.data.discounts ?? [],
        })
      } else setError(result.message)
    })

    return () => { active = false }
  }, [refresh])

  async function decide(kind: string, id: string, decision: 'Approved' | 'Rejected') {
    const body = kind === 'journal' || kind === 'reversal' || kind === 'discount' ? { decision } : { kind, decision }
    const result = await api(ENDPOINT[kind](id), { method: 'POST', body })

    if (!result.ok) { setError(result.message); return }

    setError('')
    setNotice(`${decision}.`)
    window.dispatchEvent(new Event('yema:approvals-changed'))
    reload()
  }

  const section = (title: string, kind: string, items: Item[], unit: string) => (
    <Card title={title} subtitle={`${items.length} waiting`} className="mb-6">
      <Table
        headers={['Reference', 'Description', 'Date', { label: unit, right: true }, 'Requested by', { label: '', right: true }]}
        empty={items.length === 0 ? 'Nothing is waiting.' : undefined}
      >
        {items.map((item) => (
          <tr key={item.id}>
            <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{item.ref}</td>
            <td className="px-3 py-3">{item.description}</td>
            <td className="px-3 py-3">{item.date}</td>
            <td className="px-3 py-3 text-right font-bold">{kind === 'leave' ? `${item.amount} days` : kind === 'discount' ? item.amount : money(item.amount)}</td>
            <td className="px-3 py-3">{item.requestedBy || '—'}</td>
            <td className="whitespace-nowrap px-3 py-3 text-right">
              <button type="button" className={`${btnPrimary} !px-3 !py-1.5`} onClick={() => decide(kind, item.id, 'Approved')}><Check size={14} /> Approve</button>{' '}
              <button type="button" className={btnDanger} onClick={() => decide(kind, item.id, 'Rejected')}><X size={14} /> Reject</button>
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  )

  return (
    <>
      <PageHeader
        title="Approvals"
        subtitle="Expenses, purchase orders, leave, accountant journal entries, reversals, refunds and discounts wait here for the school administrator. Fee and other income never need approval."
      />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      {section('Expenses', 'expense', queue.expenses, 'Amount')}
      {section('Purchase orders', 'purchase-order', queue.purchaseOrders, 'Total')}
      {section('Leave requests', 'leave', queue.leave, 'Length')}
      {section('Journal entries (vouchers)', 'journal', queue.journals, 'Amount')}
      {section('Reversals and refunds', 'reversal', queue.reversals, 'Amount')}
      {section('Discounts and waivers', 'discount', queue.discounts, 'Value')}
    </>
  )
}
