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

  const { data, error } = await supabase
    .from('sales_weeks')
    .select('id, week_label, start_date, end_date, status, created_at, closed_at')
    .order('start_date', { ascending: false })

  if (error) {
    return Response.json({ error: 'Failed to load sales weeks' }, { status: 500 })
  }

  return Response.json({ sales_weeks: data ?? [] })
}
