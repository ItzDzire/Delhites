import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import pg from 'pg'

test('upgrade preserves earlier profiles and undated bills, and blocks API roles', {skip: !process.env.TEST_DATABASE_URL}, async()=>{
  const db=new pg.Client({connectionString:process.env.TEST_DATABASE_URL})
  const schema='upgrade_'+randomUUID().replaceAll('-','')
  await db.connect()
  try{
    await db.query('BEGIN')
    await db.query('CREATE SCHEMA '+schema)
    await db.query('SET LOCAL search_path TO '+schema)
    assert.equal((await db.query('SELECT current_schema() AS name')).rows[0].name,schema)
    await db.query('CREATE TABLE delhites_migrations (name text PRIMARY KEY)')
    await db.query(readFileSync('drizzle/001_initial.sql','utf8'))
    await db.query("INSERT INTO profiles VALUES(4,'salt','test-verifier')")
    const data=JSON.stringify({items:[{title:'Lunch',paid:[0,0,0,0,500],share:[100,100,100,100,100]}]})
    await db.query('INSERT INTO ledger VALUES(1,2,$1)',[data])
    await db.query('GRANT SELECT ON ALL TABLES IN SCHEMA '+schema+' TO PUBLIC')
    await db.query(readFileSync('drizzle/002_recovery.sql','utf8'))
    await db.query(readFileSync('drizzle/003_presence.sql','utf8'))
    assert.deepEqual((await db.query('SELECT * FROM profiles')).rows,[{slot:4,salt:'salt',verifier:'test-verifier',recovery_digest:null,last_login_at:null}])
    assert.deepEqual((await db.query('SELECT * FROM ledger')).rows,[{id:1,version:2,data}])
    const tables=await db.query(`SELECT c.relrowsecurity,
        EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated')
          AND has_table_privilege(rolname,c.oid,'SELECT,INSERT,UPDATE,DELETE')) AS readable
        FROM pg_class c WHERE c.relkind='r' AND c.relnamespace=current_schema()::regnamespace`)
    assert.equal(tables.rows.length,7)
    assert(tables.rows.every(t=>t.relrowsecurity && !t.readable))
  } finally {
    await db.query('ROLLBACK')
    await db.end()
  }
})
