-- Migration 008: Persistent application settings

CREATE TABLE IF NOT EXISTS app_settings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    category VARCHAR(30) NOT NULL UNIQUE
        CHECK (category IN ('school', 'academic', 'finance', 'system')),

    settings JSONB NOT NULL DEFAULT '{}'::jsonb,

    updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT app_settings_valid_json
        CHECK (jsonb_typeof(settings) = 'object')
);

-- Initialize default settings without overwriting existing values.

INSERT INTO app_settings (category, settings)
VALUES
(
    'school',
    '{
        "schoolName": "Yema School",
        "schoolAddress": "",
        "schoolPhone": "",
        "schoolEmail": "",
        "schoolWebsite": ""
    }'::jsonb
),
(
    'academic',
    '{
        "academicYear": "2026/2027",
        "currentTerm": "Term 1",
        "passMark": 50,
        "gradingSystem": "Percentage"
    }'::jsonb
),
(
    'finance',
    '{
        "currency": "ETB",
        "paymentMethods": ["Cash", "Bank Transfer", "Mobile Banking"],
        "receiptPrefix": "YEMA"
    }'::jsonb
),
(
    'system',
    '{
        "dateFormat": "DD/MM/YYYY",
        "language": "English",
        "notifications": true,
        "emailNotifications": false
    }'::jsonb
)
ON CONFLICT (category) DO NOTHING;
