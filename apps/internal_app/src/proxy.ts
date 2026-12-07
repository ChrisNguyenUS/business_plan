import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // getClaims() verifies the token signature locally (asymmetric keys) and
  // refreshes an expired session, without a round trip to the Auth server.
  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub

  const pathname = request.nextUrl.pathname
  const isAuthPage = pathname.startsWith('/login')

  // Not logged in
  if (!userId) {
    if (!isAuthPage) return NextResponse.redirect(new URL('/login', request.url))
    return supabaseResponse
  }

  // Logged in — single profile query covers all branches below
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()

  const role = profile?.role as string | undefined

  // No profile row means unknown user — send to login
  if (!role) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Client accounts do not belong in the internal app
  if (role === 'client') {
    const url = new URL('/login', request.url)
    url.searchParams.set('error', 'client_redirect')
    return NextResponse.redirect(url)
  }

  // Logged-in admin/staff visiting login → send to dashboard
  if (isAuthPage) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // Block staff from routes they cannot access
  const STAFF_BLOCKED = ['/jobs']
  if (role === 'staff' && STAFF_BLOCKED.some((p) => pathname.startsWith(p))) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  // Attach role to response header for use in layouts
  supabaseResponse.headers.set('x-user-role', role ?? '')
  return supabaseResponse
}

export const config = {
  matcher: [
    // api/cron is called by Vercel Cron without a session; the route checks CRON_SECRET itself.
    '/((?!_next/static|_next/image|favicon.ico|api/cron/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
