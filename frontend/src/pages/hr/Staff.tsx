import { useCurrentUser } from '../../auth'
import { money } from '../../api'
import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { Badge, Notice, PageHeader } from '../../components/ui'

const fields: FieldDef[] = [
  { key: 'staffCode', label: 'Staff ID', required: true },
  { key: 'fullName', label: 'Full name', required: true },
  { key: 'position', label: 'Position', required: true },
  { key: 'department', label: 'Department', type: 'select', required: true, options: ['Teaching', 'Administration', 'Finance', 'Support', 'Security', 'Transport'] },
  { key: 'phone', label: 'Phone' },
  { key: 'hireDate', label: 'Hired', type: 'date', required: true },
  { key: 'baseSalary', label: 'Base salary', type: 'number', required: true, right: true, render: (r) => money(Number(r.baseSalary)) },
  { key: 'allowances', label: 'Allowances', type: 'number', required: true, initial: 0, right: true, render: (r) => money(Number(r.allowances)) },
  { key: 'status', label: 'Status', type: 'select', required: true, options: ['Active', 'On Leave', 'Resigned'], render: (r) => <Badge>{String(r.status)}</Badge> },
]

export default function Staff() {
  const user = useCurrentUser()

  return (
    <>
      <PageHeader title="Staff" subtitle="Everyone who works at the school, including non-teaching staff, with their salary details." />
      {user?.role !== 'school_admin' && <Notice tone="info">You can view staff records. Only the school administrator can change them.</Notice>}
      <ResourceTable endpoint="/api/hr/staff" title="Staff directory" singular="Staff member" fields={fields} canWrite={user?.role === 'school_admin'} />
    </>
  )
}
