import { createClient } from '@supabase/supabase-js'
import { ensureCurrentSalesWeek } from '../../../_lib/currentSalesWeek.ts'

interface Env {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { qrCode } = context.params as { qrCode: string }

  const supabase = createClient(
    context.env.SUPABASE_URL,
    context.env.SUPABASE_SERVICE_ROLE_KEY
  )

  const { data: qrTarget, error: qrError } = await supabase
    .from('qr_targets')
    .select('id, code, label, is_active')
    .eq('code', qrCode)
    .maybeSingle()

  if (qrError) {
    return Response.json({ error: 'Failed to load QR target' }, { status: 500 })
  }
  if (!qrTarget) {
    return Response.json({ error: 'Invalid QR code' }, { status: 404 })
  }
  if (!qrTarget.is_active) {
    return Response.json({ error: 'This QR code is currently inactive' }, { status: 403 })
  }

  const [weekResult, menuResult, settingsResult] = await Promise.all([
    ensureCurrentSalesWeek(supabase),
    supabase
      .from('menu_items')
      .select('id, category, name, description, price_cents, display_order, image_url')
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('store_settings')
      .select('live_order_status_enabled, weekly_code_lookup_enabled, milk_choices_enabled')
      .eq('id', true)
      .maybeSingle(),
  ])

  if (weekResult.error) {
    return Response.json({ error: 'Failed to load sales week' }, { status: 500 })
  }
  if (menuResult.error) {
    return Response.json({ error: 'Failed to load menu' }, { status: 500 })
  }

  const menuItems = menuResult.data ?? []

  return Response.json({
    qr_target: { code: qrTarget.code, label: qrTarget.label },
    sales_week: weekResult.salesWeek
      ? { id: weekResult.salesWeek.id, week_label: weekResult.salesWeek.week_label }
      : null,
    menu_items: menuItems,
    store_closed: !weekResult.salesWeek || menuItems.length === 0,
    live_order_status_enabled: settingsResult.data?.live_order_status_enabled !== false,
    weekly_code_lookup_enabled: settingsResult.data?.weekly_code_lookup_enabled === true,
    milk_choices_enabled: settingsResult.data?.milk_choices_enabled !== false,
  })
}
