interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return Response.json(
      { error: 'SUPABASE_URL and SUPABASE_ANON_KEY must both be configured.' },
      { status: 500, headers: { 'cache-control': 'no-store' } }
    )
  }

  return Response.json(
    {
      supabaseUrl: env.SUPABASE_URL,
      supabaseAnonKey: env.SUPABASE_ANON_KEY,
    },
    { headers: { 'cache-control': 'no-store' } }
  )
}
