import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { gateCrm } from '@/lib/auth/crm-gate'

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
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    },
  )

  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub
  const pathname = request.nextUrl.pathname
  const isAuthPage = pathname.startsWith('/login')

  if (!userId) {
    return isAuthPage ? supabaseResponse : NextResponse.redirect(new URL('/login', request.url))
  }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', userId).single()
  const gate = gateCrm(profile?.role as string | undefined, isAuthPage)
  if (gate.kind === 'redirect') {
    const target = new URL(gate.to, request.url)
    if (target.pathname + target.search !== pathname + request.nextUrl.search) {
      return NextResponse.redirect(target)
    }
  }
  return supabaseResponse
}

// sw.js and the manifest must load without a session: a redirect to /login breaks installing the app.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
