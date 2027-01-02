import { createClient } from '@supabase/supabase-js'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  if (!['admin', 'super'].includes(String(context.data.role))) {
    return Response.json({ error: 'Admin or super access required' }, { status: 403 })
  }

  let body: { items?: Array<{ id: string; display_order: number }> }
  try {
    body = await context.request.json()
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return Response.json({ error: 'items array is required' }, { status: 400 })
  }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  for (const item of body.items) {
    if (!item?.id || !Number.isInteger(item.display_order)) {
      return Response.json({ error: 'Invalid reorder entry' }, { status: 400 })
    }
    const { error } = await supabase
      .from('menu_items')
      .update({ display_order: item.display_order })
      .eq('id', item.id)

    if (error) {
      return Response.json({ error: 'Failed to reorder items' }, { status: 500 })
    }
  }

  return Response.json({ success: true })
}
