CREATE TABLE IF NOT EXISTS attendance_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    attendance_date DATE NOT NULL,

    -- A student with attendance records cannot be deleted (the API returns
    -- "has dependent records" for this foreign key violation).
    student_id VARCHAR(30) NOT NULL
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE RESTRICT,

    -- Snapshot of the student's details when attendance was recorded.
    student_name VARCHAR(150) NOT NULL,
    grade VARCHAR(30) NOT NULL,
    section VARCHAR(30) NOT NULL,

    status VARCHAR(20) NOT NULL
        CHECK (status IN ('Present', 'Absent', 'Late', 'Excused')),

    remarks TEXT NOT NULL DEFAULT '',

    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- One record per student per day.
    CONSTRAINT uq_attendance_student_date UNIQUE (student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_date
ON attendance_records (attendance_date);

CREATE INDEX IF NOT EXISTS idx_attendance_grade_section
ON attendance_records (grade, section);
