import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

const FEATURE_KEYS = [
  'admin_kpi_tab_enabled',
  'admin_charts_tab_enabled',
  'live_order_status_enabled',
  'weekly_code_lookup_enabled',
  'admin_oldest_first_enabled',
  'milk_choices_enabled',
] as const

type FeatureKey = (typeof FEATURE_KEYS)[number]

const DEFAULT_FEATURES: Record<FeatureKey, boolean> = {
  admin_kpi_tab_enabled: true,
  admin_charts_tab_enabled: true,
  live_order_status_enabled: true,
  weekly_code_lookup_enabled: false,
  admin_oldest_first_enabled: true,
  milk_choices_enabled: true,
}

function serializeFeatures(row: Record<string, unknown> | null | undefined) {
  return {
    admin_kpi_tab_enabled: row?.admin_kpi_tab_enabled !== false,
    admin_charts_tab_enabled: row?.admin_charts_tab_enabled !== false,
    live_order_status_enabled: row?.live_order_status_enabled !== false,
    weekly_code_lookup_enabled: row?.weekly_code_lookup_enabled === true,
    admin_oldest_first_enabled: row?.admin_oldest_first_enabled !== false,
    milk_choices_enabled: row?.milk_choices_enabled !== false,
  }
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data, error } = await supabase
    .from('store_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle()

  if (error) {
    return Response.json(DEFAULT_FEATURES)
  }

  return Response.json(serializeFeatures(data))
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  if (context.data.role !== 'super') {
    return Response.json({ error: 'Only super users can modify feature flags' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const updates: Partial<Record<FeatureKey, boolean>> = {}
  for (const key of FEATURE_KEYS) {
    if (key in body) {
      if (typeof body[key] !== 'boolean') {
        return Response.json({ error: `${key} must be a boolean` }, { status: 400 })
      }
      updates[key] = body[key]
    }
  }

  if (Object.keys(updates).length === 0) {
    return Response.json({ error: 'No valid feature flag provided' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data, error } = await supabase
    .from('store_settings')
    .upsert({ id: true, ...updates }, { onConflict: 'id' })
    .select('*')
    .single()

  if (error) {
    return Response.json({ error: 'Failed to update feature flags' }, { status: 500 })
  }

  return Response.json(serializeFeatures(data))
}
