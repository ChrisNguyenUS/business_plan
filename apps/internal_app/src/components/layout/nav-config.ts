import type { LucideIcon } from 'lucide-react'
import {
  Bell,
  BriefcaseBusiness,
  FileText,
  FolderOpen,
  Headset,
  LayoutDashboard,
  Plane,
  ScanSearch,
  Trash2,
  TrendingUp,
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

interface NavItemDef extends NavItem {
  adminOnly?: boolean
}

interface NavGroupDef {
  label: string | null
  adminOnly?: boolean
  items: NavItemDef[]
}

// Staff never see Jobs (rule of 2026-04-16, enforced again in proxy.ts and RLS)
// nor the Admin group; this list only decides what the menu shows.
const NAV: NavGroupDef[] = [
  {
    label: null,
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    label: 'Records',
    items: [
      { href: '/cases', label: 'Cases', icon: FolderOpen },
      { href: '/clients', label: 'Clients', icon: Users },
      { href: '/eb3', label: 'EB-3', icon: Plane },
      { href: '/jobs', label: 'Jobs', icon: BriefcaseBusiness, adminOnly: true },
    ],
  },
  {
    label: 'Sales',
    items: [
      { href: '/leads', label: 'Leads', icon: TrendingUp },
      { href: '/consultations', label: 'Consultations', icon: Headset },
    ],
  },
  {
    label: 'Tools',
    items: [
      { href: '/pdf-generator', label: 'PDF Generator', icon: FileText },
      { href: '/tracker', label: 'USCIS Tracker', icon: ScanSearch },
    ],
  },
  {
    label: 'Admin',
    adminOnly: true,
    items: [{ href: '/deletion-requests', label: 'Deletion requests', icon: Trash2 }],
  },
]

/** The menu for one viewer: admin-only entries removed, badge counts attached. */
export function buildNav({
  isAdmin,
  pendingDeletions,
}: {
  isAdmin: boolean
  pendingDeletions: number
}): NavGroup[] {
  return NAV.filter((group) => isAdmin || !group.adminOnly)
    .map((group) => ({
      label: group.label,
      items: group.items
        .filter((item) => isAdmin || !item.adminOnly)
        .map((item): NavItem => {
          const entry: NavItem = { href: item.href, label: item.label, icon: item.icon }
          return item.href === '/deletion-requests' && pendingDeletions > 0
            ? { ...entry, badge: pendingDeletions }
            : entry
        }),
    }))
    .filter((group) => group.items.length > 0)
}

/** "/cases/123" lights up Cases; "/casesX" does not. */
export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}
