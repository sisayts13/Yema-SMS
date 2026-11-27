
import { API_BASE_URL } from '../config'
import { useCurrentUser } from '../auth'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'

type Frequency = 'Monthly' | 'Quarterly' | 'Yearly'
type Tab = 'fees' | 'invoices' | 'payments'

type Fee = {
  id: string
  name: string
  frequency: Frequency
  grade: string
  amount: number
}

type Invoice = {
  id: string
  invoiceNo: string
  studentId: string
  studentName: string
  grade: string
  feeName: string
  amount: number
  paid: number
  dueDate: string
}

type Payment = {
  id: string
  invoiceNo: string
  studentName: string
  amount: number
  method: string
  date: string
  reference: string
}

type StudentOption = {
  id: string
  name: string
  grade: string
}


const grades = [
  'KG1',
  'KG2',
  ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`),
]

const money = (amount: number) =>
  new Intl.NumberFormat('en-ET', {
    style: 'currency',
    currency: 'ETB',
  }).format(amount)

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100'

const buttonClass =
  'rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50'

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: string } = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers: options.body
      ? { 'Content-Type': 'application/json' }
      : {},
    body: options.body,
  })

  const data = await response.json().catch(() => ({})) as {
    success?: boolean
    message?: string
  }

  if (!response.ok || data.success === false) {
    throw new Error(
      data.message || `Request failed with status ${response.status}.`,
    )
  }

  return data as T
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function Finance() {
  const currentUser = useCurrentUser()
  // The fee structure sets the amount; only administrators may override it.
  const canEditInvoiceAmount = currentUser?.role === 'school_admin'

  const [activeTab, setActiveTab] = useState<Tab>('fees')

  const [fees, setFees] = useState<Fee[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [students, setStudents] = useState<StudentOption[]>([])

  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [deletingFeeId, setDeletingFeeId] = useState<string | null>(null)

  // Fee structure form.
  const [feeName, setFeeName] = useState('Tuition')
  const [frequency, setFrequency] = useState<Frequency>('Monthly')
  const [feeGrade, setFeeGrade] = useState('Grade 1')
  const [feeAmount, setFeeAmount] = useState('')

  // Invoice form.
  const [invoiceStudentId, setInvoiceStudentId] = useState('')
  const [selectedFee, setSelectedFee] = useState('')
  const [invoiceAmount, setInvoiceAmount] = useState('')
  const [dueDate, setDueDate] = useState('')

  // Payment form.
  const [paymentInvoice, setPaymentInvoice] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10),
  )
  const [paymentReference, setPaymentReference] = useState('')

  const [search, setSearch] = useState('')

  // Load all Finance information from PostgreSQL.
  const loadFinanceData = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    try {
      const [feeResult, invoiceResult, paymentResult, studentResult] =
        await Promise.all([
          apiRequest<{ fees: Fee[] }>('/api/finance/fees'),
          apiRequest<{ invoices: Invoice[] }>('/api/finance/invoices'),
          apiRequest<{ payments: Payment[] }>('/api/finance/payments'),
          apiRequest<{ students: StudentOption[] }>('/api/finance/students'),
        ])

      setFees(feeResult.fees || [])
      setInvoices(invoiceResult.invoices || [])
      setPayments(paymentResult.payments || [])
      setStudents(studentResult.students || [])
    } catch (error) {
      setLoadError(
        getErrorMessage(error, 'Unable to load Finance information.'),
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadFinanceData()
  }, [loadFinanceData])

  // Selected student and fee information.
  const selectedStudent = students.find(
    student => student.id === invoiceStudentId,
  )

  const availableFees = fees.filter(fee =>
    !selectedStudent ||
    fee.grade === 'All Grades' ||
    fee.grade === selectedStudent.grade,
  )

  

  const selectedPaymentInvoice = invoices.find(
    invoice => invoice.invoiceNo === paymentInvoice,
  )

  // Calculate invoice balances using the payment totals.
  const getBalance = (invoice: Invoice) =>
    Math.max(0, Number((invoice.amount - invoice.paid).toFixed(2)))

  const statusOf = (invoice: Invoice) => {
    if (getBalance(invoice) <= 0) return 'Paid'
    if (invoice.paid > 0) return 'Partially Paid'
    return 'Unpaid'
  }

  const totalInvoiced = useMemo(
    () => invoices.reduce((sum, invoice) => sum + invoice.amount, 0),
    [invoices],
  )

  const totalCollected = useMemo(
    () => payments.reduce((sum, payment) => sum + payment.amount, 0),
    [payments],
  )

  const outstanding = totalInvoiced - totalCollected

  const filteredInvoices = invoices.filter(invoice =>
    `${invoice.invoiceNo} ${invoice.studentId} ${invoice.studentName} ${invoice.feeName}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  )

  // Create a fee structure.
  async function addFee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const amount = Number(feeAmount)

    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage('Enter a valid fee amount greater than zero.')
      return
    }

    setSubmitting(true)

    try {
      const result = await apiRequest<{ fee: Fee }>(
        '/api/finance/fees',
        {
          method: 'POST',
          body: JSON.stringify({
            name: feeName,
            frequency,
            grade: feeGrade,
            amount,
          }),
        },
      )

      setFees(current => [result.fee, ...current])
      setFeeAmount('')
      setMessage('Fee structure added successfully.')
    } catch (error) {
      setMessage(getErrorMessage(error, 'Unable to create fee structure.'))
    } finally {
      setSubmitting(false)
    }
  }

  // Delete a fee structure.
  async function removeFee(id: string) {
    if (!window.confirm('Are you sure you want to delete this fee structure?')) {
      return
    }

    setDeletingFeeId(id)
    setMessage('')

    try {
      await apiRequest<{ success: boolean }>(
        `/api/finance/fees/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      )

      setFees(current => current.filter(fee => fee.id !== id))

      if (selectedFee === id) {
        setSelectedFee('')
        setInvoiceAmount('')
      }

      setMessage('Fee structure deleted successfully.')
    } catch (error) {
      setMessage(getErrorMessage(error, 'Unable to delete fee structure.'))
    } finally {
      setDeletingFeeId(null)
    }
  }

  // Create an invoice for a registered student.
  async function addInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const amount = Number(invoiceAmount)

    if (
      !selectedStudent ||
      !selectedFee ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !dueDate
    ) {
      setMessage('Complete all invoice fields with a valid amount.')
      return
    }

    setSubmitting(true)

    try {
      const result = await apiRequest<{ invoice: Invoice }>(
        '/api/finance/invoices',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: selectedStudent.id,
            feeStructureId: selectedFee,
            amount,
            dueDate,
          }),
        },
      )

      setInvoices(current => [result.invoice, ...current])

      setInvoiceStudentId('')
      setSelectedFee('')
      setInvoiceAmount('')
      setDueDate('')

      setMessage(
        `Invoice ${result.invoice.invoiceNo} created successfully.`,
      )
    } catch (error) {
      setMessage(getErrorMessage(error, 'Unable to create invoice.'))
    } finally {
      setSubmitting(false)
    }
  }

  // Record a payment. The backend controls the invoice balance
  // inside a PostgreSQL transaction.
  async function addPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')

    const amount = Number(paymentAmount)

    if (
      !selectedPaymentInvoice ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > getBalance(selectedPaymentInvoice)
    ) {
      setMessage(
        'Select a valid invoice and enter an amount not exceeding its outstanding balance.',
      )
      return
    }

    if (!paymentDate) {
      setMessage('Please select the payment date.')
      return
    }

    setSubmitting(true)

    try {
      const result = await apiRequest<{ payment: Payment }>(
        '/api/finance/payments',
        {
          method: 'POST',
          body: JSON.stringify({
            invoiceNo: paymentInvoice,
            amount,
            method: paymentMethod,
            date: paymentDate,
            reference: paymentReference.trim(),
          }),
        },
      )

      setPayments(current => [...current, result.payment])

      setInvoices(current =>
        current.map(invoice =>
          invoice.invoiceNo === result.payment.invoiceNo
            ? {
                ...invoice,
                paid: Number((invoice.paid + result.payment.amount).toFixed(2)),
              }
            : invoice,
        ),
      )

      setPaymentAmount('')
      setPaymentReference('')
      setPaymentInvoice('')

      setMessage(
        `Payment of ${money(result.payment.amount)} recorded successfully.`,
      )
    } catch (error) {
      setMessage(getErrorMessage(error, 'Unable to record payment.'))
    } finally {
      setSubmitting(false)
    }
  }

  const tabButton = (tab: Tab, label: string) => (
    <button
      type="button"
      onClick={() => {
        setActiveTab(tab)
        setMessage('')
        setSearch('')
      }}
      className={`rounded-lg px-4 py-2 text-sm font-medium ${
        activeTab === tab
          ? 'bg-blue-600 text-white'
          : 'bg-white text-slate-600 hover:bg-slate-100'
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Finance Management
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage school fees, student invoices, collections, and outstanding balances.
        </p>
      </div>

      {loadError && (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadFinanceData()}
            disabled={loading}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Retry'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Fee Structures', value: fees.length.toString() },
          { label: 'Total Invoiced', value: money(totalInvoiced) },
          { label: 'Total Collected', value: money(totalCollected) },
          { label: 'Outstanding', value: money(outstanding) },
        ].map(item => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <p className="text-sm text-slate-500">{item.label}</p>
            <p className="mt-2 text-xl font-bold text-slate-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {tabButton('fees', 'Fee Structures')}
        {tabButton('invoices', 'Student Invoices')}
        {tabButton('payments', 'Payments')}
      </div>

      {message && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          {message}
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Loading Finance information from PostgreSQL...
        </div>
      )}

      {!loading && activeTab === 'fees' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form
            onSubmit={addFee}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
          >
            <h2 className="text-lg font-semibold text-slate-900">
              Create Fee Structure
            </h2>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Fee Name
              </label>
              <select
                required
                className={inputClass}
                value={feeName}
                disabled={submitting}
                onChange={e => setFeeName(e.target.value)}
              >
                {[
                  'Tuition',
                  'Transport',
                  'Books',
                  'Penalty',
                  'Registration',
                  'Examination',
                  'Other',
                ].map(name => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Payment Frequency
              </label>
              <select
                className={inputClass}
                value={frequency}
                disabled={submitting}
                onChange={e => setFrequency(e.target.value as Frequency)}
              >
                <option>Monthly</option>
                <option>Quarterly</option>
                <option>Yearly</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Applicable Grade
              </label>
              <select
                className={inputClass}
                value={feeGrade}
                disabled={submitting}
                onChange={e => setFeeGrade(e.target.value)}
              >
                {grades.map(grade => (
                  <option key={grade}>{grade}</option>
                ))}
                <option>All Grades</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Amount (ETB)
              </label>
              <input
                required
                className={inputClass}
                type="number"
                min="0.01"
                step="0.01"
                value={feeAmount}
                disabled={submitting}
                onChange={e => setFeeAmount(e.target.value)}
                placeholder="Enter fee amount"
              />
            </div>

            <button
              className={buttonClass}
              type="submit"
              disabled={submitting}
            >
              {submitting ? 'Saving...' : 'Add Fee Structure'}
            </button>
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white xl:col-span-2">
            <div className="border-b border-slate-200 p-5">
              <h2 className="text-lg font-semibold">
                Configured Fee Structures
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Fees available for student invoicing.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-3">Fee</th>
                    <th className="p-3">Frequency</th>
                    <th className="p-3">Grade</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {fees.map(fee => (
                    <tr key={fee.id} className="border-t border-slate-100">
                      <td className="p-3 font-medium">{fee.name}</td>
                      <td className="p-3">{fee.frequency}</td>
                      <td className="p-3">{fee.grade}</td>
                      <td className="p-3">{money(fee.amount)}</td>
                      <td className="p-3">
                        <button
                          type="button"
                          disabled={!!deletingFeeId || submitting}
                          onClick={() => void removeFee(fee.id)}
                          className="text-red-600 hover:underline disabled:opacity-50"
                        >
                          {deletingFeeId === fee.id ? 'Deleting...' : 'Delete'}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {fees.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="p-8 text-center text-slate-500"
                      >
                        No fee structures configured yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {!loading && activeTab === 'invoices' && (
        <div className="space-y-6">
          <form
            onSubmit={addInvoice}
            className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <h2 className="text-lg font-semibold sm:col-span-2 xl:col-span-4">
              Create Student Invoice
            </h2>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Select Student
              </label>
              <select
                required
                className={inputClass}
                value={invoiceStudentId}
                disabled={submitting || students.length === 0}
                onChange={e => {
                  setInvoiceStudentId(e.target.value)
                  setSelectedFee('')
                  setInvoiceAmount('')
                }}
              >
                <option value="">Select a registered student</option>
                {students.map(student => (
                  <option key={student.id} value={student.id}>
                    {student.id} - {student.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Student Name
              </label>
              <input
                className={`${inputClass} bg-slate-50`}
                readOnly
                value={selectedStudent?.name || ''}
                placeholder="Automatically populated"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Grade
              </label>
              <input
                className={`${inputClass} bg-slate-50`}
                readOnly
                value={selectedStudent?.grade || ''}
                placeholder="Automatically populated"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Fee Type
              </label>
              <select
                required
                className={inputClass}
                value={selectedFee}
                disabled={submitting || !selectedStudent}
                onChange={e => {
                  setSelectedFee(e.target.value)
                  const fee = fees.find(item => item.id === e.target.value)
                  setInvoiceAmount(fee ? String(fee.amount) : '')
                }}
              >
                <option value="">Select fee</option>
                {availableFees.map(fee => (
                  <option key={fee.id} value={fee.id}>
                    {fee.name} - {fee.grade} ({fee.frequency})
                  </option>
                ))}
              </select>

              {selectedStudent && availableFees.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  No applicable fee structures exist for this student's grade.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Invoice Amount (ETB)
              </label>
              <input
                required
                className={canEditInvoiceAmount ? inputClass : `${inputClass} bg-slate-50`}
                type="number"
                min="0.01"
                step="0.01"
                value={invoiceAmount}
                readOnly={!canEditInvoiceAmount}
                disabled={submitting}
                onChange={e => setInvoiceAmount(e.target.value)}
                placeholder="Amount payable"
              />
              {!canEditInvoiceAmount && (
                <p className="mt-1 text-xs text-slate-500">
                  The amount is set by the fee structure. Only a school administrator can change it.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Due Date
              </label>
              <input
                required
                className={inputClass}
                type="date"
                value={dueDate}
                disabled={submitting}
                onChange={e => setDueDate(e.target.value)}
              />
            </div>

            <div className="flex items-end">
              <button
                className={buttonClass}
                type="submit"
                disabled={
                  submitting ||
                  !selectedStudent ||
                  !selectedFee ||
                  availableFees.length === 0
                }
              >
                {submitting ? 'Saving...' : 'Create Invoice'}
              </button>
            </div>

            {students.length === 0 && (
              <p className="text-sm text-amber-700 sm:col-span-2 xl:col-span-4">
                No registered students are available. Register students in Student Management before creating invoices.
              </p>
            )}
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h2 className="text-lg font-semibold">Student Invoices</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Invoice balances are calculated from recorded payments.
                </p>
              </div>
              <input
                className={`${inputClass} max-w-xs`}
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search invoices or students..."
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-3">Invoice No.</th>
                    <th className="p-3">Student</th>
                    <th className="p-3">Fee</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Paid</th>
                    <th className="p-3">Balance</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map(invoice => (
                    <tr key={invoice.id} className="border-t border-slate-100">
                      <td className="p-3 font-medium">{invoice.invoiceNo}</td>
                      <td className="p-3">
                        {invoice.studentName}
                        <span className="block text-xs text-slate-500">
                          {invoice.studentId} · {invoice.grade}
                        </span>
                      </td>
                      <td className="p-3">{invoice.feeName}</td>
                      <td className="p-3">{money(invoice.amount)}</td>
                      <td className="p-3">{money(invoice.paid)}</td>
                      <td className="p-3">{money(getBalance(invoice))}</td>
                      <td className="p-3">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            statusOf(invoice) === 'Paid'
                              ? 'bg-green-100 text-green-700'
                              : statusOf(invoice) === 'Partially Paid'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {statusOf(invoice)}
                        </span>
                      </td>
                      <td className="p-3">{invoice.dueDate}</td>
                    </tr>
                  ))}

                  {filteredInvoices.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="p-8 text-center text-slate-500"
                      >
                        No invoices found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {!loading && activeTab === 'payments' && (
        <div className="space-y-6">
          <form
            onSubmit={addPayment}
            className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 xl:grid-cols-3"
          >
            <h2 className="text-lg font-semibold sm:col-span-2 xl:col-span-3">
              Record Student Payment
            </h2>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Student Invoice
              </label>
              <select
                required
                className={inputClass}
                value={paymentInvoice}
                disabled={submitting}
                onChange={e => setPaymentInvoice(e.target.value)}
              >
                <option value="">Select invoice</option>
                {invoices
                  .filter(invoice => getBalance(invoice) > 0)
                  .map(invoice => (
                    <option key={invoice.id} value={invoice.invoiceNo}>
                      {invoice.invoiceNo} — {invoice.studentName} — Balance: {money(getBalance(invoice))}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Payment Amount (ETB)
              </label>
              <input
                required
                className={inputClass}
                type="number"
                min="0.01"
                max={selectedPaymentInvoice ? getBalance(selectedPaymentInvoice) : undefined}
                step="0.01"
                value={paymentAmount}
                disabled={submitting || !selectedPaymentInvoice}
                onChange={e => setPaymentAmount(e.target.value)}
                placeholder="Amount received"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Payment Method
              </label>
              <select
                className={inputClass}
                value={paymentMethod}
                disabled={submitting}
                onChange={e => setPaymentMethod(e.target.value)}
              >
                {[
                  'Cash',
                  'Bank Transfer',
                  'Mobile Banking',
                  'POS',
                  'Other',
                ].map(method => (
                  <option key={method}>{method}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Payment Date
              </label>
              <input
                required
                className={inputClass}
                type="date"
                value={paymentDate}
                disabled={submitting}
                onChange={e => setPaymentDate(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Reference Number (Optional)
              </label>
              <input
                className={inputClass}
                value={paymentReference}
                disabled={submitting}
                onChange={e => setPaymentReference(e.target.value)}
                placeholder="Receipt or transaction reference"
              />
            </div>

            <div className="flex items-end">
              <button
                className={buttonClass}
                type="submit"
                disabled={submitting || !selectedPaymentInvoice}
              >
                {submitting ? 'Processing...' : 'Record Payment'}
              </button>
            </div>

            {selectedPaymentInvoice && (
              <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800 sm:col-span-2 xl:col-span-3">
                Invoice balance: {money(getBalance(selectedPaymentInvoice))}
              </div>
            )}
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 p-5">
              <h2 className="text-lg font-semibold">Payment History</h2>
              <p className="mt-1 text-sm text-slate-500">
                Recorded payments retrieved from PostgreSQL.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Invoice</th>
                    <th className="p-3">Student</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Method</th>
                    <th className="p-3">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {[...payments]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map(payment => (
                      <tr key={payment.id} className="border-t border-slate-100">
                        <td className="p-3">{payment.date}</td>
                        <td className="p-3">{payment.invoiceNo}</td>
                        <td className="p-3">{payment.studentName}</td>
                        <td className="p-3 font-medium">
                          {money(payment.amount)}
                        </td>
                        <td className="p-3">{payment.method}</td>
                        <td className="p-3">{payment.reference || '—'}</td>
                      </tr>
                    ))}

                  {payments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500">
                        No payments recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Finance records are stored in PostgreSQL. Invoice balances are calculated
        from recorded payment transactions.
      </p>
    </div>
  )
}

export default Finance
