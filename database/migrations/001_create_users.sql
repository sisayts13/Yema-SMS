-- Users who can sign in to Yema.
-- Roles: school_admin, registrar, teacher, accountant.
-- (Role enforcement in the API is added separately.)

CREATE TABLE IF NOT EXISTS users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username VARCHAR(50) NOT NULL,
    email VARCHAR(255),
    full_name VARCHAR(150) NOT NULL,
    password_hash TEXT NOT NULL,

    role VARCHAR(30) NOT NULL DEFAULT 'teacher'
        CHECK (role IN ('school_admin', 'registrar', 'teacher', 'accountant')),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Login looks users up by username or email, ignoring letter case.
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower
ON users (LOWER(username));

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
ON users (LOWER(email))
WHERE email IS NOT NULL;
