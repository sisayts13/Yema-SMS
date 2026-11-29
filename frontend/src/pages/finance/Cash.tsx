import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, money, todayString } from '../../api'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { useOptions } from '../../useOptions'
import { Card, Field, Notice, PageHeader, Stat, Table, Tabs, btnPrimary, inputClass } from '../../components/ui'

interface Closing {
  id: string
  date: string
  expectedCash: number
  countedCash: number
  difference: number
  note: string
  closedBy: string | null
}

export default function Cash() {
  const [tab, setTab] = useState<'accounts' | 'transactions' | 'close'>('accounts')
  const [refresh, setRefresh] = useState(0)

  const accounts = useOptions(
    '/api/accounting/cash-accounts',
    (row) => ({ value: String(row.id), label: `${row.name} (${row.accountType})` }),
  )

  const accountFields: FieldDef[] = [
    { key: 'name', label: 'Name', required: true },
    { key: 'accountType', label: 'Type', type: 'select', required: true, options: ['Cash', 'Petty Cash', 'Bank'] },
    { key: 'bankName', label: 'Bank' },
    { key: 'accountNumber', label: 'Account no.' },
    { key: 'openingBalance', label: 'Opening balance', type: 'number', required: true, initial: 0, inTable: false },
    {
      key: 'balance', label: 'Balance', inForm: false, right: true,
      render: (row) => (
        <span className={Number(row.balance) < 0 ? 'font-bold text-[#c70036]' : 'font-bold'}>
          {money(Number(row.balance))}
        </span>
      ),
    },
  ]

  const txnFields: FieldDef[] = [
    { key: 'txnDate', label: 'Date', type: 'date', required: true },
    { key: 'accountId', label: 'Account', type: 'select', required: true, options: accounts, inTable: false },
    { key: 'accountName', label: 'Account', inForm: false },
    { key: 'txnType', label: 'Type', type: 'select', required: true, options: ['Deposit', 'Withdrawal'] },
    { key: 'amount', label: 'Amount (ETB)', type: 'number', required: true, right: true },
    { key: 'description', label: 'Description', required: true },
    { key: 'reference', label: 'Reference' },
  ]

  return (
    <>
      <PageHeader
        title="Cash, Petty Cash & Bank"
        subtitle="The cash box, petty cash and bank accounts, and the daily cash count."
      />

      <Tabs
        tabs={[
          { id: 'accounts', label: 'Accounts' },
          { id: 'transactions', label: 'Transactions' },
          { id: 'close', label: 'Daily cash close' },
        ] as const}
        value={tab}
        onChange={setTab}
      />

      {tab === 'accounts' && (
        <ResourceTable endpoint="/api/accounting/cash-accounts" title="Accounts" singular="Account" fields={accountFields} canWrite reloadKey={refresh} />
      )}
      {tab === 'transactions' && (
        <ResourceTable
          endpoint="/api/accounting/cash-transactions"
          title="Deposits and withdrawals"
          subtitle="Deposits to the bank, petty cash top-ups and petty cash spending."
          singular="Transaction"
          fields={txnFields}
          canWrite
          onChanged={() => setRefresh((n) => n + 1)}
        />
      )}
      {tab === 'close' && <CloseDay />}
    </>
  )
}

function CloseDay() {
  const [date, setDate] = useState(todayString())
  const [preview, setPreview] = useState<{ received: number; spent: number; expected: number } | null>(null)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState<Closing[]>([])
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    Promise.all([
      api<{ received: number; spent: number; expected: number }>(`/api/fee-tools/cash-closings/preview?date=${date}`),
      api<{ items?: Closing[] }>('/api/fee-tools/cash-closings'),
    ]).then(([p, h]) => {
      if (!active) return
      if (p.ok) setPreview(p.data)
      if (h.ok) setHistory(h.data.items ?? [])
    })

    return () => { active = false }
  }, [date, refresh])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')

    const result = await api<{ difference?: number }>('/api/fee-tools/cash-closings', {
      method: 'POST',
      body: { date, countedCash: Number(counted), note },
    })

    if (!result.ok) {
      setError(result.message || 'Unable to close the day.')
      return
    }

    setNotice(`Day closed. Difference: ${money(result.data.difference)}.`)
    setCounted('')
    setNote('')
    reload()
  }

  const difference = preview && counted !== '' ? Number(counted) - preview.expected : null

  return (
    <>
      <Card title="Close the day" subtitle="Count the cash in the box. Expected cash = cash fees and other cash income, minus approved cash expenses.">
        {error && <Notice>{error}</Notice>}
        {notice && <Notice tone="success">{notice}</Notice>}

        <div className="mb-5 grid gap-4 sm:grid-cols-3">
          <Stat label="Cash received" value={money(preview?.received)} tone="green" />
          <Stat label="Cash paid out" value={money(preview?.spent)} tone="red" />
          <Stat label="Expected in the box" value={money(preview?.expected)} />
        </div>

        <form onSubmit={submit} className="grid max-w-3xl gap-4 sm:grid-cols-3">
          <Field label="Date" required><input className={inputClass} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Cash counted" required><input className={inputClass} type="number" step="0.01" min="0" required value={counted} onChange={(e) => setCounted(e.target.value)} /></Field>
          <Field label="Note"><input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="sm:col-span-3 flex flex-wrap items-center gap-4">
            <button type="submit" className={btnPrimary}>Close the day</button>
            {difference !== null && (
              <span className={`text-sm font-bold ${difference === 0 ? 'text-emerald-700' : 'text-[#c70036]'}`}>
                {difference === 0 ? 'Cash matches.' : `Difference: ${money(difference)}`}
              </span>
            )}
          </div>
        </form>
      </Card>

      <Card title="Closed days" className="mt-6">
        <Table
          headers={['Date', { label: 'Expected', right: true }, { label: 'Counted', right: true }, { label: 'Difference', right: true }, 'Note', 'Closed by']}
          empty={history.length === 0 ? 'No days closed yet.' : undefined}
        >
          {history.map((item) => (
            <tr key={item.id}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{item.date}</td>
              <td className="px-3 py-3 text-right">{money(item.expectedCash)}</td>
              <td className="px-3 py-3 text-right">{money(item.countedCash)}</td>
              <td className={`px-3 py-3 text-right font-bold ${item.difference === 0 ? 'text-emerald-700' : 'text-[#c70036]'}`}>{money(item.difference)}</td>
              <td className="px-3 py-3">{item.note || '—'}</td>
              <td className="px-3 py-3">{item.closedBy ?? '—'}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}
