import { Router, Request, Response } from 'express'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'

const router = Router()

const allowedKeys: Record<string, string[]> = {
  school: ['schoolName', 'schoolAddress', 'schoolPhone', 'schoolEmail', 'schoolWebsite'],
  academic: ['academicYear', 'currentTerm', 'passMark', 'gradingSystem'],
  finance: ['currency', 'paymentMethods', 'receiptPrefix'],
  system: ['dateFormat', 'language', 'notifications', 'emailNotifications'],
}

function validateSettings(category: string, settings: unknown): string | null {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return 'Settings must be a JSON object.'
  }

  const values = settings as Record<string, unknown>
  const keys = allowedKeys[category]

  if (Object.keys(values).some((key) => !keys.includes(key))) {
    return 'One or more setting fields are not supported.'
  }

  const stringFields: Record<string, string[]> = {
    school: ['schoolName', 'schoolAddress', 'schoolPhone', 'schoolEmail', 'schoolWebsite'],
    academic: ['academicYear', 'currentTerm', 'gradingSystem'],
    finance: ['currency', 'receiptPrefix'],
    system: ['dateFormat', 'language'],
  }

  for (const key of stringFields[category] || []) {
    if (typeof values[key] !== 'string') {
      return `${key} must be a string.`
    }
  }

  if (category === 'academic') {
    const mark = values.passMark
    if (typeof mark !== 'number' || mark < 0 || mark > 100) {
      return 'Pass mark must be a number between 0 and 100.'
    }
  }

  if (category === 'finance') {
    if (!Array.isArray(values.paymentMethods) ||
        !values.paymentMethods.every((item) =>
          ['Cash', 'Bank Transfer', 'Mobile Banking', 'POS', 'Cheque', 'Other'].includes(item)
        )) {
      return 'Invalid payment methods.'
    }

    if (!['ETB', 'USD'].includes(values.currency as string)) {
      return 'Unsupported currency.'
    }
  }

  if (category === 'system') {
    if (typeof values.notifications !== 'boolean' ||
        typeof values.emailNotifications !== 'boolean') {
      return 'Notification settings must be true or false.'
    }

    if (!['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].includes(values.dateFormat as string)) {
      return 'Unsupported date format.'
    }

    if (!['English', 'Amharic', 'Afaan Oromo'].includes(values.language as string)) {
      return 'Unsupported language.'
    }
  }

  return null
}

// All authenticated users can read application settings.
router.get('/', authenticate, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT category, settings FROM app_settings ORDER BY category'
    )

    const settings: Record<string, unknown> = {}

    for (const row of result.rows) {
      settings[row.category] = row.settings
    }

    return res.json({ success: true, settings })
  } catch (error) {
    console.error('Load settings error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to load application settings.',
    })
  }
})

// Only school administrators can change application settings.
router.put('/:category', authenticate, async (req: Request, res: Response) => {
  try {
    const user = res.locals.authUser

    if (user?.role !== 'school_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only school administrators can update settings.',
      })
    }

    const category = String(req.params.category)
    const { settings } = req.body

    if (!Object.prototype.hasOwnProperty.call(allowedKeys, category)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid settings category.',
      })
    }

    const validationError = validateSettings(category, settings)

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      })
    }

    const result = await pool.query(
      `INSERT INTO app_settings (category, settings, updated_by)
       VALUES ($1, $2::jsonb, $3)
       ON CONFLICT (category)
       DO UPDATE SET
         settings = EXCLUDED.settings,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP
       RETURNING category, settings`,
      [category, JSON.stringify(settings), user.id]
    )

    return res.json({
      success: true,
      message: 'Settings saved successfully.',
      data: result.rows[0],
    })
  } catch (error) {
    console.error('Save settings error:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to save settings.',
    })
  }
})

export default router