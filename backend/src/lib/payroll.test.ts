import test from 'node:test'
import assert from 'node:assert/strict'
import { computePayslip, incomeTax } from './payroll'

test('income tax brackets', () => {
  assert.equal(incomeTax(1500), 0)
  assert.equal(incomeTax(3000), 300) // 3000 * 15% - 150
  assert.equal(incomeTax(6000), 900) // 6000 * 20% - 300
  assert.equal(incomeTax(9000), 1750) // 9000 * 25% - 500
  assert.equal(incomeTax(12000), 2750) // 12000 * 30% - 850
  assert.equal(incomeTax(20000), 5650) // 20000 * 35% - 1350
})

test('payslip for 10000 base and 2000 allowances', () => {
  const slip = computePayslip(10000, 2000)
  assert.equal(slip.gross, 12000)
  assert.equal(slip.pensionEmployee, 700)
  assert.equal(slip.pensionEmployer, 1100)
  // taxable 11300 -> 11300 * 30% - 850 = 2540
  assert.equal(slip.incomeTax, 2540)
  assert.equal(slip.net, 12000 - 2540 - 700)
})
