'use client'

import { useMemo, useState } from 'react'
import { DropdownMenu } from 'radix-ui'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight, CalendarCheck, CalendarClock, CalendarX, ChevronDown, ChevronUp, History, Info, Layers, MessageCircle,
  MessagesSquare, MoreHorizontal, Pencil, PencilLine, Phone, SquarePen, UserCheck, UserPlus, Users,
} from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Tip } from '@/components/ui/tip'
import { useTimeZone } from '@/components/time/TimeZoneContext'
import { ACTIVITY_FILTERS, buildActivity, filterActivity, isClaim, type ActivityFilter, type ActivityItem } from '@/lib/crm/activity'
import { chatActivity } from '@/lib/crm/chat'
import { teamNames } from '@/lib/crm/team'
import { formatShort } from '@/lib/crm/tz'
import { editLines, editSection } from '@/lib/crm/edits'
import type { ChatMessage, FollowUpTask, Interaction, InteractionRevision, NoteRevision, OwnerEvent, ProspectEdit, StageEvent, TeamMember } from '@/lib/crm/types'
import { EditInteractionDialog } from './EditInteractionDialog'
import { memberName } from './FollowUpBlock'
import { StagePill } from './StagePill'
import { vi } from '@/i18n/vi'

const PAGE = 10

const OUTCOME_TONE: Record<Interaction['outcome'], string> = {
  reached: 'bg-emerald-50 text-emerald-700',
  no_answer: 'bg-amber-50 text-amber-800',
  callback: 'bg-sky-50 text-sky-700',
  refused: 'bg-red-50 text-red-700',
  invalid_number: 'bg-red-50 text-red-700',
}

const CHANNEL_ICON: Record<Interaction['channel'], LucideIcon> = { call: Phone, messenger: MessageCircle, zalo: MessagesSquare, in_person: Users }

const FILTER_ICON: Record<ActivityFilter, LucideIcon | null> = {
  all: null, talk: Phone, follow_up: CalendarClock, stage: Layers, note: SquarePen, chat: MessageCircle,
}

function itemIcon(item: ActivityItem): LucideIcon {
  switch (item.kind) {
    case 'talk': return CHANNEL_ICON[item.row.channel]
    case 'stage': return Layers
    case 'created': return UserPlus
    case 'owner': return UserCheck
    case 'note': return SquarePen
    case 'edit': return PencilLine
    case 'chat': return MessageCircle
    case 'follow_up': return item.event === 'scheduled' ? CalendarClock : item.event === 'done' ? CalendarCheck : CalendarX
  }
}

/** Compact secondary surface under a row (follow-up, old note text). */
function SubRow({ icon: Icon, children }: { icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="mt-1.5 flex min-w-0 items-start gap-2 rounded-lg bg-neutral-50 px-3 py-1.5 text-xs text-neutral-600">
      {Icon && <Icon className="mt-px size-3.5 shrink-0 text-neutral-500" aria-hidden />}
      <div className="min-w-0 line-clamp-2">{children}</div>
    </div>
  )
}

function FollowUpLine({ f, when }: { f: FollowUpTask; when: (iso: string) => string }) {
  return (
    <SubRow icon={CalendarClock}>
      <span className="font-medium text-neutral-800">{vi.activity.followUpRow}: </span>
      {f.next_action ? `${f.next_action} · ` : ''}{when(f.due_at)}
    </SubRow>
  )
}

type Props = {
  interactions: Interaction[]
  events: StageEvent[]
  ownerEvents?: OwnerEvent[]
  edits?: ProspectEdit[]
  followUps: FollowUpTask[]
  noteRevisions: NoteRevision[]
  messages?: ChatMessage[]
  interactionRevisions: InteractionRevision[]
  team: TeamMember[]
  meId: string | null
  isAdmin: boolean
}

export function ActivityFeed(props: Props) {
  const { team, meId, isAdmin } = props
  const tz = useTimeZone()
  const [filter, setFilter] = useState<ActivityFilter>('all')
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<Interaction | null>(null)
  const [revisionsOf, setRevisionsOf] = useState<Interaction | null>(null)
  const [detail, setDetail] = useState<ActivityItem | null>(null)
  const items = useMemo(() => buildActivity({ ...props, chat: chatActivity(props.messages ?? [], tz, teamNames(props.team)) }), [props, tz])
  const filtered = filterActivity(items, filter)
  const shown = filtered.slice(0, limit)
  const revisions = useMemo(() => {
    const m = new Map<string, InteractionRevision[]>()
    for (const r of props.interactionRevisions) m.set(r.interaction_id, [...(m.get(r.interaction_id) ?? []), r])
    return m
  }, [props.interactionRevisions])
  const who = (id: string | null) => memberName(team, id)
  const when = (iso: string) => formatShort(iso, tz)
  const canEdit = (r: Interaction) => isAdmin || (meId !== null && r.author_id === meId)
  /** Last edit time: the newest revision snapshot was taken at that edit. */
  const editedAt = (r: Interaction) => (revisions.get(r.id) ?? []).reduce<string | null>((m, x) => (m === null || x.edited_at > m ? x.edited_at : m), null) ?? r.updated_at ?? null

  function title(item: ActivityItem): React.ReactNode {
    const t = vi.activity.titles
    switch (item.kind) {
      case 'talk': return vi.channel[item.row.channel]
      case 'stage': return t.stage
      case 'created': return t.created
      case 'owner': return isClaim(item.row) ? t.claim : t.owner
      case 'note': return t.note
      case 'edit': return t.edit
      case 'follow_up': return t[item.event]
      case 'chat': return vi.activity.chatTitle(vi.chat.channel[item.row.channel] ?? item.row.channel, item.row.total)
    }
  }

  function badge(item: ActivityItem): React.ReactNode {
    if (item.kind === 'talk')
      return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${OUTCOME_TONE[item.row.outcome]}`}>{vi.outcome[item.row.outcome]}</span>
    if (item.kind === 'edit') {
      const section = editSection(item.row)
      return section ? <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">{vi.edits.sections[section]}</span> : null
    }
    if (item.kind === 'stage')
      return (
        <span className="flex items-center gap-1.5">
          <StagePill stage={item.row.from_stage!} />
          <ArrowRight className="size-3.5 text-neutral-400" aria-label="→" />
          <StagePill stage={item.row.to_stage} />
        </span>
      )
    return null
  }

  function body(item: ActivityItem): React.ReactNode {
    switch (item.kind) {
      case 'talk': {
        const r = item.row
        return (
          <>
            {(r.summary || r.customer_questions) && (
              <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-neutral-700">{r.summary || r.customer_questions}</p>
            )}
            {item.followUp && <FollowUpLine f={item.followUp} when={when} />}
          </>
        )
      }
      case 'note':
        return item.row.notes ? <SubRow><span className="font-medium text-neutral-800">{vi.activity.oldNotes}: </span>{item.row.notes}</SubRow> : null
      case 'follow_up':
        return item.event === 'scheduled' ? <FollowUpLine f={item.row} when={when} /> : null
      case 'edit': {
        const lines = editLines(item.row)
        return (
          <SubRow>
            {lines.slice(0, 2).map((l) => (
              <span key={l.field} className="block truncate"><span className="font-medium text-neutral-800">{l.label}:</span> {l.from} → {l.to}</span>
            ))}
            {lines.length > 2 && <span className="block text-neutral-500">{vi.edits.more(lines.length - 2)}</span>}
          </SubRow>
        )
      }
      case 'owner': {
        if (isClaim(item.row)) return null
        const name = (id: string | null) => (id === null ? vi.activity.unassigned : who(id))
        return <p className="mt-1 text-sm text-neutral-700">{vi.activity.ownerChange(name(item.row.from_owner), name(item.row.to_owner))}</p>
      }
      case 'chat': {
        const c = item.row
        const parts = [
          c.customer > 0 ? vi.activity.chatCustomer(c.customer) : null,
          ...c.staff.map((s) => vi.activity.chatStaff(s.name, s.count)),
          c.bot > 0 ? vi.activity.chatBot(c.bot) : null,
        ].filter((x): x is string => x !== null)
        return (
          <p className="mt-1 text-sm text-neutral-700">
            {parts.join(' · ')}
            {c.failed > 0 && <span className="font-medium text-red-600">{parts.length > 0 ? ' · ' : ''}{vi.activity.chatFailed(c.failed)}</span>}
          </p>
        )
      }
      default:
        return null
    }
  }

  const hasDetail = (item: ActivityItem) => item.kind === 'talk' || item.kind === 'edit' || (item.kind === 'note' && !!item.row.notes)

  function row(item: ActivityItem, last: boolean) {
    const Icon = itemIcon(item)
    const r = item.kind === 'talk' ? item.row : null
    const old = r ? revisions.get(r.id) ?? [] : []
    const edited = r?.edited_by ? editedAt(r) : null
    const open = hasDetail(item) ? () => setDetail(item) : undefined
    return (
      <li key={item.id} className="relative flex gap-3 pt-2.5">
        {!last && <span className="absolute -bottom-2.5 left-4 top-[3.125rem] w-px bg-brand-100" aria-hidden />}
        <span className="relative flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-100/70 text-brand-700">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className={`min-w-0 flex-1 pb-2.5 ${last ? "" : "border-b border-neutral-100"}`}>
          <div className="flex items-start gap-2">
            <div
              className={`min-w-0 flex-1 ${open ? 'cursor-pointer rounded-md outline-none focus-visible:ring-3 focus-visible:ring-brand-500/30' : ''}`}
              {...(open ? { role: 'button', tabIndex: 0, onClick: open, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } } } : {})}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold text-neutral-900">{title(item)}</span>
                {badge(item)}
              </div>
              <p className="mt-0.5 text-xs text-neutral-500">
                {item.kind === 'chat' ? vi.chat.messagesTitle : item.by ? vi.activity.byLine(who(item.by)) : vi.activity.byLine(vi.team.unknown)}
                {r?.duration_minutes != null && ` · ${vi.detail.minutes(r.duration_minutes)}`}
                {r?.edited_by && <span className="italic"> · {edited ? vi.activity.editedBy(who(r.edited_by), when(edited)) : vi.activity.edited}</span>}
              </p>
            </div>
            <time dateTime={item.at} className="shrink-0 pt-0.5 text-xs tabular-nums text-neutral-500">{when(item.at)}</time>
            {(open || (r && (canEdit(r) || old.length > 0))) ? (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger aria-label={vi.activity.moreActions} className="-mt-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 data-[state=open]:bg-neutral-100">
                  <MoreHorizontal className="size-4" aria-hidden />
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" sideOffset={4} className="z-50 min-w-44 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-[0_4px_16px_rgb(0_0_0/0.08)]">
                    {open && <MenuItem icon={Info} label={vi.activity.viewDetail} onSelect={open} />}
                    {r && canEdit(r) && <MenuItem icon={Pencil} label={vi.activity.edit} onSelect={() => setEditing(r)} />}
                    {r && old.length > 0 && <MenuItem icon={History} label={vi.activity.revisions(old.length)} onSelect={() => setRevisionsOf(r)} />}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            ) : <span className="size-8 shrink-0" aria-hidden />}
          </div>
          {/* Full width under the header, so the follow-up row is not squeezed on phones; the header is the keyboard target. */}
          <div onClick={open} className={open ? 'cursor-pointer' : undefined}>{body(item)}</div>
        </div>
      </li>
    )
  }

  const count = (f: ActivityFilter) => filterActivity(items, f).length

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="font-semibold">{vi.activity.title}</h2>
          <Tip label={vi.activity.info} wrap>
            <button type="button" aria-label={vi.activity.info} className="flex size-6 items-center justify-center rounded-full text-neutral-400 hover:text-neutral-700">
              <Info className="size-4" aria-hidden />
            </button>
          </Tip>
        </div>
        <span className="text-xs text-neutral-500">{vi.activity.countLabel(items.length)}</span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={vi.activity.title}>
        {ACTIVITY_FILTERS.map((f) => {
          const Icon = FILTER_ICON[f]
          const on = filter === f
          return (
            <button
              key={f}
              type="button"
              aria-pressed={on}
              onClick={() => { setFilter(f); setLimit(PAGE) }}
              className={`flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs ${on ? 'border-brand-600 bg-brand-50 font-medium text-brand-700' : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'}`}
            >
              {Icon && <Icon className="size-3.5" aria-hidden />}
              {vi.activity.filter[f]}
              <span className={`tabular-nums ${on ? 'text-brand-600' : 'text-neutral-400'}`}>{count(f)}</span>
            </button>
          )
        })}
      </div>
      {filtered.length === 0 ? (
        <p className="rounded-lg bg-neutral-50 px-4 py-6 text-center text-sm text-neutral-500">{vi.activity.empty}</p>
      ) : (
        <ol className="group/feed flex flex-col">
          {shown.map((item, i) => row(item, i === shown.length - 1))}
        </ol>
      )}
      {filtered.length > PAGE && (
        <button
          type="button"
          onClick={() => setLimit(limit >= filtered.length ? PAGE : limit + PAGE)}
          className="flex min-h-9 items-center justify-center gap-1 border-t border-neutral-100 pt-2 text-sm font-medium text-brand-700 hover:text-brand-900"
        >
          {limit >= filtered.length
            ? <>{vi.activity.showLess} <ChevronUp className="size-4" aria-hidden /></>
            : <>{vi.activity.showMore(filtered.length - limit)} <ChevronDown className="size-4" aria-hidden /></>}
        </button>
      )}

      {editing && <EditInteractionDialog key={editing.id} row={editing} open onOpenChange={(o) => { if (!o) setEditing(null) }} />}

      <Dialog open={detail !== null} onOpenChange={(o) => { if (!o) setDetail(null) }}>
        <DialogContent title={vi.activity.detailTitle} className="max-h-[80dvh] max-w-lg overflow-y-auto">
          {detail?.kind === 'talk' && <TalkDetail r={detail.row} followUp={detail.followUp} who={who} when={when} />}
          {detail?.kind === 'edit' && (
            <div className="flex flex-col gap-3 text-sm">
              <p className="text-xs text-neutral-500">{when(detail.at)} · {vi.activity.byLine(who(detail.by))}</p>
              <ul className="flex flex-col gap-2">
                {editLines(detail.row).map((l) => (
                  <li key={l.field} className="rounded-lg bg-neutral-50 p-3">
                    <p className="font-medium">{l.label}</p>
                    <p className="mt-1 whitespace-pre-wrap text-neutral-700"><span className="text-neutral-500 line-through">{l.from}</span> → {l.to}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {detail?.kind === 'note' && (
            <div className="flex flex-col gap-2 text-sm">
              <p className="text-xs text-neutral-500">{when(detail.at)} · {vi.activity.byLine(who(detail.by))}</p>
              <p className="font-medium">{vi.activity.oldNotes}</p>
              <p className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3">{detail.row.notes}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={revisionsOf !== null} onOpenChange={(o) => { if (!o) setRevisionsOf(null) }}>
        <DialogContent title={vi.activity.revisionsTitle} className="max-h-[80dvh] max-w-lg overflow-y-auto">
          <ol className="flex flex-col gap-3">
            {(revisionsOf ? revisions.get(revisionsOf.id) ?? [] : []).map((rev) => {
              const s = rev.snapshot
              return (
                <li key={rev.id} className="flex flex-col gap-1 rounded-lg border border-neutral-200 p-3 text-sm">
                  <p className="text-xs text-neutral-500">{vi.activity.revisionAt(when(rev.edited_at), who(rev.edited_by))}</p>
                  <p className="text-xs">
                    {s.occurred_at ? when(s.occurred_at) : ''}{s.channel ? ` · ${vi.channel[s.channel]}` : ''}{s.outcome ? ` · ${vi.outcome[s.outcome]}` : ''}
                  </p>
                  {s.topics && s.topics.length > 0 && <p className="text-xs text-brand-700">{s.topics.map((t) => vi.topic[t]).join(', ')}</p>}
                  {s.summary && <p className="whitespace-pre-wrap">{s.summary}</p>}
                  {s.customer_questions && <p><span className="font-medium">{vi.detail.questions}: </span>{s.customer_questions}</p>}
                  {s.notes_to_remember && <p><span className="font-medium">{vi.detail.remember}: </span>{s.notes_to_remember}</p>}
                </li>
              )
            })}
          </ol>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function MenuItem({ icon: Icon, label, onSelect }: { icon: LucideIcon; label: string; onSelect: () => void }) {
  return (
    <DropdownMenu.Item onSelect={onSelect} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-neutral-700 outline-none data-[highlighted]:bg-neutral-100 data-[highlighted]:text-neutral-900">
      <Icon className="size-4 text-neutral-500" aria-hidden /> {label}
    </DropdownMenu.Item>
  )
}

function TalkDetail({ r, followUp, who, when }: { r: Interaction; followUp: FollowUpTask | null; who: (id: string | null) => string; when: (iso: string) => string }) {
  const a = vi.activity
  const field = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[7rem_1fr] gap-2"><dt className="text-neutral-500">{label}</dt><dd className="min-w-0">{value}</dd></div>
  )
  return (
    <div className="flex flex-col gap-3 text-sm">
      <dl className="flex flex-col gap-1.5">
        {field(a.atLabel, when(r.occurred_at))}
        {field(a.channelLabel, vi.channel[r.channel])}
        {field(a.resultLabel, <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${OUTCOME_TONE[r.outcome]}`}>{vi.outcome[r.outcome]}</span>)}
        {r.duration_minutes != null && field(a.duration, vi.detail.minutes(r.duration_minutes))}
        {field(a.byLabel, who(r.author_id))}
        {r.topics.length > 0 && field(a.topicsLabel, (
          <span className="flex flex-wrap gap-1">{r.topics.map((t) => <span key={t} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">{vi.topic[t]}</span>)}</span>
        ))}
      </dl>
      {r.summary && <div><p className="font-medium">{a.summary}</p><p className="whitespace-pre-wrap text-neutral-700">{r.summary}</p></div>}
      {r.customer_questions && <div><p className="font-medium">{vi.detail.questions}</p><p className="whitespace-pre-wrap text-neutral-700">{r.customer_questions}</p></div>}
      {r.notes_to_remember && <div><p className="font-medium">{vi.detail.remember}</p><p className="whitespace-pre-wrap text-neutral-700">{r.notes_to_remember}</p></div>}
      {followUp && <FollowUpLine f={followUp} when={when} />}
    </div>
  )
}
