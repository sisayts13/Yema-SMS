// Monthly payroll calculation using the Ethiopian employment income tax
// brackets and pension rates. This is a simplified calculation (no
// exemptions, overtime or other deductions). Confirm the rates with the
// school's tax adviser before relying on it for filings.

export const PENSION_EMPLOYEE_RATE = 0.07
export const PENSION_EMPLOYER_RATE = 0.11

// [upper limit of the bracket, rate, fixed deduction]
const BRACKETS: Array<[number, number, number]> = [
  [2000, 0, 0],
  [4000, 0.15, 150],
  [7000, 0.2, 300],
  [10000, 0.25, 500],
  [14000, 0.3, 850],
  [Infinity, 0.35, 1350],
]

const round2 = (value: number) => Math.round(value * 100) / 100

export function incomeTax(taxable: number): number {
  if (taxable <= 0) return 0

  for (const [limit, rate, deduction] of BRACKETS) {
    if (taxable <= limit) {
      return round2(Math.max(taxable * rate - deduction, 0))
    }
  }

  return 0
}

export interface PayslipFigures {
  baseSalary: number
  allowances: number
  gross: number
  incomeTax: number
  pensionEmployee: number
  pensionEmployer: number
  net: number
}

export function computePayslip(baseSalary: number, allowances: number): PayslipFigures {
  const gross = round2(baseSalary + allowances)
  const pensionEmployee = round2(baseSalary * PENSION_EMPLOYEE_RATE)
  const pensionEmployer = round2(baseSalary * PENSION_EMPLOYER_RATE)
  // The employee pension contribution is deducted before tax.
  const tax = incomeTax(gross - pensionEmployee)

  return {
    baseSalary: round2(baseSalary),
    allowances: round2(allowances),
    gross,
    incomeTax: tax,
    pensionEmployee,
    pensionEmployer,
    net: round2(gross - tax - pensionEmployee),
  }
}
