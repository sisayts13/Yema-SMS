import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, money, todayString } from '../../api'
import { Badge, Card, Field, Notice, PageHeader, Table, Tabs, btnPrimary, btnSmall, inputClass } from '../../components/ui'

type Tab = 'accounts' | 'journals' | 'trial' | 'balance' | 'periods' | 'bank'

interface Account { id: string; code: string; name: string; type: string; description: string; isBank: boolean; isSystem: boolean; active: boolean; net: number }
const TYPES = ['Asset', 'Liability', 'Equity', 'Income', 'Expense']

export default function GeneralLedger() {
  const [tab, setTab] = useState<Tab>('accounts')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)

  const done = useCallback((message: string) => { setError(''); setNotice(message); setRefresh((n) => n + 1) }, [])
  const fail = useCallback((message: string) => { setNotice(''); setError(message) }, [])

  return (
    <>
      <PageHeader title="General Ledger" subtitle="The chart of accounts, journal entries, trial balance, balance sheet, fiscal periods and bank reconciliation. Fee and cash transactions post here automatically." />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'accounts', label: 'Chart of accounts' },
          { id: 'journals', label: 'Journal entries' },
          { id: 'trial', label: 'Trial balance' },
          { id: 'balance', label: 'Balance sheet' },
          { id: 'periods', label: 'Fiscal periods' },
          { id: 'bank', label: 'Bank reconciliation' },
        ]}
      />
      {tab === 'accounts' && <Accounts key={refresh} onDone={done} onError={fail} />}
      {tab === 'journals' && <Journals key={refresh} onDone={done} onError={fail} />}
      {tab === 'trial' && <TrialBalance />}
      {tab === 'balance' && <BalanceSheet />}
      {tab === 'periods' && <Periods key={refresh} onDone={done} onError={fail} />}
      {tab === 'bank' && <BankRecon key={refresh} onDone={done} onError={fail} />}
    </>
  )
}

type Feedback = { onDone: (m: string) => void; onError: (m: string) => void }

function useAccounts(refreshKey?: number) {
  const [accounts, setAccounts] = useState<Account[]>([])
  useEffect(() => {
    let active = true
    api<{ accounts: Account[] }>('/api/gl/accounts').then((r) => { if (active && r.ok) setAccounts(r.data.accounts ?? []) })
    return () => { active = false }
  }, [refreshKey])
  return accounts
}

function Accounts({ onDone, onError }: Feedback) {
  const accounts = useAccounts()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState('Asset')
  const [isBank, setIsBank] = useState(false)
  const [viewing, setViewing] = useState<Account | null>(null)

  async function create(event: FormEvent) {
    event.preventDefault()
    const r = await api('/api/gl/accounts', { method: 'POST', body: { code, name, type, description: '', isBank } })
    if (!r.ok) return onError(r.message)
    setCode(''); setName(''); setIsBank(false)
    onDone('Account created.')
  }

  async function toggle(a: Account) {
    const r = await api(`/api/gl/accounts/${a.id}`, { method: 'PUT', body: { name: a.name, description: a.description, active: !a.active } })
    if (!r.ok) return onError(r.message)
    onDone(a.active ? 'Account deactivated.' : 'Account activated.')
  }

  return (
    <>
      <Card title="New account" subtitle="System accounts used by fees and cash cannot be deleted or deactivated." className="mb-6">
        <form onSubmit={create} className="grid grid-cols-1 gap-4 md:grid-cols-5">
          <Field label="Code" required><input className={inputClass} required value={code} onChange={(e) => setCode(e.target.value)} placeholder="4120" /></Field>
          <Field label="Name" required><input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Type" required>
            <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={isBank} onChange={(e) => setIsBank(e.target.checked)} /> Bank or mobile money</label>
          <div className="flex items-end justify-end"><button type="submit" className={btnPrimary}>Add account</button></div>
        </form>
      </Card>

      <Card title="Chart of accounts">
        <Table headers={['Code', 'Name', 'Type', { label: 'Balance', right: true }, 'Status', '']} empty={accounts.length === 0 ? 'No accounts.' : undefined}>
          {accounts.map((a) => (
            <tr key={a.id}>
              <td className="px-3 py-2 font-semibold">{a.code}</td>
              <td className="px-3 py-2">{a.name}{a.isSystem && <span className="ml-2 text-xs text-slate-400">system</span>}</td>
              <td className="px-3 py-2">{a.type}</td>
              <td className="px-3 py-2 text-right">{money(['Income', 'Liability', 'Equity'].includes(a.type) ? -a.net : a.net)}</td>
              <td className="px-3 py-2"><Badge>{a.active ? 'Active' : 'Inactive'}</Badge></td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                <button type="button" className={btnSmall} onClick={() => setViewing(a)}>Ledger</button>
                {!a.isSystem && <button type="button" className={btnSmall} onClick={() => toggle(a)}>{a.active ? 'Deactivate' : 'Activate'}</button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {viewing && <AccountLedger account={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function AccountLedger({ account, onClose }: { account: Account; onClose: () => void }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState<{ openingBalance: number; rows: Array<{ date: string; entryNo: string; description: string; debit: number; credit: number; balance: number }> } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    api<typeof data & object>(`/api/gl/accounts/${account.id}/ledger?${qs}`).then((r) => {
      if (!active) return
      if (r.ok) { setData(r.data); setError('') } else setError(r.message)
    })
    return () => { active = false }
  }, [account.id, from, to])

  return (
    <Card title={`Ledger: ${account.code} ${account.name}`} className="mt-6" actions={<button type="button" className={btnSmall} onClick={onClose}>Close</button>}>
      <div className="mb-4 flex flex-wrap gap-3">
        <input className={`${inputClass} w-44`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <input className={`${inputClass} w-44`} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
      </div>
      {error && <Notice>{error}</Notice>}
      <Table headers={['Date', 'Entry', 'Description', { label: 'Debit', right: true }, { label: 'Credit', right: true }, { label: 'Balance', right: true }]}>
        {data && (
          <tr className="bg-slate-50"><td className="px-3 py-2" colSpan={5}>Opening balance</td><td className="px-3 py-2 text-right">{money(data.openingBalance)}</td></tr>
        )}
        {data?.rows.map((r, i) => (
          <tr key={`${r.entryNo}-${i}`}>
            <td className="px-3 py-2">{r.date}</td><td className="px-3 py-2">{r.entryNo}</td><td className="px-3 py-2">{r.description}</td>
            <td className="px-3 py-2 text-right">{r.debit ? money(r.debit) : ''}</td><td className="px-3 py-2 text-right">{r.credit ? money(r.credit) : ''}</td>
            <td className="px-3 py-2 text-right">{money(r.balance)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function Journals({ onDone, onError }: Feedback) {
  const [rows, setRows] = useState<Array<{ id: string; entryNo: string; date: string; description: string; kind: string; status: string; total: number; createdBy: string | null }>>([])
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState<{ entry: Record<string, unknown>; lines: Array<{ accountCode: string; accountName: string; debit: number; credit: number; memo: string }> } | null>(null)
  const accounts = useAccounts()

  useEffect(() => {
    let active = true
    const qs = new URLSearchParams()
    if (status) qs.set('status', status)
    if (q.trim()) qs.set('q', q.trim())
    api<{ journals: typeof rows }>(`/api/gl/journals?${qs}`).then((r) => { if (active && r.ok) setRows(r.data.journals ?? []) })
    return () => { active = false }
  }, [status, q])

  async function view(id: string) {
    const r = await api<{ entry: Record<string, unknown>; lines: Array<{ accountCode: string; accountName: string; debit: number; credit: number; memo: string }> }>(`/api/gl/journals/${id}`)
    if (!r.ok) return onError(r.message)
    setDetail(r.data)
  }

  async function decide(id: string, decision: 'Approved' | 'Rejected') {
    const r = await api(`/api/gl/journals/${id}/decision`, { method: 'POST', body: { decision } })
    if (!r.ok) return onError(r.message)
    onDone(`Entry ${decision.toLowerCase()}.`)
  }

  async function reverse(id: string) {
    const r = await api(`/api/gl/journals/${id}/reverse`, { method: 'POST', body: {} })
    if (!r.ok) return onError(r.message)
    onDone('Entry reversed with a new reversal entry.')
  }

  return (
    <>
      <VoucherForm accounts={accounts} onDone={onDone} onError={onError} />
      <Card title="Journal entries" className="mt-6" actions={
        <div className="flex flex-wrap gap-2">
          <input className={`${inputClass} w-48`} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={`${inputClass} w-40`} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option>Pending</option><option>Posted</option><option>Reversed</option><option>Rejected</option>
          </select>
        </div>
      }>
        <Table headers={['Entry', 'Date', 'Description', 'Kind', 'Status', { label: 'Amount', right: true }, 'By', '']} empty={rows.length === 0 ? 'No entries.' : undefined}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-3 py-2 font-semibold">{r.entryNo}</td><td className="px-3 py-2">{r.date}</td><td className="px-3 py-2">{r.description}</td>
              <td className="px-3 py-2">{r.kind}</td><td className="px-3 py-2"><Badge>{r.status}</Badge></td>
              <td className="px-3 py-2 text-right">{money(r.total)}</td><td className="px-3 py-2">{r.createdBy ?? '—'}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right">
                <button type="button" className={btnSmall} onClick={() => view(r.id)}>View</button>
                {r.status === 'Pending' && <><button type="button" className={btnSmall} onClick={() => decide(r.id, 'Approved')}>Post</button><button type="button" className={btnSmall} onClick={() => decide(r.id, 'Rejected')}>Reject</button></>}
                {r.status === 'Posted' && r.kind !== 'Reversal' && <button type="button" className={btnSmall} onClick={() => reverse(r.id)}>Reverse</button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {detail && (
        <Card title={`Entry ${String(detail.entry.entry_no ?? detail.entry.entryNo ?? '')}`} className="mt-6" actions={<button type="button" className={btnSmall} onClick={() => setDetail(null)}>Close</button>}>
          <Table headers={['Account', 'Memo', { label: 'Debit', right: true }, { label: 'Credit', right: true }]}>
            {detail.lines.map((l, i) => (
              <tr key={i}><td className="px-3 py-2">{l.accountCode} {l.accountName}</td><td className="px-3 py-2">{l.memo}</td>
                <td className="px-3 py-2 text-right">{l.debit ? money(l.debit) : ''}</td><td className="px-3 py-2 text-right">{l.credit ? money(l.credit) : ''}</td></tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  )
}

function VoucherForm({ accounts, onDone, onError }: Feedback & { accounts: Account[] }) {
  const [date, setDate] = useState(todayString())
  const [description, setDescription] = useState('')
  const [lines, setLines] = useState([
    { accountId: '', debit: '', credit: '', memo: '' },
    { accountId: '', debit: '', credit: '', memo: '' },
  ])
  const [busy, setBusy] = useState(false)

  const debit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0)
  const credit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0)
  const balanced = Math.abs(debit - credit) < 0.005 && debit > 0

  function update(i: number, patch: Partial<(typeof lines)[number]>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const body = {
      date, description: description.trim(),
      lines: lines.filter((l) => l.accountId).map((l) => ({ accountId: l.accountId, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, memo: l.memo })),
    }
    const r = await api<{ status: string }>('/api/gl/journals', { method: 'POST', body })
    setBusy(false)
    if (!r.ok) return onError(r.message)
    setDescription('')
    setLines([{ accountId: '', debit: '', credit: '', memo: '' }, { accountId: '', debit: '', credit: '', memo: '' }])
    onDone(r.data.status === 'Pending' ? 'Voucher sent to the school administrator for posting.' : 'Voucher posted.')
  }

  return (
    <Card title="New manual voucher" subtitle="Debits must equal credits. Accountants create vouchers for approval; the administrator posts them.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="Date" required><input className={inputClass} type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Description" required><input className={inputClass} required minLength={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="px-2 py-2">Account</th><th className="px-2 py-2">Memo</th><th className="px-2 py-2 text-right">Debit</th><th className="px-2 py-2 text-right">Credit</th></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="px-2 py-1"><select className={inputClass} value={l.accountId} onChange={(e) => update(i, { accountId: e.target.value })}><option value="">Choose</option>{accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></td>
                  <td className="px-2 py-1"><input className={inputClass} value={l.memo} onChange={(e) => update(i, { memo: e.target.value })} /></td>
                  <td className="px-2 py-1"><input className={`${inputClass} text-right`} type="number" min={0} step="0.01" value={l.debit} onChange={(e) => update(i, { debit: e.target.value, credit: '' })} /></td>
                  <td className="px-2 py-1"><input className={`${inputClass} text-right`} type="number" min={0} step="0.01" value={l.credit} onChange={(e) => update(i, { credit: e.target.value, debit: '' })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button type="button" className={btnSmall} onClick={() => setLines((p) => [...p, { accountId: '', debit: '', credit: '', memo: '' }])}>Add line</button>
          </div>
          <div className="text-sm">
            <span className="mr-4">Debits {money(debit)}</span><span className="mr-4">Credits {money(credit)}</span>
            <Badge>{balanced ? 'Balanced' : 'Not balanced'}</Badge>
          </div>
          <button type="submit" className={btnPrimary} disabled={busy || !balanced || !description.trim()}>Save voucher</button>
        </div>
      </form>
    </Card>
  )
}

function TrialBalance() {
  const [asOf, setAsOf] = useState('')
  const [data, setData] = useState<{ rows: Array<{ code: string; name: string; type: string; debitBalance: number; creditBalance: number }>; totalDebit: number; totalCredit: number; balanced: boolean } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api<NonNullable<typeof data>>(`/api/gl/trial-balance${asOf ? `?asOf=${asOf}` : ''}`).then((r) => {
      if (!active) return
      if (r.ok) { setData(r.data); setError('') } else setError(r.message)
    })
    return () => { active = false }
  }, [asOf])

  return (
    <Card title="Trial balance" subtitle={data ? (data.balanced ? 'Debits equal credits.' : 'Debits do not equal credits. Contact support.') : undefined} actions={<input className={`${inputClass} w-44`} type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As of" />}>
      {error && <Notice>{error}</Notice>}
      <Table headers={['Code', 'Account', 'Type', { label: 'Debit', right: true }, { label: 'Credit', right: true }]} empty={data?.rows.length === 0 ? 'No posted entries yet.' : undefined}>
        {data?.rows.map((r) => (
          <tr key={r.code}><td className="px-3 py-2">{r.code}</td><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2">{r.type}</td>
            <td className="px-3 py-2 text-right">{r.debitBalance ? money(r.debitBalance) : ''}</td><td className="px-3 py-2 text-right">{r.creditBalance ? money(r.creditBalance) : ''}</td></tr>
        ))}
        {data && <tr className="font-bold"><td className="px-3 py-2" colSpan={3}>Totals</td><td className="px-3 py-2 text-right">{money(data.totalDebit)}</td><td className="px-3 py-2 text-right">{money(data.totalCredit)}</td></tr>}
      </Table>
    </Card>
  )
}

function BalanceSheet() {
  const [asOf, setAsOf] = useState('')
  const [data, setData] = useState<{ assets: Array<{ code: string; name: string; amount: number }>; liabilities: Array<{ code: string; name: string; amount: number }>; equity: Array<{ code: string; name: string; amount: number }>; totalAssets: number; totalLiabilities: number; totalEquity: number; balanced: boolean } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api<NonNullable<typeof data>>(`/api/gl/balance-sheet${asOf ? `?asOf=${asOf}` : ''}`).then((r) => {
      if (!active) return
      if (r.ok) { setData(r.data); setError('') } else setError(r.message)
    })
    return () => { active = false }
  }, [asOf])

  const block = (title: string, rows: Array<{ code: string; name: string; amount: number }>, total: number) => (
    <Card title={title}>
      <Table headers={['Code', 'Account', { label: 'Amount', right: true }]}>
        {rows.map((r, i) => <tr key={`${r.code}-${i}`}><td className="px-3 py-2">{r.code}</td><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2 text-right">{money(r.amount)}</td></tr>)}
        <tr className="font-bold"><td className="px-3 py-2" colSpan={2}>Total {title.toLowerCase()}</td><td className="px-3 py-2 text-right">{money(total)}</td></tr>
      </Table>
    </Card>
  )

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        {data && <Badge>{data.balanced ? 'Assets equal liabilities plus equity' : 'Does not balance'}</Badge>}
        <input className={`${inputClass} w-44`} type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As of" />
      </div>
      {error && <Notice>{error}</Notice>}
      {data && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {block('Assets', data.assets, data.totalAssets)}
          <div className="space-y-6">
            {block('Liabilities', data.liabilities, data.totalLiabilities)}
            {block('Equity', data.equity, data.totalEquity)}
          </div>
        </div>
      )}
    </>
  )
}

function Periods({ onDone, onError }: Feedback) {
  const [rows, setRows] = useState<Array<{ id: string; name: string; startDate: string; endDate: string; status: string }>>([])
  const [name, setName] = useState('')
  const [startDate, setStart] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    api<{ periods: typeof rows }>('/api/gl/periods').then((r) => { if (active && r.ok) setRows(r.data.periods ?? []) })
    return () => { active = false }
  }, [refresh])

  async function create(event: FormEvent) {
    event.preventDefault()
    const r = await api('/api/gl/periods', { method: 'POST', body: { name, startDate } })
    if (!r.ok) return onError(r.message)
    setName(''); setStart('')
    setRefresh((n) => n + 1)
    onDone('Fiscal year created with 12 monthly periods.')
  }

  async function setStatus(id: string, status: 'Open' | 'Closed') {
    const r = await api(`/api/gl/periods/${id}/status`, { method: 'POST', body: { status } })
    if (!r.ok) return onError(r.message)
    setRefresh((n) => n + 1)
    onDone(status === 'Closed' ? 'Period closed. Entries in it can no longer change.' : 'Period reopened.')
  }

  return (
    <>
      <Card title="New fiscal year" subtitle="Creates twelve monthly periods. Closed periods refuse new receipts, expenses and journals." className="mb-6">
        <form onSubmit={create} className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="Name" required><input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} placeholder="2027" /></Field>
          <Field label="Start date" required><input className={inputClass} type="date" required value={startDate} onChange={(e) => setStart(e.target.value)} /></Field>
          <div className="flex items-end justify-end"><button type="submit" className={btnPrimary}>Create</button></div>
        </form>
      </Card>
      <Card title="Periods">
        <Table headers={['Name', 'From', 'To', 'Status', '']} empty={rows.length === 0 ? 'No periods yet.' : undefined}>
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="px-3 py-2 font-semibold">{p.name}</td><td className="px-3 py-2">{p.startDate}</td><td className="px-3 py-2">{p.endDate}</td>
              <td className="px-3 py-2"><Badge>{p.status}</Badge></td>
              <td className="px-3 py-2 text-right">
                {p.status === 'Open' ? <button type="button" className={btnSmall} onClick={() => setStatus(p.id, 'Closed')}>Close period</button> : <button type="button" className={btnSmall} onClick={() => setStatus(p.id, 'Open')}>Reopen</button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  )
}

interface ReconData {
  clearedBalance: number
  pending: Array<{ id: string; date: string; entryNo: string; description: string; debit: number; credit: number }>
  history: Array<{ id: string; statementDate: string; statementBalance: number; clearedCount: number; reconciledBy: string | null }>
}

function BankRecon({ onDone, onError }: Feedback) {
  const accounts = useAccounts().filter((a) => a.isBank && a.active)
  const [accountId, setAccountId] = useState('')
  const [data, setData] = useState<ReconData | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [statementDate, setDate] = useState(todayString())
  const [statementBalance, setBalance] = useState('')
  const [note, setNote] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    if (!accountId) return
    let active = true
    api<ReconData>(`/api/gl/reconciliation/${accountId}`).then((r) => {
      if (!active) return
      if (r.ok) { setData(r.data); setSelected([]) } else onError(r.message)
    })
    return () => { active = false }
  }, [accountId, refresh, onError])

  const selectedNet = (data?.pending ?? []).filter((p) => selected.includes(p.id)).reduce((s, p) => s + p.debit - p.credit, 0)
  const target = data && statementBalance !== '' ? Number(statementBalance) - data.clearedBalance : null
  const matches = target !== null && Math.abs(target - selectedNet) < 0.005

  async function submit(event: FormEvent) {
    event.preventDefault()
    const r = await api('/api/gl/reconciliation', { method: 'POST', body: { accountId, statementDate, statementBalance: Number(statementBalance), lineIds: selected, note } })
    if (!r.ok) return onError(r.message)
    setBalance(''); setNote('')
    onDone('Bank reconciliation saved.')
    setRefresh((n) => n + 1)
  }

  return (
    <>
      <Card title="Bank reconciliation" subtitle="Tick the lines that appear on the bank statement. The statement balance must match the cleared balance after your ticks." className="mb-6">
        <Field label="Bank or mobile money account">
          <select className={inputClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Choose an account</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </select>
        </Field>
      </Card>

      {data && (
        <>
          <Card title="Unmatched lines" subtitle={`Cleared balance ${money(data.clearedBalance)}`} className="mb-6">
            <Table headers={['', 'Date', 'Entry', 'Description', { label: 'In', right: true }, { label: 'Out', right: true }]} empty={data.pending.length === 0 ? 'Everything is cleared.' : undefined}>
              {data.pending.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2"><input type="checkbox" checked={selected.includes(p.id)} onChange={(e) => setSelected((s) => e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id))} aria-label={`Clear ${p.entryNo}`} /></td>
                  <td className="px-3 py-2">{p.date}</td><td className="px-3 py-2">{p.entryNo}</td><td className="px-3 py-2">{p.description}</td>
                  <td className="px-3 py-2 text-right">{p.debit ? money(p.debit) : ''}</td><td className="px-3 py-2 text-right">{p.credit ? money(p.credit) : ''}</td>
                </tr>
              ))}
            </Table>
          </Card>

          <Card title="Finish reconciliation" className="mb-6">
            <form onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <Field label="Statement date" required><input className={inputClass} type="date" required value={statementDate} onChange={(e) => setDate(e.target.value)} /></Field>
              <Field label="Statement balance" required><input className={inputClass} type="number" step="0.01" required value={statementBalance} onChange={(e) => setBalance(e.target.value)} /></Field>
              <Field label="Note"><input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <div className="flex flex-col items-end justify-end gap-2">
                <Badge>{matches ? 'Matches' : 'Does not match yet'}</Badge>
                <button type="submit" className={btnPrimary} disabled={!matches}>Save reconciliation</button>
              </div>
            </form>
          </Card>

          <Card title="Past reconciliations">
            <Table headers={['Statement date', { label: 'Statement balance', right: true }, { label: 'Lines cleared', right: true }, 'By']} empty={data.history.length === 0 ? 'None yet.' : undefined}>
              {data.history.map((h) => (
                <tr key={h.id}><td className="px-3 py-2">{h.statementDate}</td><td className="px-3 py-2 text-right">{money(h.statementBalance)}</td><td className="px-3 py-2 text-right">{h.clearedCount}</td><td className="px-3 py-2">{h.reconciledBy ?? '—'}</td></tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </>
  )
}
