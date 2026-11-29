import ResourceTable, { type FieldDef } from '../../components/ResourceTable'
import { PageHeader } from '../../components/ui'

const fields: FieldDef[] = [
  { key: 'name', label: 'Supplier', required: true },
  { key: 'contactPerson', label: 'Contact person' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email', inTable: false },
  { key: 'address', label: 'Address', inTable: false },
  { key: 'tinNumber', label: 'TIN' },
  { key: 'active', label: 'Active', type: 'checkbox' },
]

export default function Suppliers() {
  return (
    <>
      <PageHeader title="Suppliers" subtitle="Companies and shops the school buys from." />
      <ResourceTable endpoint="/api/procurement/suppliers" title="Supplier directory" singular="Supplier" fields={fields} canWrite />
    </>
  )
}
