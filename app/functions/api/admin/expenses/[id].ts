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

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  if (!['admin', 'super'].includes(String(context.data.role))) {
    return Response.json({ error: 'Admin or super access required' }, { status: 403 })
  }

  const { id } = context.params as { id: string }

  let body: Record<string, unknown>
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const updates: Record<string, unknown> = {}

  if ('name' in body) {
    const name = normalizeName(body.name)
    if (!name) {
      return Response.json({ error: 'Name is required (max 200 characters)' }, { status: 400 })
    }
    updates.name = name
  }

  if ('price_cents' in body) {
    if (!isValidPriceCents(body.price_cents)) {
      return Response.json({ error: 'Price must be a valid non-negative amount' }, { status: 400 })
    }
    updates.price_cents = body.price_cents
  }

  if (Object.keys(updates).length === 0) {
    return Response.json({ error: 'No fields to update' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data, error } = await supabase
    .from('expenses')
    .update(updates)
    .eq('id', id)
    .select('id, sales_week_id, name, price_cents, created_at, updated_at')
    .maybeSingle()

  if (error || !data) {
    return Response.json({ error: 'Failed to update expense' }, { status: 500 })
  }

  return Response.json({ expense: data })
}

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  if (!['admin', 'super'].includes(String(context.data.role))) {
    return Response.json({ error: 'Admin or super access required' }, { status: 403 })
  }

  const { id } = context.params as { id: string }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { error } = await supabase
    .from('expenses')
    .delete()
    .eq('id', id)

  if (error) {
    return Response.json({ error: 'Failed to delete expense' }, { status: 500 })
  }

  return new Response(null, { status: 204 })
}
