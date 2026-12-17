import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const supabase = await createClient()
  await supabase.auth.signOut()
  // Same origin as the request (app.mannaos.com in prod), never a localhost fallback.
  // 303 turns the POST into a GET, so the browser does not re-send the form.
  return NextResponse.redirect(new URL('/login', request.url), 303)
}
