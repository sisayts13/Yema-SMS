CREATE TABLE IF NOT EXISTS assessments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(150) NOT NULL,

    assessment_type VARCHAR(20) NOT NULL
        CHECK (assessment_type IN (
            'Quiz', 'Test', 'Assignment', 'Midterm',
            'Final Exam', 'Project', 'Practical'
        )),

    academic_year VARCHAR(20) NOT NULL,

    term VARCHAR(20) NOT NULL
        CHECK (term IN ('Term 1', 'Term 2', 'Term 3', 'Semester 1', 'Semester 2')),

    grade VARCHAR(30) NOT NULL,

    subject_id BIGINT NOT NULL
        REFERENCES subjects(id) ON DELETE RESTRICT,

    assessment_date DATE NOT NULL,
    max_marks NUMERIC(8, 2) NOT NULL CHECK (max_marks > 0),
    pass_mark NUMERIC(8, 2) NOT NULL CHECK (pass_mark >= 0),

    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_assessments_pass_mark CHECK (pass_mark <= max_marks)
);

-- Same title cannot repeat for a grade, subject, term and academic year.
CREATE UNIQUE INDEX IF NOT EXISTS uq_assessments_identity
ON assessments (academic_year, term, grade, subject_id, LOWER(title));

CREATE INDEX IF NOT EXISTS idx_assessments_date
ON assessments (assessment_date DESC);

CREATE TABLE IF NOT EXISTS assessment_results (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    -- An assessment with results cannot be deleted (the API returns
    -- "has recorded student results" for this foreign key violation).
    assessment_id BIGINT NOT NULL
        REFERENCES assessments(id) ON DELETE RESTRICT,

    student_id VARCHAR(30) NOT NULL
        REFERENCES students(student_id) ON UPDATE CASCADE ON DELETE RESTRICT,

    student_name VARCHAR(150) NOT NULL,
    marks NUMERIC(8, 2) NOT NULL CHECK (marks >= 0),

    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- One result per student per assessment.
    CONSTRAINT uq_results_assessment_student UNIQUE (assessment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_results_student
ON assessment_results (student_id);
