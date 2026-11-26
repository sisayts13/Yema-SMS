
CREATE TABLE IF NOT EXISTS students (
    student_id VARCHAR(30) PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    gender VARCHAR(10) NOT NULL
        CHECK (gender IN ('Male', 'Female')),

    grade VARCHAR(30) NOT NULL,
    section VARCHAR(30) NOT NULL,
    admission_date DATE NOT NULL,

    guardian_name VARCHAR(150) NOT NULL,
    guardian_phone VARCHAR(30) NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'Transferred', 'Withdrawn')),

    payment_status VARCHAR(10) NOT NULL DEFAULT 'Unpaid'
        CHECK (payment_status IN ('Paid', 'Unpaid')),

    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Prevent duplicate student IDs regardless of letter case.
CREATE UNIQUE INDEX IF NOT EXISTS uq_students_student_id_lower
ON students (LOWER(student_id));

-- Support directory filtering.
CREATE INDEX IF NOT EXISTS idx_students_grade
ON students (grade);

CREATE INDEX IF NOT EXISTS idx_students_status
ON students (status);

CREATE INDEX IF NOT EXISTS idx_students_payment_status
ON students (payment_status);
