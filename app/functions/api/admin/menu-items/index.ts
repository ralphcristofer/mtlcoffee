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
    .from('menu_items')
    .select('id, category, name, description, price_cents, is_active, display_order, image_url, created_at, updated_at')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    return Response.json({ error: 'Failed to load menu items' }, { status: 500 })
  }

  return Response.json({ items: data ?? [] })
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  if (!['admin', 'super'].includes(String(context.data.role))) {
    return Response.json({ error: 'Admin or super access required' }, { status: 403 })
  }

  let body: {
    name?: string
    category?: string
    description?: string | null
    price_cents?: number
    is_active?: boolean
    image_url?: string | null
  }
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const category = typeof body.category === 'string' && body.category.trim()
    ? body.category.trim().toUpperCase()
    : 'OTHERS'
  const description = typeof body.description === 'string' ? body.description.trim() || null : null
  const priceCents = body.price_cents

  if (!name) {
    return Response.json({ error: 'Name is required' }, { status: 400 })
  }
  if (typeof priceCents !== 'number' || !Number.isInteger(priceCents) || priceCents < 0) {
    return Response.json({ error: 'Price must be a valid non-negative integer in cents' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: lastItem } = await supabase
    .from('menu_items')
    .select('display_order')
    .order('display_order', { ascending: false })
    .limit(1)
    .maybeSingle()

  const nextDisplayOrder = (lastItem?.display_order ?? 0) + 1

  const { data: created, error } = await supabase
    .from('menu_items')
    .insert({
      name,
      category,
      description,
      price_cents: priceCents,
      is_active: body.is_active !== false,
      display_order: nextDisplayOrder,
      image_url: typeof body.image_url === 'string' ? body.image_url.trim() || null : null,
    })
    .select('id, category, name, description, price_cents, is_active, display_order, image_url, created_at, updated_at')
    .single()

  if (error) {
    return Response.json({ error: 'Failed to create menu item' }, { status: 500 })
  }

  return Response.json({ item: created }, { status: 201 })
}
