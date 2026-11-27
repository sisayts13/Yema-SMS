CREATE TABLE IF NOT EXISTS teachers (
    teacher_id VARCHAR(30) PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    gender VARCHAR(30) NOT NULL,
    phone VARCHAR(30) NOT NULL,

    -- The API stores an empty string when no email is given.
    email VARCHAR(255) NOT NULL DEFAULT '',

    qualification VARCHAR(150) NOT NULL,
    specialization VARCHAR(150) NOT NULL,
    subjects TEXT NOT NULL,
    grades TEXT NOT NULL,
    employment_date DATE NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'On Leave', 'Resigned')),

    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Prevent duplicate teacher IDs regardless of letter case.
CREATE UNIQUE INDEX IF NOT EXISTS uq_teachers_teacher_id_lower
ON teachers (LOWER(teacher_id));

CREATE INDEX IF NOT EXISTS idx_teachers_status
ON teachers (status);
