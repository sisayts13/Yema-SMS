import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { api, money } from '../../api'
import { printFeeReceipt, printIncomeReceipt } from '../../documents'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { Card, Notice, PageHeader, Table, Tabs, btnGhost, btnSmall } from '../../components/ui'

interface FeePayment {
  id: string
  receiptNo: string
  invoiceNo: string
  studentName: string
  amount: number
  method: string
  date: string
}

const METHODS = ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other']

const fields: FieldDef[] = [
  { key: 'receiptNo', label: 'Receipt', inForm: false },
  { key: 'incomeDate', label: 'Date', type: 'date', required: true },
  {
    key: 'source', label: 'Source', type: 'select', required: true,
    options: ['Registration', 'Uniform Sales', 'Book Sales', 'Donation', 'Canteen', 'Facility Rental', 'Event', 'Other'],
  },
  { key: 'description', label: 'Description', required: true },
  { key: 'receivedFrom', label: 'Received from' },
  { key: 'amount', label: 'Amount (ETB)', type: 'number', required: true, right: true },
  { key: 'paymentMethod', label: 'Method', type: 'select', required: true, options: METHODS },
]

export default function Income() {
  const [tab, setTab] = useState<'fees' | 'other'>('fees')
  const [payments, setPayments] = useState<FeePayment[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    api<{ payments?: FeePayment[] }>('/api/finance/payments').then((result) => {
      if (!active) return
      if (result.ok) setPayments(result.data.payments ?? [])
      else setError(result.message)
    })

    return () => { active = false }
  }, [])

  const total = payments.reduce((sum, payment) => sum + payment.amount, 0)

  return (
    <>
      <PageHeader
        title="Income"
        subtitle="Fee collection and other school income. Income is recorded immediately and needs no approval."
        actions={<Link to="/finance" className={btnGhost}>Record a fee payment</Link>}
      />

      <Tabs
        tabs={[{ id: 'fees', label: 'Fee payments' }, { id: 'other', label: 'Other income' }] as const}
        value={tab}
        onChange={setTab}
      />

      {tab === 'fees' ? (
        <Card title="Fee payments" subtitle={`${payments.length} payments · ${money(total)} collected`}>
          {error && <Notice>{error}</Notice>}
          <Table
            headers={['Receipt', 'Date', 'Student', 'Invoice', 'Method', { label: 'Amount', right: true }, { label: '', right: true }]}
            empty={payments.length === 0 ? 'No fee payments yet.' : undefined}
          >
            {payments.map((payment) => (
              <tr key={payment.id}>
                <td className="px-3 py-3 font-semibold text-[#0b1f3d]">{payment.receiptNo}</td>
                <td className="px-3 py-3">{payment.date}</td>
                <td className="px-3 py-3">{payment.studentName}</td>
                <td className="px-3 py-3">{payment.invoiceNo}</td>
                <td className="px-3 py-3">{payment.method}</td>
                <td className="px-3 py-3 text-right font-bold">{money(payment.amount)}</td>
                <td className="px-3 py-3 text-right">
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={async () => setError(await printFeeReceipt(payment.receiptNo))}
                  >
                    <Printer size={14} className="inline" /> Receipt
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <ResourceTable
          endpoint="/api/accounting/income"
          title="Other income"
          subtitle="Registration, uniform and book sales, donations, canteen and facility rental."
          singular="Income"
          fields={fields}
          canWrite
          rowActions={(row) => (
            <button type="button" className={btnSmall} onClick={() => printIncomeReceipt(row)}>
              <Printer size={14} className="inline" /> Receipt
            </button>
          )}
        />
      )}
    </>
  )
}
