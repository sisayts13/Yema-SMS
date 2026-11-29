import { api, money } from './api'
import { esc, letterhead, printDocument } from './print'

export interface SchoolInfo {
  name: string
  address: string
  phone: string
  currency: string
}

let cached: SchoolInfo | null = null

export async function loadSchool(): Promise<SchoolInfo> {
  if (cached) return cached

  const result = await api<SchoolInfo>('/api/accounting/school')

  cached = result.ok
    ? result.data
    : { name: 'Yema School', address: '', phone: '', currency: 'ETB' }

  return cached
}

const line = (label: string, value: unknown) =>
  `<div class="row"><span class="muted">${esc(label)}</span><strong>${esc(value)}</strong></div>`

/** Prints a fee payment receipt. */
export async function printFeeReceipt(receiptNo: string) {
  const result = await api<{
    receipt: {
      receiptNo: string; date: string; amount: number; method: string; reference: string
      invoiceNo: string; studentId: string; studentName: string; grade: string
      feeName: string; invoiceAmount: number; discountAmount: number; balance: number
      receivedBy: string; currency: string
      school: { name: string; address: string; phone: string }
    }
  }>(`/api/fee-tools/receipts/${encodeURIComponent(receiptNo)}`)

  if (!result.ok) return result.message || 'Unable to load the receipt.'

  const r = result.data.receipt

  printDocument(
    `Receipt ${r.receiptNo}`,
    `${letterhead(r.school.name, 'Official receipt')}
     <p class="muted">${esc(r.school.address)} ${esc(r.school.phone)}</p>
     ${line('Receipt no.', r.receiptNo)}
     ${line('Date', r.date)}
     ${line('Student', `${r.studentName} (${r.studentId})`)}
     ${line('Grade', r.grade)}
     ${line('Invoice', r.invoiceNo)}
     ${line('Fee', r.feeName)}
     ${r.discountAmount > 0 ? line('Scholarship / discount', money(r.discountAmount, r.currency)) : ''}
     ${line('Invoice amount', money(r.invoiceAmount, r.currency))}
     ${line('Payment method', r.method + (r.reference ? ` (${r.reference})` : ''))}
     <div class="row total"><span>Amount received</span><span>${esc(money(r.amount, r.currency))}</span></div>
     ${line('Balance remaining', money(r.balance, r.currency))}
     <div class="sign"><div>Received by: ${esc(r.receivedBy)}</div><div>Parent / guardian</div></div>`,
  )

  return ''
}

/** Prints an other-income receipt. */
export async function printIncomeReceipt(row: Record<string, unknown>) {
  const school = await loadSchool()

  printDocument(
    `Receipt ${row.receiptNo}`,
    `${letterhead(school.name, 'Official receipt')}
     ${line('Receipt no.', row.receiptNo)}
     ${line('Date', row.incomeDate)}
     ${line('Received from', row.receivedFrom || '-')}
     ${line('Source', row.source)}
     ${line('Description', row.description)}
     ${line('Payment method', row.paymentMethod)}
     <div class="row total"><span>Amount received</span><span>${esc(money(Number(row.amount), school.currency))}</span></div>
     <div class="sign"><div>Received by</div><div>Payer</div></div>`,
  )
}

/** Prints a payment voucher for an expense. */
export async function printVoucher(row: Record<string, unknown>) {
  const school = await loadSchool()

  printDocument(
    `Voucher ${row.voucherNo}`,
    `${letterhead(school.name, 'Payment voucher')}
     ${line('Voucher no.', row.voucherNo)}
     ${line('Date', row.expenseDate)}
     ${line('Pay to', row.vendor || '-')}
     ${line('Category', row.category)}
     ${line('Description', row.description)}
     ${line('Payment method', row.paymentMethod)}
     ${line('Status', row.status)}
     <div class="row total"><span>Amount</span><span>${esc(money(Number(row.amount), school.currency))}</span></div>
     <div class="sign"><div>Prepared by</div><div>Approved by</div><div>Received by</div></div>`,
  )
}
