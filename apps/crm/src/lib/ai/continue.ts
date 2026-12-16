// When a multi-step request has steps left after a card is saved, the browser
// sends one hidden follow-up so the model prepares the next card. Pure helpers
// so the rules are testable; nothing here confirms anything: every new card
// still needs a click.

export const MAX_AUTO_CONTINUES = 3

export interface ContinueInput {
  /** The steps the model recorded on the turn that produced the card. */
  remaining: string | undefined
  /** Auto-continues already sent for the current user message. */
  used: number
  /** State of every card of that turn, this one included (already 'saved'). */
  cardStatuses: (string | undefined)[]
  /** A model call is already running. */
  busy: boolean
}

export function shouldAutoContinue({ remaining, used, cardStatuses, busy }: ContinueInput): boolean {
  if (busy || used >= MAX_AUTO_CONTINUES) return false
  if (!remaining || remaining.trim() === '') return false
  // Any card still open (or cancelled, or failed) means staff are not done with this step.
  return cardStatuses.length > 0 && cardStatuses.every((s) => s === 'saved')
}

/** The hidden user turn. `summary` already carries the new record id ("Created client … (id …).") */
export function continueMessage(summary: string, remaining: string): string {
  return `${summary} Tiếp tục các bước còn lại của yêu cầu trên (đã ghi: ${remaining.trim()}), dùng id vừa tạo nếu cần; nếu không còn gì thì trả lời ngắn 'Xong.'`
}

/** Hidden turns (result notes, auto-continue prompts) go to the model but are never drawn. */
export function visibleTurns<T extends { hidden?: boolean }>(turns: T[]): T[] {
  return turns.filter((t) => !t.hidden)
}
