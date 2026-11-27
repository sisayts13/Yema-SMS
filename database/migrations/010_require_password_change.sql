ALTER TABLE users
ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT TRUE;

-- Require all existing users, including administrators,
-- to change their password at their next login.
UPDATE users
SET must_change_password = TRUE;

COMMENT ON COLUMN users.must_change_password IS
'Requires the user to change their password before accessing the system.';