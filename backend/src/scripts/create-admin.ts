
import { stdin, stdout } from 'node:process'
import { pool } from '../config/database'
import bcrypt from 'bcryptjs'

function prompt(question: string, hidden = false): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!stdin.isTTY) {
      reject(new Error('Run this script in an interactive PowerShell terminal.'))
      return
    }

    let answer = ''

    stdout.write(question)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')

    function onData(data: string) {
      for (const char of data) {
        if (char === '\u0003') {
          stdin.setRawMode(false)
          stdin.removeListener('data', onData)
          reject(new Error('Operation cancelled.'))
          return
        }

        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false)
          stdin.removeListener('data', onData)
          stdout.write('\n')
          resolve(answer)
          return
        }

        if (char === '\u007f' || char === '\b') {
          if (answer.length > 0) {
            answer = answer.slice(0, -1)
            stdout.write('\b \b')
          }
          continue
        }

        if (char >= ' ') {
          answer += char
          stdout.write(hidden ? '*' : char)
        }
      }
    }

    stdin.on('data', onData)
  })
}

async function main() {
  try {
    const username = (await prompt('Administrator username: ')).trim()
    const fullName = (await prompt('Administrator full name: ')).trim()
    const email = (await prompt('Administrator email (optional): ')).trim()
    const password = await prompt('Password (minimum 12 characters): ', true)
    const confirmation = await prompt('Confirm password: ', true)

    if (!username || username.length > 50) {
      throw new Error('Username is required and must not exceed 50 characters.')
    }

    if (!fullName || fullName.length > 150) {
      throw new Error('Full name is required and must not exceed 150 characters.')
    }

    if (email.length > 255) {
      throw new Error('Email must not exceed 255 characters.')
    }

    if (password.length < 12 || password.length > 128) {
      throw new Error('Password must be between 12 and 128 characters.')
    }

    if (password !== confirmation) {
      throw new Error('Passwords do not match.')
    }

    const passwordHash = await bcrypt.hash(password, 12)

    await pool.query(
      `INSERT INTO users (username, email, full_name, password_hash, role)
       VALUES ($1, $2, $3, $4, 'school_admin')`,
      [username, email || null, fullName, passwordHash],
    )

    console.log('Administrator account created successfully.')
  } catch (error) {
    console.error(
      'Administrator creation failed:',
      error instanceof Error ? error.message : 'Unexpected error',
    )
    process.exitCode = 1
  } finally {
    stdin.setRawMode?.(false)
    await pool.end()
  }
}

main()
