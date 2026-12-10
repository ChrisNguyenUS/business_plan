import type { GrowthEventType } from '@mannaos/n400-growth'
import type { PromptDefinitionRow } from '@/lib/n400/profiling-status'
import { dictionaryFor } from '@/i18n/dictionaries'
import type { Lang } from '@/i18n/lang'

/** One rendered row of the lead timeline. */
export interface TimelineEntry {
  /** Material Symbols icon name. */
  icon: string
  title: string
  /** Secondary line; null renders nothing. */
  detail: string | null
}

/** payload is jsonb — every read has to tolerate a missing or wrong-typed
 *  field rather than throwing inside a server component render. */
function str(payload: Record<string, unknown>, key: string): string | null {
  const v = payload[key]
  return typeof v === 'string' && v.length > 0 ? v : null
}

function num(payload: Record<string, unknown>, key: string): number | null {
  const v = payload[key]
  return typeof v === 'number' ? v : null
}

/** 's6_speaking_help' → 'Speaking help'. The sN_ scenario prefix is an
 *  internal ordering tag, not something staff need to read. */
function ctaName(payload: Record<string, unknown>, unknown: string): string {
  const id = str(payload, 'cta_id')
  if (!id) return unknown
  const words = id.replace(/^s\d+_/, '').replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function joinDot(parts: (string | null)[]): string | null {
  const kept = parts.filter((p): p is string => p !== null && p.length > 0)
  return kept.length > 0 ? kept.join(' · ') : null
}

function attemptDetail(payload: Record<string, unknown>, e: { passed: string; failed: string }): string | null {
  const score = num(payload, 'score')
  const total = num(payload, 'total')
  if (score === null || total === null) return null
  const passed = payload['passed']
  const verdict = typeof passed === 'boolean' ? (passed ? e.passed : e.failed) : null
  return joinDot([`${score}/${total}`, verdict])
}

/**
 * Turn one n400_growth_events row into a renderable timeline entry.
 *
 * Every branch here corresponds to an event type in @mannaos/n400-growth.
 * The compiler — not the test — catches an unmapped event type: if a member of
 * GrowthEventType has no case above, TypeScript prevents it from reaching the
 * default clause, causing a compile error on the `never` assignment below.
 * The test documents that every defined type renders something useful.
 */
export function describeEvent(
  type: GrowthEventType,
  payload: Record<string, unknown>,
  /** Profiling definitions by question_key; without them prompts show raw keys. */
  questions?: ReadonlyMap<string, PromptDefinitionRow>,
  /** Wording of the titles; the stored question and answer text stays as saved. */
  lang: Lang = 'en',
): TimelineEntry {
  const e = dictionaryFor(lang).leads.events
  const key = str(payload, 'question_key')
  const question = (key && questions?.get(key)?.text_en) ?? key ?? e.unknown
  const rawAnswer = str(payload, 'answer')
  const answer =
    (key && rawAnswer && questions?.get(key)?.options.find((o) => o.value === rawAnswer)?.label_en) ??
    rawAnswer

  switch (type) {
    case 'account_created':
      return { icon: 'person_add', title: e.signedUp, detail: null }

    case 'onboarding_completed':
      return { icon: 'task_alt', title: e.onboarding, detail: null }

    case 'address_entered':
      return {
        icon: 'home_pin',
        title: e.address,
        detail: joinDot([str(payload, 'city'), str(payload, 'state')])?.replace(' · ', ', ') ?? null,
      }

    // One practice event is one graded question, not one session.
    case 'practice_completed':
      return {
        icon: 'school',
        title: e.practice,
        detail: attemptDetail(payload, e),
      }

    case 'mock_completed':
      return {
        icon: 'quiz',
        title: e.mock,
        detail: attemptDetail(payload, e),
      }

    case 'prompt_shown':
      return {
        icon: 'help',
        title: e.asked(question),
        detail: str(payload, 'surface'),
      }

    case 'prompt_answered':
      return {
        icon: 'check_circle',
        title: e.answered(question),
        detail: joinDot([answer, str(payload, 'surface')]),
      }

    case 'prompt_skipped':
      return {
        icon: 'cancel',
        title: e.skipped(question),
        detail: str(payload, 'surface'),
      }

    case 'cta_shown':
      return {
        icon: 'campaign',
        title: e.ctaShown(ctaName(payload, e.unknown)),
        detail: str(payload, 'surface'),
      }

    case 'cta_clicked':
      return {
        icon: 'ads_click',
        title: e.ctaClicked(ctaName(payload, e.unknown)),
        detail: str(payload, 'surface'),
      }

    case 'cta_dismissed':
      return {
        icon: 'do_not_disturb_on',
        title: e.ctaDismissed(ctaName(payload, e.unknown)),
        detail: str(payload, 'surface'),
      }

    case 'consultation_form_opened':
      return { icon: 'event', title: e.consultationForm, detail: null }

    // Reserved in the taxonomy, not emitted yet. Mapped so they render sensibly
    // if they ever start firing.
    case 'section_completed':
      return { icon: 'done_all', title: e.sectionCompleted, detail: null }
    case 'readiness_snapshot':
      return { icon: 'insights', title: e.readiness, detail: null }
    case 'app_shared':
      return { icon: 'share', title: e.shared, detail: null }
    case 'review_left':
      return { icon: 'star', title: e.review, detail: null }
    case 'friend_invited':
      return { icon: 'group_add', title: e.invited, detail: null }
    case 'push_disabled':
      return { icon: 'notifications_off', title: e.pushOff, detail: null }

    default: {
      // Compile-time exhaustiveness: if a member of GrowthEventType has no
      // branch above, `type` is not `never` here and this assignment fails to
      // compile. That is the check that actually protects us — see the note on
      // the test below.
      const unhandled: never = type;
      // Runtime fallback: event_type is an ungoverned TEXT column, so a value
      // outside the union can still arrive from the database. Degrade, never throw.
      return { icon: 'circle', title: String(unhandled), detail: null };
    }
  }
}
