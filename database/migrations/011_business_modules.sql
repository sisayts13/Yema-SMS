-- Business modules: classes and timetable, scholarships, receipts, cash
-- closing, income, expenses and vouchers, cash book, budgets, procurement,
-- supplier bills, staff, payroll, leave, admissions, inventory, transport,
-- library, announcements, events and a general audit log.

-- ---------------------------------------------------------------------------
-- Academics: classes and timetable
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS classes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year VARCHAR(20) NOT NULL,
    grade VARCHAR(30) NOT NULL,
    section VARCHAR(30) NOT NULL,
    homeroom_teacher_id VARCHAR(30)
        REFERENCES teachers(teacher_id) ON UPDATE CASCADE ON DELETE SET NULL,
    room VARCHAR(50) NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 40 CHECK (capacity > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_classes UNIQUE (academic_year, grade, section)
);

CREATE TABLE IF NOT EXISTS timetable_slots (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    class_id BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    period SMALLINT NOT NULL CHECK (period BETWEEN 1 AND 12),
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    subject_id BIGINT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
    teacher_id VARCHAR(30)
        REFERENCES teachers(teacher_id) ON UPDATE CASCADE ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_timetable_time CHECK (end_time > start_time),
    CONSTRAINT uq_timetable_class_slot UNIQUE (class_id, day_of_week, period)
);

-- ---------------------------------------------------------------------------
-- Finance: scholarships, discounts on invoices, receipts, cash closing
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS scholarships (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id VARCHAR(30) NOT NULL
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL
        CHECK (kind IN ('Sibling', 'Staff Child', 'Sponsored', 'Merit', 'Other')),
    discount_type VARCHAR(10) NOT NULL CHECK (discount_type IN ('Percent', 'Fixed')),
    discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
    reason VARCHAR(255) NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    approved_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_scholarship_percent
        CHECK (discount_type <> 'Percent' OR discount_value <= 100)
);

CREATE INDEX IF NOT EXISTS idx_scholarships_student ON scholarships (student_id);

ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS discount_reason VARCHAR(255) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS installment_group VARCHAR(40);

CREATE SEQUENCE IF NOT EXISTS receipt_number_seq;

ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS receipt_no VARCHAR(30)
        DEFAULT ('RCT-' || LPAD(nextval('receipt_number_seq')::text, 6, '0'));

UPDATE payments
SET receipt_no = 'RCT-' || LPAD(nextval('receipt_number_seq')::text, 6, '0')
WHERE receipt_no IS NULL;

ALTER TABLE payments ALTER COLUMN receipt_no SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_receipt_no ON payments (receipt_no);

CREATE TABLE IF NOT EXISTS cash_closings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    closing_date DATE NOT NULL UNIQUE,
    expected_cash NUMERIC(12, 2) NOT NULL,
    counted_cash NUMERIC(12, 2) NOT NULL CHECK (counted_cash >= 0),
    difference NUMERIC(12, 2) NOT NULL,
    note VARCHAR(255) NOT NULL DEFAULT '',
    closed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reminder_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_id BIGINT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    channel VARCHAR(20) NOT NULL
        CHECK (channel IN ('SMS', 'Phone Call', 'Telegram', 'In Person', 'Other')),
    message VARCHAR(500) NOT NULL DEFAULT '',
    sent_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- Expenses and budgets
-- ---------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS voucher_number_seq;

CREATE TABLE IF NOT EXISTS expenses (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    -- Payment voucher number: PV-000001, PV-000002, ...
    voucher_no VARCHAR(30) NOT NULL UNIQUE
        DEFAULT ('PV-' || LPAD(nextval('voucher_number_seq')::text, 6, '0')),

    -- Expenses entered by the accountant wait for the administrator.
    status VARCHAR(10) NOT NULL DEFAULT 'Approved'
        CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    category VARCHAR(30) NOT NULL
        CHECK (category IN (
            'Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport',
            'Rent', 'Marketing', 'Equipment', 'Other'
        )),
    description VARCHAR(255) NOT NULL,
    vendor VARCHAR(150) NOT NULL DEFAULT '',
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    expense_date DATE NOT NULL,
    payment_method VARCHAR(20) NOT NULL DEFAULT 'Cash'
        CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other')),
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (expense_date DESC);

CREATE TABLE IF NOT EXISTS budgets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year VARCHAR(20) NOT NULL,
    category VARCHAR(30) NOT NULL
        CHECK (category IN (
            'Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport',
            'Rent', 'Marketing', 'Equipment', 'Other'
        )),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_budgets UNIQUE (academic_year, category)
);

-- Other income: registration, uniform and book sales, donations, canteen,
-- hall rental. Fee payments stay in the invoices and payments tables.
-- Income needs no approval.
CREATE SEQUENCE IF NOT EXISTS income_number_seq;

CREATE TABLE IF NOT EXISTS income_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    receipt_no VARCHAR(30) NOT NULL UNIQUE
        DEFAULT ('INC-' || LPAD(nextval('income_number_seq')::text, 6, '0')),
    source VARCHAR(30) NOT NULL
        CHECK (source IN (
            'Registration', 'Uniform Sales', 'Book Sales', 'Donation',
            'Canteen', 'Facility Rental', 'Event', 'Other'
        )),
    description VARCHAR(255) NOT NULL,
    received_from VARCHAR(150) NOT NULL DEFAULT '',
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    income_date DATE NOT NULL,
    payment_method VARCHAR(20) NOT NULL DEFAULT 'Cash'
        CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other')),
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_income_date ON income_records (income_date DESC);

-- Cash book: the cash box, petty cash and bank accounts.
CREATE TABLE IF NOT EXISTS cash_accounts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    account_type VARCHAR(12) NOT NULL
        CHECK (account_type IN ('Cash', 'Petty Cash', 'Bank')),
    bank_name VARCHAR(100) NOT NULL DEFAULT '',
    account_number VARCHAR(50) NOT NULL DEFAULT '',
    opening_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cash_transactions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id BIGINT NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
    txn_date DATE NOT NULL,
    txn_type VARCHAR(12) NOT NULL CHECK (txn_type IN ('Deposit', 'Withdrawal')),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    description VARCHAR(255) NOT NULL,
    reference VARCHAR(100) NOT NULL DEFAULT '',
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cash_txn_account ON cash_transactions (account_id, txn_date);

-- ---------------------------------------------------------------------------
-- Procurement: suppliers, purchase orders, supplier bills
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS suppliers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(150) NOT NULL UNIQUE,
    contact_person VARCHAR(150) NOT NULL DEFAULT '',
    phone VARCHAR(30) NOT NULL DEFAULT '',
    email VARCHAR(255) NOT NULL DEFAULT '',
    address VARCHAR(255) NOT NULL DEFAULT '',
    tin_number VARCHAR(30) NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE SEQUENCE IF NOT EXISTS po_number_seq;

CREATE TABLE IF NOT EXISTS purchase_orders (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    po_no VARCHAR(30) NOT NULL UNIQUE
        DEFAULT ('PO-' || LPAD(nextval('po_number_seq')::text, 6, '0')),
    supplier_id BIGINT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    order_date DATE NOT NULL,
    expected_date DATE,
    status VARCHAR(12) NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Pending', 'Approved', 'Rejected', 'Received', 'Cancelled')),
    notes VARCHAR(500) NOT NULL DEFAULT '',
    total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    po_id BIGINT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    item_name VARCHAR(150) NOT NULL,
    -- When set, receiving the order adds this quantity to the stock.
    inventory_item_id BIGINT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(12, 2) NOT NULL CHECK (unit_cost >= 0)
);

CREATE SEQUENCE IF NOT EXISTS bill_number_seq;

CREATE TABLE IF NOT EXISTS supplier_bills (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bill_no VARCHAR(30) NOT NULL UNIQUE
        DEFAULT ('BILL-' || LPAD(nextval('bill_number_seq')::text, 6, '0')),
    supplier_id BIGINT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    po_id BIGINT REFERENCES purchase_orders(id) ON DELETE SET NULL,
    supplier_ref VARCHAR(60) NOT NULL DEFAULT '',
    category VARCHAR(30) NOT NULL DEFAULT 'Supplies'
        CHECK (category IN (
            'Salaries', 'Utilities', 'Supplies', 'Maintenance', 'Transport',
            'Rent', 'Marketing', 'Equipment', 'Other'
        )),
    description VARCHAR(255) NOT NULL DEFAULT '',
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    bill_date DATE NOT NULL,
    due_date DATE NOT NULL,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bill_payments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bill_id BIGINT NOT NULL REFERENCES supplier_bills(id) ON DELETE RESTRICT,
    expense_id BIGINT REFERENCES expenses(id) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    method VARCHAR(20) NOT NULL
        CHECK (method IN ('Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Other')),
    payment_date DATE NOT NULL,
    reference VARCHAR(100) NOT NULL DEFAULT '',
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- Staff, payroll and leave
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS staff (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    staff_code VARCHAR(30) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    position VARCHAR(100) NOT NULL,
    department VARCHAR(30) NOT NULL
        CHECK (department IN (
            'Teaching', 'Administration', 'Finance', 'Support', 'Security', 'Transport'
        )),
    phone VARCHAR(30) NOT NULL DEFAULT '',
    hire_date DATE NOT NULL,
    base_salary NUMERIC(12, 2) NOT NULL CHECK (base_salary >= 0),
    allowances NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (allowances >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'On Leave', 'Resigned')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payroll_runs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pay_month CHAR(7) NOT NULL UNIQUE CHECK (pay_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
    status VARCHAR(10) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Paid')),
    paid_on DATE,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payslips (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id BIGINT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
    staff_id BIGINT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
    staff_code VARCHAR(30) NOT NULL,
    staff_name VARCHAR(150) NOT NULL,
    position VARCHAR(100) NOT NULL,
    base_salary NUMERIC(12, 2) NOT NULL,
    allowances NUMERIC(12, 2) NOT NULL,
    gross NUMERIC(12, 2) NOT NULL,
    income_tax NUMERIC(12, 2) NOT NULL,
    pension_employee NUMERIC(12, 2) NOT NULL,
    pension_employer NUMERIC(12, 2) NOT NULL,
    net NUMERIC(12, 2) NOT NULL,
    CONSTRAINT uq_payslip UNIQUE (run_id, staff_id)
);

CREATE TABLE IF NOT EXISTS leave_requests (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    staff_id BIGINT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    leave_type VARCHAR(20) NOT NULL
        CHECK (leave_type IN ('Annual', 'Sick', 'Maternity', 'Unpaid', 'Other')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason VARCHAR(255) NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

-- ---------------------------------------------------------------------------
-- Admissions
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS admissions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    applicant_name VARCHAR(150) NOT NULL,
    gender VARCHAR(10) NOT NULL CHECK (gender IN ('Male', 'Female')),
    birth_date DATE,
    grade_applied VARCHAR(30) NOT NULL,
    guardian_name VARCHAR(150) NOT NULL,
    guardian_phone VARCHAR(30) NOT NULL,
    email VARCHAR(255) NOT NULL DEFAULT '',
    status VARCHAR(12) NOT NULL DEFAULT 'Applied'
        CHECK (status IN ('Applied', 'Interview', 'Accepted', 'Rejected', 'Enrolled')),
    entrance_score NUMERIC(6, 2) CHECK (entrance_score IS NULL OR entrance_score >= 0),
    interview_date DATE,
    notes VARCHAR(500) NOT NULL DEFAULT '',
    student_id VARCHAR(30) REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------------
-- Inventory, transport and library
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS inventory_items (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(20) NOT NULL
        CHECK (category IN (
            'Textbooks', 'Uniforms', 'Stationery', 'Furniture', 'Electronics',
            'Sports', 'Cleaning', 'Other'
        )),
    sku VARCHAR(50) NOT NULL UNIQUE,
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
    reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
    unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
    location VARCHAR(100) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inventory_movements (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    item_id BIGINT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    change INTEGER NOT NULL CHECK (change <> 0),
    reason VARCHAR(255) NOT NULL DEFAULT '',
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transport_routes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    vehicle VARCHAR(50) NOT NULL DEFAULT '',
    driver_name VARCHAR(150) NOT NULL DEFAULT '',
    driver_phone VARCHAR(30) NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 30 CHECK (capacity > 0),
    monthly_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transport_assignments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    route_id BIGINT NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
    student_id VARCHAR(30) NOT NULL UNIQUE
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE CASCADE,
    pickup_point VARCHAR(150) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS library_books (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    author VARCHAR(150) NOT NULL DEFAULT '',
    isbn VARCHAR(30) NOT NULL DEFAULT '',
    category VARCHAR(80) NOT NULL DEFAULT '',
    copies INTEGER NOT NULL DEFAULT 1 CHECK (copies >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS library_loans (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    book_id BIGINT NOT NULL REFERENCES library_books(id) ON DELETE RESTRICT,
    student_id VARCHAR(30) NOT NULL
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    borrowed_on DATE NOT NULL,
    due_on DATE NOT NULL,
    returned_on DATE,
    fine NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (fine >= 0),
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_loan_dates CHECK (due_on >= borrowed_on)
);

CREATE INDEX IF NOT EXISTS idx_loans_open ON library_loans (book_id) WHERE returned_on IS NULL;

-- ---------------------------------------------------------------------------
-- Communication and audit
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS announcements (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    audience VARCHAR(20) NOT NULL DEFAULT 'Everyone'
        CHECK (audience IN ('Everyone', 'Staff', 'Parents', 'Students')),
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS school_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    event_type VARCHAR(20) NOT NULL DEFAULT 'Event'
        CHECK (event_type IN ('Exam', 'Holiday', 'Meeting', 'Event', 'Deadline')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_event_dates CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    username VARCHAR(100) NOT NULL DEFAULT '',
    action VARCHAR(20) NOT NULL,
    entity VARCHAR(50) NOT NULL,
    entity_id VARCHAR(50) NOT NULL DEFAULT '',
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
