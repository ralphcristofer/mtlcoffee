import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data } = await supabase
    .from('store_settings')
    .select('live_order_status_enabled, weekly_code_lookup_enabled, milk_choices_enabled')
    .eq('id', true)
    .maybeSingle()

  return Response.json(
    {
      live_order_status_enabled: data?.live_order_status_enabled !== false,
      weekly_code_lookup_enabled: data?.weekly_code_lookup_enabled === true,
      milk_choices_enabled: data?.milk_choices_enabled !== false,
    },
    { headers: { 'cache-control': 'no-store' } }
  )
}
