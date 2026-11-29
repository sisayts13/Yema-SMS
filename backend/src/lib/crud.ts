import { Router, type Response } from 'express'
import { z } from 'zod'
import { pool } from '../config/database'
import { authenticate } from '../middleware/auth.middleware'
import {
  requireRole,
  requireRoleForWrites,
  type Role,
} from '../middleware/authorize.middleware'
import { audit } from './audit'

export interface Field {
  key: string
  column: string
  schema: z.ZodTypeAny
  select: (alias: string) => string
  // Value written to the database (after validation).
  toDb?: (value: unknown) => unknown
  // Cast applied to the SQL parameter placeholder.
  cast?: string
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}(:\d{2})?$/

const validDate = z
  .string()
  .regex(DATE)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    )
  }, 'Invalid date.')

export const f = {
  text(key: string, column: string, max = 255, optional = false): Field {
    const base = z.string().trim().max(max)

    return {
      key,
      column,
      schema: optional ? base.default('') : base.min(1),
      select: (a) => `${a}.${column} AS "${key}"`,
    }
  },
  longText(key: string, column: string): Field {
    return {
      key,
      column,
      schema: z.string().trim().min(1).max(5000),
      select: (a) => `${a}.${column} AS "${key}"`,
    }
  },
  choice<T extends [string, ...string[]]>(
    key: string,
    column: string,
    values: T,
    defaultValue?: T[number],
  ): Field {
    const base = z.enum(values)

    return {
      key,
      column,
      schema: defaultValue ? base.default(defaultValue) : base,
      select: (a) => `${a}.${column} AS "${key}"`,
    }
  },
  num(key: string, column: string, opts: { min?: number; max?: number; optional?: boolean } = {}): Field {
    let base = z.number().min(opts.min ?? 0).max(opts.max ?? 999999999)
    const schema = opts.optional ? base.nullable().default(null) : base

    return {
      key,
      column,
      schema,
      select: (a) => `${a}.${column}::float8 AS "${key}"`,
    }
  },
  int(key: string, column: string, opts: { min?: number; max?: number; default?: number } = {}): Field {
    const base = z.number().int().min(opts.min ?? 0).max(opts.max ?? 1000000)

    return {
      key,
      column,
      schema: opts.default !== undefined ? base.default(opts.default) : base,
      select: (a) => `${a}.${column} AS "${key}"`,
    }
  },
  date(key: string, column: string, optional = false): Field {
    return {
      key,
      column,
      schema: optional
        ? z.union([validDate, z.literal('')]).nullable().default(null)
        : validDate,
      toDb: (value) => (value === '' || value === undefined ? null : value),
      cast: '::date',
      select: (a) => `TO_CHAR(${a}.${column}, 'YYYY-MM-DD') AS "${key}"`,
    }
  },
  time(key: string, column: string): Field {
    return {
      key,
      column,
      schema: z.string().regex(TIME, 'Use HH:MM.'),
      cast: '::time',
      select: (a) => `TO_CHAR(${a}.${column}, 'HH24:MI') AS "${key}"`,
    }
  },
  bool(key: string, column: string, defaultValue = true): Field {
    return {
      key,
      column,
      schema: z.boolean().default(defaultValue),
      select: (a) => `${a}.${column} AS "${key}"`,
    }
  },
  // A reference to another table. An empty string means "none".
  ref(key: string, column: string, optional = true): Field {
    return {
      key,
      column,
      schema: optional
        ? z.string().trim().max(30).nullable().default(null)
        : z.string().trim().min(1).max(30),
      toDb: (value) => (value === '' || value === undefined ? null : value),
      select: (a) => `${a}.${column}::text AS "${key}"`,
    }
  },
}

export interface CrudOptions {
  table: string
  entity: string
  fields: Field[]
  searchColumns?: string[]
  orderBy: string
  readRoles?: Role[]
  writeRoles: Role[]
  // Extra SELECT expressions that use the alias `t` (for joined names).
  extraSelect?: string[]
  hasCreatedBy?: boolean
  hasUpdatedAt?: boolean
  noDelete?: boolean
  // Extra columns written on insert (for example an approval status).
  extraInsert?: (res: Response) => Record<string, unknown>
  // Return a message to refuse an update or delete of an existing row.
  rowGuard?: (res: Response, row: Record<string, unknown>) => string | null
}

const MAX_ID = 9223372036854775807n

function validId(id: string) {
  return /^\d+$/.test(id) && BigInt(id) > 0n && BigInt(id) <= MAX_ID
}

interface PgError {
  code?: string
  constraint?: string
}

function sendDbError(
  res: Response,
  error: unknown,
  when: 'save' | 'delete',
  entity: string,
) {
  const { code } = (error ?? {}) as PgError

  if (code === '23505') {
    return res.status(409).json({
      success: false,
      message: `This ${entity} already exists.`,
    })
  }

  if (code === '23503') {
    return res.status(when === 'delete' ? 409 : 400).json({
      success: false,
      message:
        when === 'delete'
          ? `This ${entity} is used by other records and cannot be deleted.`
          : 'A selected related record does not exist.',
    })
  }

  if (code === '23514' || code === '22P02' || code === '22007' || code === '22003') {
    return res.status(400).json({
      success: false,
      message: 'One of the values is not allowed. Please check the form.',
    })
  }

  console.error(`${entity} ${when} error:`, error)

  return res.status(500).json({
    success: false,
    message: `Unable to ${when} ${entity}.`,
  })
}

/** A small, consistent REST router for a single table. */
export function crudRouter(options: CrudOptions) {
  const router = Router()
  const {
    table,
    entity,
    fields,
    searchColumns = [],
    orderBy,
    writeRoles,
    extraSelect = [],
    hasCreatedBy = false,
    hasUpdatedAt = true,
  } = options

  router.use(authenticate)

  if (options.readRoles) {
    router.use(
      (req, res, next) =>
        ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
          ? requireRole(...options.readRoles!)(req, res, next)
          : next(),
    )
  }

  router.use(requireRoleForWrites(...writeRoles))

  const selectList = [
    't.id::text AS id',
    ...fields.map((field) => field.select('t')),
    ...extraSelect,
  ].join(', ')

  const schema = z.object(
    Object.fromEntries(fields.map((field) => [field.key, field.schema])),
  )

  const valuesFrom = (data: Record<string, unknown>) =>
    fields.map((field) =>
      field.toDb ? field.toDb(data[field.key]) : data[field.key],
    )

  // Applies the optional row guard to an existing row. Returns true when
  // the request was refused and a response has been sent.
  async function guarded(id: string, res: Response) {
    if (!options.rowGuard) return false

    const existing = await pool.query(`SELECT * FROM ${table} WHERE id = $1::bigint`, [id])

    if (existing.rows.length === 0) return false

    const refusal = options.rowGuard(res, existing.rows[0])

    if (refusal) {
      res.status(403).json({ success: false, message: refusal })
      return true
    }

    return false
  }

  router.get('/', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
      const params: unknown[] = []
      let where = ''

      if (q && searchColumns.length > 0) {
        params.push(q)
        where =
          'WHERE ' +
          searchColumns
            .map((column) => `t.${column}::text ILIKE '%' || $1 || '%'`)
            .join(' OR ')
      }

      const result = await pool.query(
        `SELECT ${selectList} FROM ${table} t ${where} ORDER BY ${orderBy} LIMIT 1000`,
        params,
      )

      return res.status(200).json({
        success: true,
        count: result.rows.length,
        items: result.rows,
      })
    } catch (error) {
      console.error(`List ${entity} error:`, error)

      return res.status(500).json({
        success: false,
        message: `Unable to load ${entity} records.`,
      })
    }
  })

  router.post('/', async (req, res) => {
    const parsed = schema.safeParse(req.body)

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid information.',
        errors: parsed.error.flatten().fieldErrors,
      })
    }

    try {
      const columns = fields.map((field) => field.column)
      const values = valuesFrom(parsed.data as Record<string, unknown>)

      if (hasCreatedBy) {
        columns.push('created_by')
        values.push(res.locals.authUser.id)
      }

      for (const [column, value] of Object.entries(
        options.extraInsert?.(res) ?? {},
      )) {
        columns.push(column)
        values.push(value)
      }

      const placeholders = columns.map((_, index) => {
        const field = fields[index]
        return `$${index + 1}${field?.cast ?? ''}`
      })

      const inserted = await pool.query(
        `INSERT INTO ${table} (${columns.join(', ')})
         VALUES (${placeholders.join(', ')})
         RETURNING id::text AS id`,
        values,
      )

      const id = inserted.rows[0].id as string
      const row = await pool.query(
        `SELECT ${selectList} FROM ${table} t WHERE t.id = $1::bigint`,
        [id],
      )

      audit(res, 'create', entity, id, parsed.data as Record<string, unknown>)

      return res.status(201).json({ success: true, item: row.rows[0] })
    } catch (error) {
      return sendDbError(res, error, 'save', entity)
    }
  })

  router.put('/:id', async (req, res) => {
    if (!validId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid ID.' })
    }

    const parsed = schema.safeParse(req.body)

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Please provide valid information.',
        errors: parsed.error.flatten().fieldErrors,
      })
    }

    try {
      if (await guarded(req.params.id, res)) return

      const values = valuesFrom(parsed.data as Record<string, unknown>)
      const assignments = fields.map(
        (field, index) => `${field.column} = $${index + 1}${field.cast ?? ''}`,
      )

      if (hasUpdatedAt) {
        assignments.push('updated_at = CURRENT_TIMESTAMP')
      }

      values.push(req.params.id)

      const updated = await pool.query(
        `UPDATE ${table} SET ${assignments.join(', ')}
         WHERE id = $${values.length}::bigint
         RETURNING id::text AS id`,
        values,
      )

      if (updated.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: `${entity} not found.`,
        })
      }

      const row = await pool.query(
        `SELECT ${selectList} FROM ${table} t WHERE t.id = $1::bigint`,
        [req.params.id],
      )

      audit(res, 'update', entity, req.params.id, parsed.data as Record<string, unknown>)

      return res.status(200).json({ success: true, item: row.rows[0] })
    } catch (error) {
      return sendDbError(res, error, 'save', entity)
    }
  })

  if (!options.noDelete) {
    router.delete('/:id', async (req, res) => {
      if (!validId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Invalid ID.' })
      }

      try {
        if (await guarded(req.params.id, res)) return

        const deleted = await pool.query(
          `DELETE FROM ${table} WHERE id = $1::bigint RETURNING id`,
          [req.params.id],
        )

        if (deleted.rows.length === 0) {
          return res.status(404).json({
            success: false,
            message: `${entity} not found.`,
          })
        }

        audit(res, 'delete', entity, req.params.id)

        return res.status(200).json({ success: true })
      } catch (error) {
        return sendDbError(res, error, 'delete', entity)
      }
    })
  }

  return router
}

export { validId }
