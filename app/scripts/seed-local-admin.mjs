/**
 * Creates (or updates) local admin and super users in the Docker Supabase instance
 * so you can test both /admin and /super immediately.
 *
 * Usage (from app/):
 *   node ./scripts/seed-local-admin.mjs
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const devVarsPath = path.resolve(scriptDir, '..', '.dev.vars')

async function loadDevVars() {
  const vars = {}
  try {
    const text = await readFile(devVarsPath, 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq === -1) continue
      vars[line.slice(0, eq).trim()] = line.slice(eq + 1).trim()
    }
  } catch {
    // Fall back to process.env
  }
  return vars
}

const fileVars = await loadDevVars()
const supabaseUrl = process.env.SUPABASE_URL || fileVars.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || fileVars.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in app/.dev.vars or environment.')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const accounts = [
  {
    email: process.env.LOCAL_ADMIN_EMAIL || 'admin@mtlcoffee.local',
    password: process.env.LOCAL_ADMIN_PASSWORD || 'password123',
    role: 'admin',
  },
  {
    email: process.env.LOCAL_SUPER_EMAIL || 'super@mtlcoffee.local',
    password: process.env.LOCAL_SUPER_PASSWORD || 'password123',
    role: 'super',
  },
]

const { data: listData, error: listError } = await supabase.auth.admin.listUsers()
if (listError) {
  console.error('Failed to list users:', listError.message)
  process.exit(1)
}

for (const account of accounts) {
  let user = listData.users.find(
    (u) => u.email?.toLowerCase() === account.email.toLowerCase()
  )

  if (!user) {
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
    })
    if (createError || !created.user) {
      console.error(`Failed to create ${account.role} user:`, createError?.message)
      process.exit(1)
    }
    user = created.user
    console.log(`Created auth user (${account.role}): ${account.email}`)
  } else {
    console.log(`Auth user already exists (${account.role}): ${account.email}`)
  }

  const { error: profileError } = await supabase
    .from('profiles')
    .upsert(
      { id: user.id, email: account.email, role: account.role },
      { onConflict: 'id' }
    )

  if (profileError) {
    console.error(`Failed to upsert ${account.role} profile:`, profileError.message)
    process.exit(1)
  }

  console.log(`Ready [${account.role}] -> email: ${account.email} | password: ${account.password}`)
}
