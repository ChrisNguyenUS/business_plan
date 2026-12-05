import type { LeadStatus } from '@mannaos/n400-growth'
import type { Eb3Event } from '@/lib/eb3/types'
import type { Eb3Category, Eb3Path, Eb3Stage } from '@/lib/eb3/stages'
import type { TaskRow } from '@/lib/tasks/types'
import type { NoteRow } from '@/lib/notes/types'

interface WithTasks {
  tasks: TaskRow[]
  today: string
  starred: boolean
}

export interface ClientPeekData extends WithTasks {
  kind: 'client'
  id: string
  name: string
  phone: string | null
  email: string | null
  aNumber: string | null
  dateOfBirth: string | null
  address: string | null
  cases: { id: string; status: string; caseType: string }[]
  eb3: { id: string; stage: Eb3Stage }[]
  notes: NoteRow[]
  legacyNotes: string | null
  isAdmin: boolean
}

export interface CasePeekData extends WithTasks {
  kind: 'case'
  id: string
  name: string
  clientId: string | null
  status: string
  caseType: string
  forms: { id: string; formType: string; receipt: string | null }[]
  notes: NoteRow[]
  legacyNotes: string | null
  isAdmin: boolean
}

export interface Eb3PeekData extends WithTasks {
  kind: 'eb3'
  id: string
  name: string
  clientId: string | null
  stage: Eb3Stage
  path: Eb3Path
  category: Eb3Category
  employer: string | null
  priorityDate: string | null
  events: Eb3Event[]
}

export interface LeadPeekData {
  kind: 'lead'
  id: string
  name: string
  email: string | null
  signedUp: string | null
  journeyStage: string | null
  score: number
  status: LeadStatus
  lastActive: string | null
  hiddenAt: string | null
  starred: boolean
}

export type PeekData = ClientPeekData | CasePeekData | Eb3PeekData | LeadPeekData
