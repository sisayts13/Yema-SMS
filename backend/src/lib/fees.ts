import type { PoolClient } from 'pg'

/** Total of the student's active scholarships applied to a gross fee amount. */
export async function computeDiscount(
  client: Pick<PoolClient, 'query'>,
  studentId: string,
  gross: number,
): Promise<{ amount: number; reason: string }> {
  const rows = await client.query(
    `SELECT kind, discount_type, discount_value FROM scholarships
     WHERE student_id = $1 AND active ORDER BY created_at`,
    [studentId],
  )

  let amount = 0
  let reason = ''

  for (const row of rows.rows) {
    const value = Number(row.discount_value)

    amount += row.discount_type === 'Percent' ? (gross * value) / 100 : value
    reason = reason ? `${reason}, ${row.kind}` : String(row.kind)
  }

  return { amount: Math.min(Math.round(amount * 100) / 100, gross), reason }
}
