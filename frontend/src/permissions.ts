// Which roles may open which pages. The API enforces the same rules in the
// backend (see backend/src/routes), so this only keeps the interface honest.

export type PageKey =
  | 'dashboard'
  | 'students'
  | 'teachers'
  | 'academics'
  | 'subjects'
  | 'attendance'
  | 'assessments'
  | 'admissions'
  | 'finance'
  | 'income'
  | 'expenses'
  | 'receivables'
  | 'payables'
  | 'cash'
  | 'budgets'
  | 'approvals'
  | 'ledger'
  | 'statements'
  | 'finance-overview'
  | 'fee-setup'
  | 'payments'
  | 'adjustments'
  | 'finance-reports'
  | 'fee-desk'
  | 'suppliers'
  | 'orders'
  | 'inventory'
  | 'staff'
  | 'leave'
  | 'payroll'
  | 'transport'
  | 'library'
  | 'communication'
  | 'reports'
  | 'audit'
  | 'settings'

const everyone = ['school_admin', 'registrar', 'teacher', 'accountant']
const money = ['school_admin', 'accountant']
const financeViewers = ['school_admin', 'accountant', 'auditor']
const collectors = ['school_admin', 'accountant', 'cashier']

const pageRoles: Record<PageKey, readonly string[]> = {
  dashboard: everyone,
  students: everyone,
  teachers: everyone,
  academics: everyone,
  subjects: everyone,
  attendance: everyone,
  assessments: everyone,
  admissions: ['school_admin', 'registrar'],
  finance: money,
  income: money,
  expenses: money,
  receivables: money,
  payables: money,
  cash: money,
  budgets: money,
  approvals: ['school_admin'],
  ledger: financeViewers,
  'finance-overview': financeViewers,
  'fee-setup': money,
  payments: collectors,
  'fee-desk': collectors,
  adjustments: money,
  'finance-reports': financeViewers,
  statements: money,
  suppliers: money,
  orders: money,
  inventory: everyone,
  staff: money,
  leave: ['school_admin', 'registrar', 'accountant'],
  payroll: money,
  transport: everyone,
  library: everyone,
  communication: everyone,
  reports: everyone,
  audit: ['school_admin', 'auditor'],
  settings: everyone,
}

export function canAccessPage(role: string, page: PageKey): boolean {
  return pageRoles[page].includes(role)
}
