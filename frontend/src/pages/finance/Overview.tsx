import { useEffect, useState } from 'react'
import { api, money } from '../../api'
import { Card, Notice, PageHeader, Table } from '../../components/ui'

interface Dashboard {
  billed: number
  collected: number
  outstanding: number
  discounts: number
  collectionRate: number
  totalIncome: number
  totalExpenditure: number
  cashAndBank: number
  balances: Array<{ code: string; name: string; balance: number }>
  monthly: Array<{ month: string; income: number; expense: number }>
  outstandingByGrade: Array<{ grade: string; outstanding: number; students: number }>
  recent: Array<{ entryNo: string; date: string; description: string; amount: number }>
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#0b1f3d]">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

export default function Overview() {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<Dashboard>('/api/finance-reports/dashboard').then((result) => {
      if (!active) return
      if (result.ok) setData(result.data)
      else setError(result.message)
    })

    return () => { active = false }
  }, [])

  return (
    <>
      <PageHeader title="Finance Overview" subtitle="Live figures from fees, income, expenses and the ledger." />
      {error && <Notice>{error}</Notice>}
      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile label="Total fees billed" value={money(data.billed)} hint={`Discounts ${money(data.discounts)}`} />
            <Tile label="Fees collected" value={money(data.collected)} hint={`Collection rate ${data.collectionRate}%`} />
            <Tile label="Outstanding fees" value={money(data.outstanding)} />
            <Tile label="Cash and bank" value={money(data.cashAndBank)} hint="Cash, petty cash, bank and mobile banking" />
            <Tile label="Total school income" value={money(data.totalIncome)} />
            <Tile label="Total expenditure" value={money(data.totalExpenditure)} />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card title="Monthly income and expenditure" subtitle="Last 12 months">
              <Table headers={['Month', { label: 'Income', right: true }, { label: 'Expenditure', right: true }]} empty={data.monthly.length === 0 ? 'No activity yet.' : undefined}>
                {data.monthly.map((m) => (
                  <tr key={m.month}>
                    <td className="px-3 py-2 font-semibold">{m.month}</td>
                    <td className="px-3 py-2 text-right">{money(m.income)}</td>
                    <td className="px-3 py-2 text-right">{money(m.expense)}</td>
                  </tr>
                ))}
              </Table>
            </Card>

            <Card title="Top outstanding balances by grade">
              <Table headers={['Grade', 'Students', { label: 'Outstanding', right: true }]} empty={data.outstandingByGrade.length === 0 ? 'Nothing outstanding.' : undefined}>
                {data.outstandingByGrade.map((g) => (
                  <tr key={g.grade}>
                    <td className="px-3 py-2 font-semibold">{g.grade}</td>
                    <td className="px-3 py-2">{g.students}</td>
                    <td className="px-3 py-2 text-right">{money(g.outstanding)}</td>
                  </tr>
                ))}
              </Table>
            </Card>

            <Card title="Cash and bank balances">
              <Table headers={['Code', 'Account', { label: 'Balance', right: true }]}>
                {data.balances.map((b) => (
                  <tr key={b.code}>
                    <td className="px-3 py-2">{b.code}</td>
                    <td className="px-3 py-2">{b.name}</td>
                    <td className="px-3 py-2 text-right">{money(b.balance)}</td>
                  </tr>
                ))}
              </Table>
            </Card>

            <Card title="Recent financial transactions">
              <Table headers={['Entry', 'Date', 'Description', { label: 'Amount', right: true }]} empty={data.recent.length === 0 ? 'No transactions yet.' : undefined}>
                {data.recent.map((r) => (
                  <tr key={r.entryNo}>
                    <td className="px-3 py-2 font-semibold">{r.entryNo}</td>
                    <td className="px-3 py-2">{r.date}</td>
                    <td className="px-3 py-2">{r.description}</td>
                    <td className="px-3 py-2 text-right">{money(r.amount)}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
        </>
      )}
    </>
  )
}
