CREATE TABLE IF NOT EXISTS subjects (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    code VARCHAR(30) NOT NULL,

    category VARCHAR(20) NOT NULL
        CHECK (category IN ('Core', 'Elective', 'Practical', 'Religious', 'Other')),

    -- Grades this subject is taught in, e.g. {'Grade 1','Grade 2'}.
    grades TEXT[] NOT NULL
        CHECK (cardinality(grades) BETWEEN 1 AND 20),

    teacher VARCHAR(150) NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',

    status VARCHAR(20) NOT NULL DEFAULT 'Active'
        CHECK (status IN ('Active', 'Inactive')),

    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Subject codes must be unique regardless of letter case.
CREATE UNIQUE INDEX IF NOT EXISTS uq_subjects_code_lower
ON subjects (LOWER(code));

CREATE INDEX IF NOT EXISTS idx_subjects_status
ON subjects (status);
