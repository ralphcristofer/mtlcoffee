import { createClient, type SupabaseClient } from '@supabase/supabase-js'

interface PublicSupabaseConfig {
  supabaseUrl: string
  supabaseAnonKey: string
}

const missingConfigMessage =
  'Missing Supabase config. Start local Supabase (`npx supabase start`) and set VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY in app/.env.local (or SUPABASE_URL + SUPABASE_ANON_KEY in app/.dev.vars).'

let initPromise: Promise<SupabaseClient> | null = null
export let supabase: SupabaseClient

function readBuildTimeConfig(): PublicSupabaseConfig | null {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!supabaseUrl || !supabaseAnonKey) return null
  return { supabaseUrl, supabaseAnonKey }
}

async function readRuntimeConfig(): Promise<PublicSupabaseConfig> {
  const response = await fetch('/api/public/config', {
    headers: { accept: 'application/json' },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body?.supabaseUrl || !body?.supabaseAnonKey) {
    const detail = body?.error ? ` ${String(body.error)}` : ''
    throw new Error(`${missingConfigMessage}${detail}`)
  }
  return {
    supabaseUrl: String(body.supabaseUrl),
    supabaseAnonKey: String(body.supabaseAnonKey),
  }
}

export async function initializeSupabase(): Promise<SupabaseClient> {
  if (supabase) return supabase
  if (!initPromise) {
    initPromise = Promise.resolve(readBuildTimeConfig() ?? readRuntimeConfig()).then(
      ({ supabaseUrl, supabaseAnonKey }) => {
        supabase = createClient(supabaseUrl, supabaseAnonKey)
        return supabase
      }
    )
  }
  return initPromise
}
