import { pool } from './config/database'

async function testDatabase() {
  try {
    const result = await pool.query(`
      SELECT
        current_database() AS database,
        current_user AS username,
        version() AS server_version
    `)

    console.log('YEMA DATABASE CONNECTION SUCCESSFUL')
    console.log(result.rows[0])
  } catch (error) {
    console.error('DATABASE CONNECTION FAILED')
    console.error(error)
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}

testDatabase()
