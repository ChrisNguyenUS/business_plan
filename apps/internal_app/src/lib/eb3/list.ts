import type { ClientBrief } from '@/lib/jobs/types'
import { SIDE_STAGES, isEb3Stage, type Eb3Path, type Eb3Stage } from './stages'

export interface ListParams {
  view: 'table' | 'kanban'
  q: string
  stage: Eb3Stage | null
  branch: 'vn' | 'us'
  showSide: boolean
}

const DEFAULTS: ListParams = { view: 'table', q: '', stage: null, branch: 'vn', showSide: false }

/** The /eb3 URL is the only state of the list page; anything unknown falls back to the default. */
export function parseListParams(raw: Record<string, string | undefined>): ListParams {
  return {
    view: raw.view === 'kanban' ? 'kanban' : 'table',
    q: (raw.q ?? '').trim(),
    stage: isEb3Stage(raw.stage) ? raw.stage : null,
    branch: raw.branch === 'us' ? 'us' : 'vn',
    showSide: raw.side === '1',
  }
}

export function listHref(params: ListParams, patch: Partial<ListParams>): string {
  const next = { ...params, ...patch }
  const search = new URLSearchParams()
  if (next.view !== DEFAULTS.view) search.set('view', next.view)
  if (next.q) search.set('q', next.q)
  if (next.stage) search.set('stage', next.stage)
  if (next.branch !== DEFAULTS.branch) search.set('branch', next.branch)
  if (next.showSide) search.set('side', '1')
  const query = search.toString()
  return query ? `/eb3?${query}` : '/eb3'
}

export function clientName(client: ClientBrief | null): string {
  return client ? `${client.last_name}, ${client.first_name}` : 'Unknown client'
}

/** Lower case without Vietnamese accents, so "nguyen" finds "Nguyễn". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function filterCases<T extends { stage: Eb3Stage; client: ClientBrief | null }>(
  rows: T[],
  { q, stage }: { q: string; stage: Eb3Stage | null }
): T[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  return rows.filter((row) => {
    if (stage && row.stage !== stage) return false
    if (words.length === 0) return true
    const name = fold(clientName(row.client))
    return words.every((word) => name.includes(word))
  })
}

export function branchPath(branch: 'vn' | 'us'): Eb3Path {
  return branch === 'us' ? 'us_aos' : 'vn_consular'
}

export function kanbanCases<T extends { stage: Eb3Stage; path: Eb3Path }>(
  rows: T[],
  branch: 'vn' | 'us',
  showSide: boolean
): T[] {
  const path = branchPath(branch)
  return rows.filter(
    (row) => row.path === path && (showSide || !(SIDE_STAGES as readonly string[]).includes(row.stage))
  )
}

const DAY_MS = 86_400_000

/** Whole days since the last stage change; `now` defaults to the clock (kept out of render bodies). */
export function daysInStage(stageChangedAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(stageChangedAt)) / DAY_MS))
}
