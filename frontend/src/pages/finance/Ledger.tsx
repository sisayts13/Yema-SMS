import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { api, downloadCsv, money, todayString, currentYear } from '../../api'
import { Card, Notice, PageHeader, Stat, Table, btnGhost, inputClass } from '../../components/ui'

interface Entry { date: string; type: string; ref: string; description: string; moneyIn: number; moneyOut: number; balance: number }

export default function Ledger() {
  const year = currentYear()
  const [from, setFrom] = useState(`${year}-01-01`)
  const [to, setTo] = useState(todayString())
  const [type, setType] = useState('All')
  const [entries, setEntries] = useState<Entry[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ entries?: Entry[] }>(`/api/accounting/ledger?from=${from}&to=${to}`).then((result) => {
      if (!active) return
      if (result.ok) { setEntries(result.data.entries ?? []); setError('') } else setError(result.message)
    })

    return () => { active = false }
  }, [from, to])

  const shown = type === 'All' ? entries : entries.filter((e) => e.type === type)
  const totalIn = shown.reduce((s, e) => s + e.moneyIn, 0)
  const totalOut = shown.reduce((s, e) => s + e.moneyOut, 0)

  return (
    <>
      <PageHeader
        title="Ledger"
        subtitle="Every fee payment, other income and approved expense in date order, with a running balance."
        actions={
          <button type="button" className={btnGhost} onClick={() => downloadCsv(`ledger-${from}-${to}.csv`, [
            ['Date', 'Type', 'Reference', 'Description', 'In', 'Out', 'Balance'],
            ...shown.map((e) => [e.date, e.type, e.ref, e.description, e.moneyIn, e.moneyOut, e.balance]),
          ])}>
            <Download size={16} /> Export CSV
          </button>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="Money in" value={money(totalIn)} tone="green" />
        <Stat label="Money out" value={money(totalOut)} tone="red" />
        <Stat label="Net" value={money(totalIn - totalOut)} />
      </div>

      <Card>
        {error && <Notice>{error}</Notice>}
        <div className="mb-4 flex flex-wrap gap-3">
          <input className={`${inputClass} w-40`} type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input className={`${inputClass} w-40`} type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
          <select className={`${inputClass} w-44`} aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            {['All', 'Fee payment', 'Other income', 'Expense'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <Table headers={['Date', 'Type', 'Reference', 'Description', { label: 'In', right: true }, { label: 'Out', right: true }, { label: 'Balance', right: true }]} empty={shown.length === 0 ? 'No entries in this period.' : undefined}>
          {shown.map((e, index) => (
            <tr key={`${e.ref}-${index}`}>
              <td className="px-3 py-3">{e.date}</td>
              <td className="px-3 py-3">{e.type}</td>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{e.ref}</td>
              <td className="px-3 py-3">{e.description}</td>
              <td className="px-3 py-3 text-right text-emerald-700">{e.moneyIn ? money(e.moneyIn) : ''}</td>
              <td className="px-3 py-3 text-right text-[#c70036]">{e.moneyOut ? money(e.moneyOut) : ''}</td>
              <td className="px-3 py-3 text-right font-bold">{money(e.balance)}</td>
            </tr>
          ))}
        </Table>
        {type !== 'All' && <p className="mt-3 text-xs text-slate-500">The balance column is the running total of all entries, not only the filtered ones.</p>}
      </Card>
    </>
  )
}
