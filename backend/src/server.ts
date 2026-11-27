
import express from 'express'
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

const app = express()

const PORT = Number(process.env.PORT || 5000)
const FRONTEND_URL = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',')
  : ['http://localhost:5173', 'http://localhost:5174']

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
app.use('/api/auth', authRoutes)
app.use('/api/students', studentsRoutes)
app.use('/api/teachers', teachersRoutes)
app.use('/api/subjects', subjectsRoutes)
app.use('/api/attendance', attendanceRoutes)
app.use('/api/assessments', assessmentsRoutes)
app.use('/api/finance', financeRoutes)
app.use('/api/reports', reportsRoutes)
app.use('/api/settings', settingsRoutes)

// Start server
app.listen(PORT, () => {
  console.log(`Yema API running at http://localhost:${PORT}`)
})

app.use('/api/users', usersRoutes)