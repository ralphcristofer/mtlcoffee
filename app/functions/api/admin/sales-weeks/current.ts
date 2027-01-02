import { createClient } from '@supabase/supabase-js'
import { ensureCurrentSalesWeek } from '../../../_lib/currentSalesWeek.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { salesWeek, error } = await ensureCurrentSalesWeek(supabase)
  if (error) {
    return Response.json({ error }, { status: 500 })
  }

  return Response.json({ sales_week: salesWeek })
}
