import express, { NextFunction, Request, Response } from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import { pool } from './config/database'

import authRoutes from './routes/auth.routes'
import studentsRoutes from './routes/students.routes'
import teachersRoutes from './routes/teachers.routes'
import subjectsRoutes from './routes/subjects.routes'
import attendanceRoutes from './routes/attendance.routes'
import assessmentsRoutes from './routes/assessments.routes'
import financeRoutes from './routes/finance.routes'
import reportsRoutes from './routes/reports.routes'
import settingsRoutes from './routes/settings.routes'
import usersRoutes from './routes/users.routes'
import dashboardRoutes from './routes/dashboard.routes'
import academicsRoutes from './routes/academics.routes'
import feeToolsRoutes from './routes/fee-tools.routes'
import accountingRoutes from './routes/accounting.routes'
import procurementRoutes from './routes/procurement.routes'
import inventoryRoutes from './routes/inventory.routes'
import hrRoutes from './routes/hr.routes'
import admissionsRoutes from './routes/admissions.routes'
import operationsRoutes from './routes/operations.routes'
import communicationRoutes from './routes/communication.routes'
import auditRoutes from './routes/audit.routes'
import glRoutes from './routes/gl.routes'
import feeSetupRoutes from './routes/fee-setup.routes'
import paymentControlRoutes from './routes/payment-control.routes'
import financeReportsRoutes from './routes/finance-reports.routes'
import { syncLedger } from './lib/ledger'

const isProduction = process.env.NODE_ENV === 'production'

// Refuse to start without a usable signing secret.
const jwtSecret = process.env.JWT_SECRET

if (!jwtSecret) {
  console.error('JWT_SECRET is not set. Add it to backend/.env and restart.')
  process.exit(1)
}

if (jwtSecret.length < 32) {
  const warning =
    'JWT_SECRET is shorter than 32 characters. Use a long random value.'

  if (isProduction) {
    console.error(warning)
    process.exit(1)
  }

  console.warn(`Warning: ${warning}`)
}

const app = express()

const PORT = Number(process.env.PORT || 5000)
const FRONTEND_URL = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',').map((origin) => origin.trim())
  : ['http://localhost:5173', 'http://localhost:5174']

// When running behind a reverse proxy or load balancer, set TRUST_PROXY to
// the number of proxies in front of the API (for example 1) so that rate
// limiting sees real client IP addresses instead of the proxy's address.
const trustProxy = process.env.TRUST_PROXY

if (trustProxy) {
  if (trustProxy === 'true') {
    app.set('trust proxy', true)
  } else if (/^\d+$/.test(trustProxy)) {
    app.set('trust proxy', Number(trustProxy))
  } else {
    app.set('trust proxy', trustProxy)
  }
}

app.use(helmet())

app.use(cors({
  origin: FRONTEND_URL,
  credentials: true
}))

app.use(express.json({ limit: '10kb' }))
app.use(cookieParser())

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')

    res.status(200).json({
      success: true,
      message: 'Yema API is running.',
      database: 'connected',
    })
  } catch {
    res.status(503).json({
      success: false,
      message: 'Database connection unavailable.',
    })
  }
})

// Register all API routes before starting the server.
// After any successful change, bring the double-entry books up to date.
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        syncLedger().catch((error: unknown) => console.error('Ledger sync error:', error))
      }
    })
  }

  next()
})

app.use('/api/auth', authRoutes)
app.use('/api/students', studentsRoutes)
app.use('/api/teachers', teachersRoutes)
app.use('/api/subjects', subjectsRoutes)
app.use('/api/attendance', attendanceRoutes)
app.use('/api/assessments', assessmentsRoutes)
app.use('/api/finance', financeRoutes)
app.use('/api/reports', reportsRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/users', usersRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/academics', academicsRoutes)
app.use('/api/fee-tools', feeToolsRoutes)
app.use('/api/accounting', accountingRoutes)
app.use('/api/procurement', procurementRoutes)
app.use('/api/inventory', inventoryRoutes)
app.use('/api/hr', hrRoutes)
app.use('/api/admissions', admissionsRoutes)
app.use('/api/operations', operationsRoutes)
app.use('/api/communication', communicationRoutes)
app.use('/api/audit', auditRoutes)
app.use('/api/gl', glRoutes)
app.use('/api/fee-setup', feeSetupRoutes)
app.use('/api/payment-control', paymentControlRoutes)
app.use('/api/finance-reports', financeReportsRoutes)

// Unknown API routes.
app.use('/api', (_req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found.',
  })
})

// Central error handler: always answer with JSON, never a stack trace.
app.use((
  error: Error & { type?: string; status?: number },
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'The request body is not valid JSON.',
    })
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'The request body is too large.',
    })
  }

  console.error('Unhandled error:', error)

  return res.status(500).json({
    success: false,
    message: 'An unexpected error occurred.',
  })
})

// Start server
app.listen(PORT, () => {
  console.log(`Yema API running at http://localhost:${PORT}`)
})
