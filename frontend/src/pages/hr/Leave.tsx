import { useCurrentUser } from '../../auth'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { useOptions } from '../../useOptions'
import { Badge, Notice, PageHeader } from '../../components/ui'

export default function Leave() {
  const user = useCurrentUser()
  const canWrite = user?.role === 'school_admin' || user?.role === 'registrar'
  const staff = useOptions('/api/hr/staff-options', (r) => ({ value: String(r.id), label: `${r.name} (${r.code})` }))

  const fields: FieldDef[] = [
    { key: 'staffId', label: 'Staff member', type: 'select', required: true, options: staff, inTable: false },
    { key: 'staffName', label: 'Staff member', inForm: false },
    { key: 'leaveType', label: 'Type', type: 'select', required: true, options: ['Annual', 'Sick', 'Maternity', 'Unpaid', 'Other'] },
    { key: 'startDate', label: 'From', type: 'date', required: true },
    { key: 'endDate', label: 'To', type: 'date', required: true },
    { key: 'days', label: 'Days', inForm: false, right: true },
    { key: 'reason', label: 'Reason' },
  ]

  return (
    <>
      <PageHeader title="Leave" subtitle="Leave requests for staff. The school administrator approves them in Approvals." />
      <Notice tone="info">A leave request can be changed until it has been approved or rejected.</Notice>
      <ResourceTable
        endpoint="/api/hr/leave"
        title="Leave requests"
        singular="Leave request"
        fields={fields}
        canWrite={canWrite}
        extraColumns={[{ label: 'Status', render: (row) => <Badge>{String(row.status)}</Badge> }]}
        canEditRow={(row) => row.status === 'Pending'}
        canDeleteRow={(row) => row.status === 'Pending'}
      />
    </>
  )
}
