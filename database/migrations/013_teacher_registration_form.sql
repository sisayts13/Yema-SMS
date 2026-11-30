-- Teacher registration form fields (Yema bilingual teacher registration form).
-- Existing teachers keep working: every new column is optional.
ALTER TABLE teachers
  ADD COLUMN IF NOT EXISTS fayda_no VARCHAR(40),
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS address VARCHAR(250),
  ADD COLUMN IF NOT EXISTS emergency_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS emergency_phone VARCHAR(30),
  ADD COLUMN IF NOT EXISTS photo TEXT,
  ADD COLUMN IF NOT EXISTS field_of_study VARCHAR(150),
  ADD COLUMN IF NOT EXISTS institution VARCHAR(150),
  ADD COLUMN IF NOT EXISTS graduation_year INTEGER
    CHECK (graduation_year IS NULL OR graduation_year BETWEEN 1950 AND 2100),
  ADD COLUMN IF NOT EXISTS license_no VARCHAR(60),
  ADD COLUMN IF NOT EXISTS position VARCHAR(100),
  ADD COLUMN IF NOT EXISTS employment_type VARCHAR(20)
    CHECK (employment_type IS NULL OR employment_type IN ('Permanent', 'Contract', 'Part-time', 'Probation')),
  ADD COLUMN IF NOT EXISTS department VARCHAR(100),
  ADD COLUMN IF NOT EXISTS salary NUMERIC(12, 2) CHECK (salary IS NULL OR salary >= 0),
  ADD COLUMN IF NOT EXISTS years_experience INTEGER CHECK (years_experience IS NULL OR years_experience BETWEEN 0 AND 60),
  ADD COLUMN IF NOT EXISTS previous_school VARCHAR(150),
  ADD COLUMN IF NOT EXISTS previous_position VARCHAR(100),
  ADD COLUMN IF NOT EXISTS doc_cv BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS doc_certificates BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS doc_transcript BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS doc_license BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS doc_experience BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS doc_id BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS bank_account_no VARCHAR(40),
  ADD COLUMN IF NOT EXISTS applicant_name VARCHAR(150),
  ADD COLUMN IF NOT EXISTS registration_date DATE,
  ADD COLUMN IF NOT EXISTS received_by VARCHAR(120),
  ADD COLUMN IF NOT EXISTS interview_result VARCHAR(20)
    CHECK (interview_result IS NULL OR interview_result IN ('Pending', 'Passed', 'Failed', 'Not required')),
  ADD COLUMN IF NOT EXISTS document_verification VARCHAR(20)
    CHECK (document_verification IS NULL OR document_verification IN ('Pending', 'Verified', 'Incomplete')),
  ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20)
    CHECK (approval_status IS NULL OR approval_status IN ('Pending', 'Approved', 'Rejected')),
  ADD COLUMN IF NOT EXISTS authorized_by VARCHAR(150);
