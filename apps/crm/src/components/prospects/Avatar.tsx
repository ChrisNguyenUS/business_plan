function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export function Avatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  const box = size === 'md' ? 'size-9 text-xs' : 'size-6 text-[10px]'
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-violet-100 font-semibold text-violet-700 ${box}`} aria-hidden>
      {initials(name)}
    </span>
  )
}
