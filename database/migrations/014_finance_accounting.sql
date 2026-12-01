-- Finance & Accounting upgrade: double-entry ledger (chart of accounts,
-- journals, fiscal periods, bank reconciliation), fee setup and assignment,
-- discount requests, payment reversals/refunds, invoice cancel/adjust,
-- and the Cashier and Auditor roles.

-- ---------------------------------------------------------------- roles ---
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'users'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('school_admin', 'registrar', 'teacher', 'accountant', 'cashier', 'auditor'));

-- ------------------------------------------------------- fee structures ---
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'fee_structures'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%Tuition%'
  LOOP
    EXECUTE format('ALTER TABLE fee_structures DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE fee_structures ADD CONSTRAINT fee_structures_name_check
  CHECK (name IN ('Tuition', 'Transport', 'Books', 'Uniform', 'Meals', 'Penalty',
                  'Registration', 'Examination', 'Other'));

ALTER TABLE fee_structures
  ADD COLUMN IF NOT EXISTS academic_year VARCHAR(20) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS fee_type VARCHAR(10) NOT NULL DEFAULT 'Fixed'
    CHECK (fee_type IN ('Fixed', 'Variable')),
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS fee_structure_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fee_structure_id BIGINT NOT NULL REFERENCES fee_structures(id) ON DELETE CASCADE,
    old_amount NUMERIC(12, 2) NOT NULL,
    new_amount NUMERIC(12, 2) NOT NULL,
    changed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS fee_assignments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id VARCHAR(30) NOT NULL
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE CASCADE,
    fee_structure_id BIGINT NOT NULL REFERENCES fee_structures(id) ON DELETE CASCADE,
    -- Used for variable fees (otherwise the structure amount applies).
    custom_amount NUMERIC(12, 2) CHECK (custom_amount IS NULL OR custom_amount > 0),
    note VARCHAR(255) NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Stopped')),
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (student_id, fee_structure_id)
);

-- One row: grace period and late penalty rules.
CREATE TABLE IF NOT EXISTS fee_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    grace_days INTEGER NOT NULL DEFAULT 0 CHECK (grace_days BETWEEN 0 AND 365),
    penalty_type VARCHAR(10) NOT NULL DEFAULT 'None' CHECK (penalty_type IN ('None', 'Percent', 'Fixed')),
    penalty_value NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (penalty_value >= 0)
);

INSERT INTO fee_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------- invoices ---
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS billing_period VARCHAR(20),
  ADD COLUMN IF NOT EXISTS penalty_for BIGINT REFERENCES invoices(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_period
  ON invoices (student_id, fee_structure_id, billing_period)
  WHERE billing_period IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_penalty_for
  ON invoices (penalty_for) WHERE penalty_for IS NOT NULL;

CREATE TABLE IF NOT EXISTS invoice_cancellations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_no VARCHAR(30) NOT NULL,
    student_id VARCHAR(30) NOT NULL,
    student_name VARCHAR(150) NOT NULL,
    fee_name VARCHAR(30) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reason VARCHAR(255) NOT NULL,
    cancelled_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoice_adjustments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_no VARCHAR(30) NOT NULL,
    student_id VARCHAR(30) NOT NULL,
    old_amount NUMERIC(12, 2) NOT NULL,
    new_amount NUMERIC(12, 2) NOT NULL,
    reason VARCHAR(255) NOT NULL,
    adjusted_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    adjusted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Refuse a second payment with the same reference (only if existing data is clean).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM payments WHERE reference <> ''
    GROUP BY LOWER(reference) HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_reference
      ON payments (LOWER(reference)) WHERE reference <> '';
  END IF;
END $$;

-- ------------------------------------------- reversals, refunds, discounts ---
CREATE TABLE IF NOT EXISTS payment_reversals (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('Reversal', 'Refund')),
    status VARCHAR(10) NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    payment_id BIGINT NOT NULL,
    receipt_no VARCHAR(30) NOT NULL,
    invoice_id BIGINT NOT NULL,
    invoice_no VARCHAR(30) NOT NULL,
    student_id VARCHAR(30) NOT NULL,
    student_name VARCHAR(150) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    method VARCHAR(20) NOT NULL,
    payment_date DATE NOT NULL,
    reference VARCHAR(100) NOT NULL DEFAULT '',
    reason VARCHAR(255) NOT NULL,
    requested_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_reversals_pending
  ON payment_reversals (payment_id) WHERE status = 'Pending';

CREATE TABLE IF NOT EXISTS discount_requests (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id VARCHAR(30) NOT NULL
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL
        CHECK (kind IN ('Sibling', 'Staff Child', 'Sponsored', 'Merit', 'Other', 'Fee Waiver')),
    discount_type VARCHAR(10) NOT NULL CHECK (discount_type IN ('Percent', 'Fixed')),
    discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
    -- Set for a fee waiver on one existing invoice; empty for a standing discount.
    invoice_id BIGINT REFERENCES invoices(id) ON DELETE SET NULL,
    reason VARCHAR(255) NOT NULL,
    document_note VARCHAR(255) NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    requested_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_discount_request_percent
        CHECK (discount_type <> 'Percent' OR discount_value <= 100)
);

-- ------------------------------------------------- double-entry ledger ---
CREATE TABLE IF NOT EXISTS accounts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    type VARCHAR(10) NOT NULL CHECK (type IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
    description VARCHAR(255) NOT NULL DEFAULT '',
    is_bank BOOLEAN NOT NULL DEFAULT FALSE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO accounts (code, name, type, is_bank, is_system) VALUES
  ('1000', 'Cash on Hand', 'Asset', FALSE, TRUE),
  ('1010', 'Petty Cash', 'Asset', FALSE, TRUE),
  ('1100', 'Bank Accounts', 'Asset', TRUE, TRUE),
  ('1110', 'Mobile Banking', 'Asset', TRUE, TRUE),
  ('1200', 'Student Fees Receivable', 'Asset', FALSE, TRUE),
  ('2100', 'Accounts Payable (Suppliers)', 'Liability', FALSE, TRUE),
  ('3000', 'Opening Balance Equity', 'Equity', FALSE, TRUE),
  ('3100', 'Other Funding / Capital', 'Equity', FALSE, TRUE),
  ('4100', 'Tuition Fees', 'Income', FALSE, TRUE),
  ('4110', 'Transport Fees', 'Income', FALSE, TRUE),
  ('4120', 'Books and Materials', 'Income', FALSE, TRUE),
  ('4130', 'Registration Fees', 'Income', FALSE, TRUE),
  ('4140', 'Examination Fees', 'Income', FALSE, TRUE),
  ('4150', 'Uniform Sales', 'Income', FALSE, TRUE),
  ('4160', 'Meals and Canteen', 'Income', FALSE, TRUE),
  ('4170', 'Late Payment Penalties', 'Income', FALSE, TRUE),
  ('4190', 'Other Student Fees', 'Income', FALSE, TRUE),
  ('4210', 'Donations', 'Income', FALSE, TRUE),
  ('4220', 'Facility Rental', 'Income', FALSE, TRUE),
  ('4230', 'School Events', 'Income', FALSE, TRUE),
  ('4290', 'Other Income', 'Income', FALSE, TRUE),
  ('4900', 'Discounts and Scholarships', 'Income', FALSE, TRUE),
  ('5100', 'Salaries', 'Expense', FALSE, TRUE),
  ('5200', 'Utilities', 'Expense', FALSE, TRUE),
  ('5300', 'Supplies and Materials', 'Expense', FALSE, TRUE),
  ('5400', 'Maintenance', 'Expense', FALSE, TRUE),
  ('5500', 'Transport and Fuel', 'Expense', FALSE, TRUE),
  ('5600', 'Rent', 'Expense', FALSE, TRUE),
  ('5700', 'Marketing', 'Expense', FALSE, TRUE),
  ('5800', 'Equipment', 'Expense', FALSE, TRUE),
  ('5900', 'Other Expenses', 'Expense', FALSE, TRUE)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS fiscal_periods (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
    closed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_fiscal_period_dates CHECK (start_date <= end_date)
);

CREATE SEQUENCE IF NOT EXISTS journal_number_seq;

CREATE TABLE IF NOT EXISTS journal_entries (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_no VARCHAR(30) NOT NULL UNIQUE
        DEFAULT ('JV-' || LPAD(nextval('journal_number_seq')::text, 6, '0')),
    entry_date DATE NOT NULL,
    description VARCHAR(255) NOT NULL,
    -- Auto = posted from a transaction, Manual = journal voucher, Reversal = undoes another entry.
    kind VARCHAR(10) NOT NULL DEFAULT 'Manual' CHECK (kind IN ('Auto', 'Manual', 'Reversal')),
    status VARCHAR(10) NOT NULL DEFAULT 'Posted'
        CHECK (status IN ('Pending', 'Posted', 'Reversed', 'Rejected')),
    source_key VARCHAR(60),
    source_hash VARCHAR(40),
    reverses_id BIGINT REFERENCES journal_entries(id) ON DELETE SET NULL,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    decided_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_source_posted
  ON journal_entries (source_key) WHERE source_key IS NOT NULL AND status = 'Posted';
CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries (entry_date);

CREATE TABLE IF NOT EXISTS bank_reconciliations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    statement_date DATE NOT NULL,
    statement_balance NUMERIC(14, 2) NOT NULL,
    cleared_count INTEGER NOT NULL DEFAULT 0,
    note VARCHAR(255) NOT NULL DEFAULT '',
    reconciled_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS journal_lines (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entry_id BIGINT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    debit NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    memo VARCHAR(255) NOT NULL DEFAULT '',
    cleared_on DATE,
    reconciliation_id BIGINT REFERENCES bank_reconciliations(id) ON DELETE SET NULL,
    CONSTRAINT chk_journal_line_one_side
        CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines (entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines (account_id);

-- Every journal entry must balance when the transaction commits.
CREATE OR REPLACE FUNCTION trg_journal_balanced() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    v_debit NUMERIC;
    v_credit NUMERIC;
BEGIN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0)
    INTO v_debit, v_credit
    FROM journal_lines WHERE entry_id = NEW.entry_id;

    IF v_debit <> v_credit THEN
        RAISE EXCEPTION 'Journal entry % is not balanced (debit %, credit %)',
            NEW.entry_id, v_debit, v_credit USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS journal_lines_balanced ON journal_lines;
CREATE CONSTRAINT TRIGGER journal_lines_balanced
AFTER INSERT OR UPDATE OF debit, credit ON journal_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION trg_journal_balanced();
