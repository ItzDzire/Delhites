import pg from 'pg'
import {readFile, readdir} from 'node:fs/promises'

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to a PostgreSQL connection string.')
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30000,
  statement_timeout: 15000
})
pool.on('error', err => console.error('Database connection lost', err.code))

export async function transaction(fn) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

export async function migrate() {
  const directory = new URL('../drizzle/', import.meta.url)
  const files = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(702185)')
    await client.query('CREATE TABLE IF NOT EXISTS delhites_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const file of files) {
      const applied = await client.query('SELECT 1 FROM delhites_migrations WHERE name=$1', [file])
      if (applied.rowCount) continue
      await client.query(await readFile(new URL(file, directory), 'utf8'))
      await client.query('INSERT INTO delhites_migrations(name) VALUES($1)', [file])
    }
  })
}

export async function first(sql, params=[]) {
  return (await pool.query(sql,params)).rows[0]
}
