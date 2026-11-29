import { useCallback, useEffect, useState } from 'react'
import { Plus, Printer } from 'lucide-react'
import { api, money, todayString } from '../../api'
import { useCurrentUser } from '../../auth'
import { loadSchool } from '../../documents'
import { esc, letterhead, printDocument } from '../../print'
import { Badge, Card, Modal, Notice, PageHeader, Table, btnDanger, btnGhost, btnPrimary, btnSmall, inputClass } from '../../components/ui'

interface Run { id: string; payMonth: string; status: string; paidOn: string | null; employees: number; gross: number; tax: number; pension: number; net: number }
interface Slip { id: string; staffCode: string; staffName: string; position: string; baseSalary: number; allowances: number; gross: number; incomeTax: number; pensionEmployee: number; pensionEmployer: number; net: number }

export default function Payroll() {
  const user = useCurrentUser()
  const isAdmin = user?.role === 'school_admin'
  const [runs, setRuns] = useState<Run[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [month, setMonth] = useState(todayString().slice(0, 7))
  const [viewing, setViewing] = useState<Run | null>(null)
  const [refresh, setRefresh] = useState(0)
  const reload = useCallback(() => setRefresh((n) => n + 1), [])

  useEffect(() => {
    let active = true

    api<{ items?: Run[] }>('/api/hr/payroll/runs').then((r) => {
      if (!active) return
      if (r.ok) setRuns(r.data.items ?? []); else setError(r.message)
    })

    return () => { active = false }
  }, [refresh])

  async function create() {
    const r = await api('/api/hr/payroll/runs', { method: 'POST', body: { payMonth: month } })

    if (!r.ok) { setError(r.message); return }

    setError('')
    setNotice(`Payroll for ${month} created as a draft.`)
    reload()
  }

  async function remove(run: Run) {
    if (!window.confirm(`Delete the draft payroll for ${run.payMonth}?`)) return

    const r = await api(`/api/hr/payroll/runs/${run.id}`, { method: 'DELETE' })

    if (!r.ok) { setError(r.message); return }

    reload()
  }

  async function pay(run: Run) {
    if (!window.confirm(`Mark payroll ${run.payMonth} as paid? This books the salary cost as an expense.`)) return

    const r = await api(`/api/hr/payroll/runs/${run.id}/pay`, { method: 'POST', body: { paidOn: todayString() } })

    if (!r.ok) { setError(r.message); return }

    setError('')
    setNotice(`Payroll ${run.payMonth} marked as paid and booked as an expense.`)
    reload()
  }

  return (
    <>
      <PageHeader title="Payroll" subtitle="Monthly salaries with income tax and pension. The accountant prepares the payroll and the school administrator pays it." />
      {error && <Notice>{error}</Notice>}
      {notice && !error && <Notice tone="success">{notice}</Notice>}
      <Notice tone="info">Income tax uses the Ethiopian monthly brackets, and pension is 7% (employee) and 11% (employer) of basic salary. This is a simplified calculation, so confirm the rates with your tax adviser.</Notice>

      <Card title="Payroll runs" actions={
        <>
          <input className={`${inputClass} w-40`} type="month" aria-label="Pay month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button type="button" className={btnPrimary} onClick={create}><Plus size={16} /> Prepare payroll</button>
        </>
      }>
        <Table headers={['Month', 'Staff', { label: 'Gross', right: true }, { label: 'Tax', right: true }, { label: 'Pension', right: true }, { label: 'Net pay', right: true }, 'Status', { label: '', right: true }]} empty={runs.length === 0 ? 'No payroll yet.' : undefined}>
          {runs.map((run) => (
            <tr key={run.id}>
              <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{run.payMonth}</td>
              <td className="px-3 py-3">{run.employees}</td>
              <td className="px-3 py-3 text-right">{money(run.gross)}</td>
              <td className="px-3 py-3 text-right">{money(run.tax)}</td>
              <td className="px-3 py-3 text-right">{money(run.pension)}</td>
              <td className="px-3 py-3 text-right font-bold">{money(run.net)}</td>
              <td className="px-3 py-3"><Badge>{run.status}</Badge>{run.paidOn ? <span className="block text-xs text-slate-500">{run.paidOn}</span> : null}</td>
              <td className="whitespace-nowrap px-3 py-3 text-right">
                <button type="button" className={btnSmall} onClick={() => setViewing(run)}>Payslips</button>
                {run.status === 'Draft' && isAdmin && <button type="button" className={btnSmall} onClick={() => pay(run)}>Mark paid</button>}
                {run.status === 'Draft' && <button type="button" className={`${btnDanger} ml-1 !px-2 !py-1 text-xs`} onClick={() => remove(run)}>Delete</button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {viewing && <Slips run={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function Slips({ run, onClose }: { run: Run; onClose: () => void }) {
  const [slips, setSlips] = useState<Slip[]>([])

  useEffect(() => {
    let active = true

    api<{ payslips?: Slip[] }>(`/api/hr/payroll/runs/${run.id}`).then((r) => { if (active && r.ok) setSlips(r.data.payslips ?? []) })

    return () => { active = false }
  }, [run.id])

  async function print(slip: Slip) {
    const school = await loadSchool()
    const row = (label: string, value: number) => `<tr><td>${esc(label)}</td><td class="n">${esc(money(value, school.currency))}</td></tr>`

    printDocument(`Payslip ${slip.staffName}`, `${letterhead(school.name, `Payslip · ${run.payMonth}`)}
      <div class="row"><span class="muted">Employee</span><strong>${esc(slip.staffName)} (${esc(slip.staffCode)})</strong></div>
      <div class="row"><span class="muted">Position</span><strong>${esc(slip.position)}</strong></div>
      <table><tr><th>Earnings and deductions</th><th class="n">Amount</th></tr>
      ${row('Basic salary', slip.baseSalary)}${row('Allowances', slip.allowances)}
      <tr><td><strong>Gross pay</strong></td><td class="n"><strong>${esc(money(slip.gross, school.currency))}</strong></td></tr>
      ${row('Income tax', -slip.incomeTax)}${row('Pension (employee 7%)', -slip.pensionEmployee)}</table>
      <div class="row total"><span>Net pay</span><span>${esc(money(slip.net, school.currency))}</span></div>
      <p class="muted">Employer pension contribution (11%): ${esc(money(slip.pensionEmployer, school.currency))}</p>
      <div class="sign"><div>Employer</div><div>Employee</div></div>`)
  }

  return (
    <Modal title={`Payslips · ${run.payMonth}`} onClose={onClose} wide>
      <Table headers={['Staff', { label: 'Base', right: true }, { label: 'Allow.', right: true }, { label: 'Gross', right: true }, { label: 'Tax', right: true }, { label: 'Pension', right: true }, { label: 'Net', right: true }, '']}>
        {slips.map((s) => (
          <tr key={s.id}>
            <td className="px-3 py-2 font-semibold text-[#0b1f3d]">{s.staffName}<span className="block text-xs font-normal text-slate-500">{s.staffCode}</span></td>
            <td className="px-3 py-2 text-right">{money(s.baseSalary)}</td>
            <td className="px-3 py-2 text-right">{money(s.allowances)}</td>
            <td className="px-3 py-2 text-right">{money(s.gross)}</td>
            <td className="px-3 py-2 text-right">{money(s.incomeTax)}</td>
            <td className="px-3 py-2 text-right">{money(s.pensionEmployee)}</td>
            <td className="px-3 py-2 text-right font-bold">{money(s.net)}</td>
            <td className="px-3 py-2 text-right"><button type="button" className={btnGhost} onClick={() => print(s)}><Printer size={14} /> Print</button></td>
          </tr>
        ))}
      </Table>
    </Modal>
  )
}
