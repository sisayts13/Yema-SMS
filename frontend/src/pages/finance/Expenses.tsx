import { Printer } from 'lucide-react'
import { useCurrentUser } from '../../auth'
import { printVoucher } from '../../documents'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { Badge, Notice, PageHeader, btnSmall } from '../../components/ui'

const CATEGORIES = ['Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport', 'Rent', 'Marketing', 'Equipment', 'Other']

const fields: FieldDef[] = [
  { key: 'voucherNo', label: 'Voucher', inForm: false },
  { key: 'expenseDate', label: 'Date', type: 'date', required: true },
  { key: 'category', label: 'Category', type: 'select', required: true, options: CATEGORIES },
  { key: 'description', label: 'Description', required: true },
  { key: 'vendor', label: 'Paid to' },
  { key: 'amount', label: 'Amount (ETB)', type: 'number', required: true, right: true },
  { key: 'paymentMethod', label: 'Method', type: 'select', required: true, options: ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other'] },
]

export default function Expenses() {
  const user = useCurrentUser()
  const isAdmin = user?.role === 'school_admin'

  return (
    <>
      <PageHeader
        title="Expenses & Vouchers"
        subtitle="Record what the school spends and print payment vouchers."
      />

      <Notice tone="info">
        {isAdmin
          ? 'Expenses you enter are approved automatically.'
          : 'Expenses you enter wait for the school administrator to approve them in Approvals. Only approved expenses count in the reports.'}
      </Notice>

      <ResourceTable
        endpoint="/api/accounting/expenses"
        title="Expenses"
        singular="Expense"
        fields={fields}
        canWrite
        extraColumns={[{ label: 'Status', render: (row) => <Badge>{String(row.status)}</Badge> }]}
        canEditRow={(row) => isAdmin || row.status === 'Pending'}
        canDeleteRow={(row) => isAdmin || row.status === 'Pending'}
        rowActions={(row) => (
          <button type="button" className={btnSmall} onClick={() => printVoucher(row)}>
            <Printer size={14} className="inline" /> Voucher
          </button>
        )}
      />
    </>
  )
}
