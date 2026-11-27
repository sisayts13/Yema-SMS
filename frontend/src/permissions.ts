// Which roles may open which pages. The API enforces the same rules in the
// backend (see backend/src/routes), so this only keeps the interface honest.

export type PageKey =
  | 'dashboard'
  | 'students'
  | 'teachers'
  | 'academics'
  | 'subjects'
  | 'attendance'
  | 'finance'
  | 'assessments'
  | 'reports'
  | 'settings'

const everyone = ['school_admin', 'registrar', 'teacher', 'accountant']

const pageRoles: Record<PageKey, readonly string[]> = {
  dashboard: everyone,
  students: everyone,
  teachers: everyone,
  academics: everyone,
  subjects: everyone,
  attendance: everyone,
  finance: ['school_admin', 'accountant'],
  assessments: everyone,
  reports: everyone,
  settings: everyone,
}

export function canAccessPage(role: string, page: PageKey): boolean {
  return pageRoles[page].includes(role)
}
