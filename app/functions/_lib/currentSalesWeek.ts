import type { SupabaseClient } from '@supabase/supabase-js'

export interface CurrentSalesWeek {
  id: string
  week_label: string
  start_date: string
  end_date: string
  status: string
}

interface CurrentSalesWeekResult {
  salesWeek: CurrentSalesWeek | null
  error: string | null
}

function getTodayMontrealDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montreal',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export async function ensureCurrentSalesWeek(
  supabase: SupabaseClient
): Promise<CurrentSalesWeekResult> {
  const { data: openWeek, error } = await supabase
    .from('sales_weeks')
    .select('id, week_label, start_date, end_date, status')
    .eq('status', 'open')
    .maybeSingle()

  if (error) {
    return { salesWeek: null, error: error.message }
  }

  const today = getTodayMontrealDate()
  if (openWeek && openWeek.end_date >= today) {
    return { salesWeek: openWeek, error: null }
  }

  const { data: rollover, error: rolloverError } = await supabase.rpc('perform_week_rollover')
  if (rolloverError || rollover?.success === false) {
    return {
      salesWeek: null,
      error: rolloverError?.message || rollover?.message || 'Failed to resolve current sales week.',
    }
  }

  if (rollover?.sales_week) {
    return { salesWeek: rollover.sales_week as CurrentSalesWeek, error: null }
  }

  const { data: refreshed, error: refreshError } = await supabase
    .from('sales_weeks')
    .select('id, week_label, start_date, end_date, status')
    .eq('status', 'open')
    .maybeSingle()

  return {
    salesWeek: refreshed ?? null,
    error: refreshError?.message ?? null,
  }
}
