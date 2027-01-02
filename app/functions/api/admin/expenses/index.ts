import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 200) return null
  return trimmed
}

function isValidPriceCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const salesWeekId = new URL(context.request.url).searchParams.get('sales_week_id')
  if (!salesWeekId) {
    return Response.json({ error: 'sales_week_id is required' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: salesWeek, error: weekError } = await supabase
    .from('sales_weeks')
    .select('id, week_label, start_date, end_date, status')
    .eq('id', salesWeekId)
    .maybeSingle()

  if (weekError || !salesWeek) {
    return Response.json({ error: 'Sales week not found' }, { status: 404 })
  }

  const { data: expenses, error } = await supabase
    .from('expenses')
    .select('id, sales_week_id, name, price_cents, created_at, updated_at')
    .eq('sales_week_id', salesWeekId)
    .order('created_at', { ascending: false })

  if (error) {
    return Response.json({ error: 'Failed to load expenses' }, { status: 500 })
  }

  const list = expenses ?? []
  const totalExpensesCents = list.reduce((sum, item) => sum + item.price_cents, 0)

  return Response.json({
    sales_week: salesWeek,
    expenses: list,
    total_expenses_cents: totalExpensesCents,
  })
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  if (!['admin', 'super'].includes(String(context.data.role))) {
    return Response.json({ error: 'Admin or super access required' }, { status: 403 })
  }

  let body: { sales_week_id?: string; name?: string; price_cents?: number }
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (!body.sales_week_id) {
    return Response.json({ error: 'sales_week_id is required' }, { status: 400 })
  }

  const name = normalizeName(body.name)
  if (!name) {
    return Response.json({ error: 'Name is required (max 200 characters)' }, { status: 400 })
  }

  if (!isValidPriceCents(body.price_cents)) {
    return Response.json({ error: 'Price must be a valid non-negative amount' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: week } = await supabase
    .from('sales_weeks')
    .select('id')
    .eq('id', body.sales_week_id)
    .maybeSingle()

  if (!week) {
    return Response.json({ error: 'Sales week not found' }, { status: 404 })
  }

  const { data, error } = await supabase
    .from('expenses')
    .insert({
      sales_week_id: body.sales_week_id,
      name,
      price_cents: body.price_cents,
    })
    .select('id, sales_week_id, name, price_cents, created_at, updated_at')
    .single()

  if (error || !data) {
    return Response.json({ error: 'Failed to create expense' }, { status: 500 })
  }

  return Response.json({ expense: data }, { status: 201 })
}
