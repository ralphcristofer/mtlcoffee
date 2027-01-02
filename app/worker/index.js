import { createClient } from '@supabase/supabase-js'
import generatedFunctionsWorker from './generated-functions/index.js'

const MANUAL_ROLLOVER_PATH = '/_internal/weekly-rollover'

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function isAuthorized(request, env) {
  const authorization = request.headers.get('authorization')
  if (!authorization || !env.SUPABASE_SERVICE_ROLE_KEY) return false
  return authorization === `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`
}

async function runWeeklyRollover(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      status: 500,
      body: {
        success: false,
        message: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must both be configured.',
      },
    }
  }

  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const { data, error } = await supabase.rpc('perform_week_rollover')
    if (error) {
      return {
        status: 500,
        body: { success: false, message: error.message, error },
      }
    }

    const succeeded = data?.success !== false
    return {
      status: succeeded ? 200 : 500,
      body: {
        success: succeeded,
        message: data?.message ?? 'Weekly rollover completed.',
        result: data,
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return { status: 500, body: { success: false, message } }
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)

    if (url.pathname === MANUAL_ROLLOVER_PATH) {
      if (request.method !== 'POST') {
        return jsonResponse({ success: false, message: 'Method not allowed. Use POST.' }, 405)
      }
      if (!isAuthorized(request, env)) {
        return jsonResponse({ success: false, message: 'Unauthorized.' }, 401)
      }
      const result = await runWeeklyRollover(env)
      return jsonResponse(result.body, result.status)
    }

    return generatedFunctionsWorker.fetch(request, env, ctx)
  },

  async scheduled(_controller, env) {
    const result = await runWeeklyRollover(env)
    console.log('[weekly-rollover] scheduled', JSON.stringify(result.body))
    if (result.status >= 500) {
      throw new Error(result.body.message)
    }
  },
}
