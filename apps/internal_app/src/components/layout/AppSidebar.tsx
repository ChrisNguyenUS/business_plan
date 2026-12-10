'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ChevronDown, ChevronsUpDown, Languages, LogOut } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SearchButton } from '@/components/search/SearchButton'
import { AskAiButton } from '@/components/ai/AskAiButton'
import { buildNav, isNavItemActive, withFavorites, type NavGroup } from '@/components/layout/nav-config'
import type { FavoriteLink } from '@/lib/views/db'
import { useLang, useT } from '@/i18n/client'
import { setLanguage } from '@/actions/language'
import { LANGS, type Lang } from '@/i18n/lang'

export interface AppSidebarProps {
  displayName: string
  initials: string
  isAdmin: boolean
  pendingDeletions: number
  dueTasks: number
  unreadMessages: number
  /** My pinned records and views, names already resolved (layout.tsx). */
  favorites: FavoriteLink[]
}

export default function AppSidebar({ displayName, initials, isAdmin, pendingDeletions, dueTasks, unreadMessages, favorites }: AppSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const t = useT()
  const lang = useLang()
  const groups = withFavorites(buildNav({ isAdmin, pendingDeletions, dueTasks, unreadMessages, labels: t.nav }), favorites, t.nav.favorites)

  async function chooseLanguage(next: Lang) {
    if (next === lang) return
    await setLanguage(next)
    router.refresh()
  }

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="gap-1">
        <div className="flex h-8 items-center gap-2 px-1">
          <span
            aria-hidden
            className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-brand text-xs font-bold text-white"
          >
            M
          </span>
          <span className="truncate text-sm font-medium text-fg group-data-[collapsible=icon]:hidden">
            Manna One
          </span>
          <SidebarTrigger className="ml-auto text-fg-tertiary group-data-[collapsible=icon]:hidden" />
        </div>
        <div className="group-data-[collapsible=icon]:hidden">
          <SearchButton />
          <AskAiButton
            label={t.shell.aiAssistant}
            className="h-7 w-full rounded-md px-2 text-sm text-fg-tertiary hover:bg-sidebar-accent"
          />
        </div>
        <SidebarTrigger className="hidden text-fg-tertiary group-data-[collapsible=icon]:flex" />
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <NavSection key={group.label ?? 'top'} group={group} pathname={pathname} />
        ))}
      </SidebarContent>

      <SidebarFooter>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton className="h-9">
              <span
                aria-hidden
                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white"
              >
                {initials}
              </span>
              <span className="flex-1 truncate text-fg">{displayName}</span>
              <span className="text-xs text-fg-tertiary">{isAdmin ? t.shell.roleAdmin : t.shell.roleStaff}</span>
              <ChevronsUpDown className="text-fg-tertiary" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width)">
            <DropdownMenuLabel className="truncate">{displayName}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-normal text-fg-tertiary">
              <Languages className="size-3.5" aria-hidden />
              {t.language.label}
            </DropdownMenuLabel>
            {LANGS.map((code) => (
              <DropdownMenuItem key={code} onSelect={() => void chooseLanguage(code)}>
                <span className="flex-1">{t.language[code]}</span>
                {code === lang && <Check className="size-3.5" aria-hidden />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {/* Same POST as before; the item renders the form's submit button. */}
            <form action="/api/auth/signout" method="POST">
              <DropdownMenuItem asChild>
                <button type="submit" className="w-full">
                  <LogOut aria-hidden />
                  {t.shell.signOut}
                </button>
              </DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function NavSection({ group, pathname }: { group: NavGroup; pathname: string }) {
  const [open, setOpen] = useState(true)

  return (
    <SidebarGroup className="py-1">
      {group.label && (
        <SidebarGroupLabel asChild>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="group/label w-full text-xs text-fg-tertiary hover:bg-sidebar-accent hover:text-fg-secondary"
          >
            {group.label}
            <ChevronDown
              aria-hidden
              className={`ml-auto size-3 opacity-0 transition-transform group-hover/label:opacity-100 ${open ? '' : '-rotate-90'}`}
            />
          </button>
        </SidebarGroupLabel>
      )}
      {open && (
        <SidebarGroupContent>
          <SidebarMenu className="gap-0.5">
            {group.items.map((item) => (
              <SidebarMenuItem key={`${item.href}|${item.label}`}>
                <SidebarMenuButton
                  asChild
                  size="sm"
                  isActive={isNavItemActive(pathname, item.href)}
                  tooltip={item.label}
                  className="text-fg-secondary data-active:text-fg"
                >
                  <Link href={item.href} title={item.label}>
                    <item.icon strokeWidth={1.6} aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
                {item.badge ? (
                  <SidebarMenuBadge className="rounded-sm bg-danger-soft text-[#b83b37]">{item.badge}</SidebarMenuBadge>
                ) : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      )}
    </SidebarGroup>
  )
}
