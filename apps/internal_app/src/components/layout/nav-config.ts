import type { LucideIcon } from 'lucide-react'
import type { FavoriteLink } from '@/lib/views/db'
import type { FavoriteKind } from '@/lib/views/query'
import { en, type Dictionary } from '@/i18n/en'
import {
  Bell,
  BriefcaseBusiness,
  FileText,
  FolderOpen,
  Headset,
  LayoutDashboard,
  MessageSquare,
  Plane,
  Rows3,
  ScanSearch,
  Tags,
  Trash2,
  TrendingUp,
  UserCog,
  Users,
} from 'lucide-react'

export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  badge?: number
}

export interface NavGroup {
  /** null = top items with no heading (Dashboard, Notifications). */
  label: string | null
  items: NavItem[]
}

type NavLabels = Dictionary['nav']

interface NavItemDef extends Omit<NavItem, 'label'> {
  labelKey: keyof NavLabels
  adminOnly?: boolean
}

interface NavGroupDef {
  labelKey: keyof NavLabels | null
  adminOnly?: boolean
  items: NavItemDef[]
}

// Staff never see Jobs (rule of 2026-04-16, enforced again in proxy.ts and RLS)
// nor the Admin group; this list only decides what the menu shows.
const NAV: NavGroupDef[] = [
  {
    labelKey: null,
    items: [
      { href: '/dashboard', labelKey: 'dashboard', icon: LayoutDashboard },
      { href: '/notifications', labelKey: 'notifications', icon: Bell },
    ],
  },
  {
    labelKey: 'records',
    items: [
      { href: '/cases', labelKey: 'cases', icon: FolderOpen },
      { href: '/clients', labelKey: 'clients', icon: Users },
      { href: '/eb3', labelKey: 'eb3', icon: Plane },
      { href: '/eb3/messages', labelKey: 'clientMessages', icon: MessageSquare },
      { href: '/jobs', labelKey: 'jobs', icon: BriefcaseBusiness, adminOnly: true },
    ],
  },
  {
    labelKey: 'sales',
    items: [
      { href: '/leads', labelKey: 'leads', icon: TrendingUp },
      { href: '/consultations', labelKey: 'consultations', icon: Headset },
    ],
  },
  {
    labelKey: 'tools',
    items: [
      { href: '/pdf-generator', labelKey: 'pdfGenerator', icon: FileText },
      { href: '/tracker', labelKey: 'uscisTracker', icon: ScanSearch },
    ],
  },
  {
    labelKey: 'admin',
    adminOnly: true,
    items: [
      { href: '/deletion-requests', labelKey: 'deletionRequests', icon: Trash2 },
      { href: '/document-categories', labelKey: 'documentCategories', icon: Tags },
      { href: '/team', labelKey: 'team', icon: UserCog },
    ],
  },
]

/** The menu for one viewer: admin-only entries removed, badge counts attached. */
export function buildNav({
  isAdmin,
  pendingDeletions,
  dueTasks = 0,
  unreadMessages = 0,
  labels = en.nav,
}: {
  isAdmin: boolean
  pendingDeletions: number
  dueTasks?: number
  unreadMessages?: number
  /** The viewer's language (English when omitted). */
  labels?: NavLabels
}): NavGroup[] {
  return NAV.filter((group) => isAdmin || !group.adminOnly)
    .map((group) => ({
      label: group.labelKey ? labels[group.labelKey] : null,
      items: group.items
        .filter((item) => isAdmin || !item.adminOnly)
        .map((item): NavItem => {
          const entry: NavItem = { href: item.href, label: labels[item.labelKey], icon: item.icon }
          if (item.href === '/deletion-requests' && pendingDeletions > 0) return { ...entry, badge: pendingDeletions }
          if (item.href === '/dashboard' && dueTasks > 0) return { ...entry, badge: dueTasks }
          if (item.href === '/eb3/messages' && unreadMessages > 0) return { ...entry, badge: unreadMessages }
          return entry
        }),
    }))
    .filter((group) => group.items.length > 0)
}

/** "/cases/123" lights up Cases; "/casesX" does not. */
export function isNavItemActive(pathname: string, href: string): boolean {
  // "Client messages" lives under /eb3 but is its own item, so EB-3 must not light up there.
  if (href === '/eb3' && (pathname === '/eb3/messages' || pathname.startsWith('/eb3/messages/'))) return false
  return pathname === href || pathname.startsWith(`${href}/`)
}

export const FAVORITE_ICONS: Record<FavoriteKind, LucideIcon> = {
  client: Users,
  eb3: Plane,
  case: FolderOpen,
  job: BriefcaseBusiness,
  lead: TrendingUp,
  view: Rows3,
}

/** The menu with my favorites as a group under Dashboard / Notifications; unchanged when I have none. */
export function withFavorites(groups: NavGroup[], favorites: readonly FavoriteLink[], heading: string = en.nav.favorites): NavGroup[] {
  if (favorites.length === 0) return groups
  const group: NavGroup = {
    label: heading,
    items: favorites.map((fav) => ({ href: fav.href, label: fav.label, icon: FAVORITE_ICONS[fav.kind] })),
  }
  return [groups[0], group, ...groups.slice(1)]
}
