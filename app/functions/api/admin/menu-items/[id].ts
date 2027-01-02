import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { id } = context.params as { id: string }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data, error } = await supabase
    .from('menu_items')
    .select('id, category, name, description, price_cents, is_active, display_order, image_url, created_at, updated_at')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) {
    return Response.json({ error: 'Menu item not found' }, { status: 404 })
  }

  return Response.json({ item: data })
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
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return Response.json({ error: 'Name cannot be empty' }, { status: 400 })
    updates.name = name
  }

  if ('category' in body) {
    const category = typeof body.category === 'string' ? body.category.trim().toUpperCase() : ''
    updates.category = category || 'OTHERS'
  }

  if ('description' in body) {
    updates.description = typeof body.description === 'string' ? body.description.trim() || null : null
  }

  if ('price_cents' in body) {
    if (typeof body.price_cents !== 'number' || !Number.isInteger(body.price_cents) || body.price_cents < 0) {
      return Response.json({ error: 'Price must be a valid non-negative integer in cents' }, { status: 400 })
    }
    updates.price_cents = body.price_cents
  }

  if ('is_active' in body) {
    if (typeof body.is_active !== 'boolean') {
      return Response.json({ error: 'is_active must be a boolean' }, { status: 400 })
    }
    updates.is_active = body.is_active
  }

  if ('display_order' in body) {
    if (typeof body.display_order !== 'number' || !Number.isInteger(body.display_order)) {
      return Response.json({ error: 'display_order must be an integer' }, { status: 400 })
    }
    updates.display_order = body.display_order
  }

  if ('image_url' in body) {
    updates.image_url = typeof body.image_url === 'string' ? body.image_url.trim() || null : null
  }

  if (Object.keys(updates).length === 0) {
    return Response.json({ error: 'No fields to update' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data, error } = await supabase
    .from('menu_items')
    .update(updates)
    .eq('id', id)
    .select('id, category, name, description, price_cents, is_active, display_order, image_url, created_at, updated_at')
    .maybeSingle()

  if (error || !data) {
    return Response.json({ error: 'Failed to update menu item' }, { status: 500 })
  }

  return Response.json({ item: data })
}
