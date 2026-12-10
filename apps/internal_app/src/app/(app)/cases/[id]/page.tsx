import { ArrowUpRight, ChartColumn, FileText, FolderOpen } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { getIsFavorite } from '@/actions/views'
import { Chip } from '@/components/ui/chip'
import { getCase } from '@/actions/cases'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { CASE_STATUS_LABELS, type CaseStatus } from '@/types'
import { getLang, getT } from '@/i18n/server'
import { formatDate, toAppDate } from '@/i18n/format'
import StatusDropdown from '@/components/cases/StatusDropdown'
import DocumentChecklist from '@/components/cases/DocumentChecklist'
import ReceiptNumberForm from '@/components/cases/ReceiptNumberForm'
import DeleteCaseButton from '@/components/cases/DeleteCaseButton'
import RequestDeletionButton from '@/components/deletion/RequestDeletionButton'
import PendingRequestBanner from '@/components/deletion/PendingRequestBanner'
import { getPendingRequestFor } from '@/actions/deletion-requests'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { createClient } from '@/lib/supabase/server'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { listTasksFor } from '@/lib/tasks/tasks-db'
import { listNotes } from '@/lib/notes/notes-db'
import { todayInTexas } from '@/lib/tasks/dates'
import { RecordVisit } from '@/components/search/RecordVisit'
import { personName } from '@/lib/search/format'

export const dynamic = 'force-dynamic'

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const t = await getT()
  const lang = await getLang()
  const d = t.cases.detail
  const caseData = await getCase(id).catch(() => null)
  if (!caseData) notFound()
  const [isAdmin, pendingRequest, starred] = await Promise.all([
    isCurrentUserAdmin(),
    getPendingRequestFor('case', id),
    getIsFavorite('case', id),
  ])
  const supabase = await createClient()
  const [tasks, notes] = await Promise.all([
    listTasksFor(supabase, { kind: 'case', id }).catch((error: unknown) => {
      console.error('[case] tasks failed', error)
      return []
    }),
    listNotes(supabase, { kind: 'case', id }).catch((error: unknown) => {
      console.error('[case] notes failed', error)
      return []
    }),
  ])
  const today = todayInTexas(new Date())

  const c = caseData as any
  const primaryClient = c.primary_client
  const secondaryClient = c.secondary_client
  const forms = c.case_forms ?? []
  const documents = c.documents ?? []
  const receivedDocs = documents.filter((d: any) => d.received).length
  const totalDocs = documents.length

  const caseStatus = c.status as CaseStatus
  const packageName: string | null = c.package_type
    ? (t.cases.packages[c.package_type] ?? c.package_type.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()))
    : null
  const filingText = (mode: string) => d.filing(t.cases.filingModes[mode] ?? mode)
  const daysSince = Math.floor((Date.now() - new Date(c.created_at).getTime()) / (1000 * 60 * 60 * 24))
  const estCompletion = formatDate(toAppDate(new Date(new Date().setMonth(new Date().getMonth() + 6)).toISOString()), lang)

  return (
    <>
      <RecordVisit kind="case" id={id} label={personName(primaryClient)} />
      <PageHeader
        icon={FolderOpen}
        title={primaryClient ? `${primaryClient.first_name} ${primaryClient.last_name}` : `MOS-${id.split('-')[0].toUpperCase()}`}
        breadcrumb={[{ label: t.nav.cases, href: '/cases' }]}
        navLabel={t.shell.breadcrumb}
        actions={
          <>
            <FavoriteButton kind="case" target={id} initial={starred} />
            <StatusDropdown caseId={id} currentStatus={caseStatus} />
            {isAdmin ? (
              <DeleteCaseButton id={id} />
            ) : (
              <RequestDeletionButton entityType="case" entityId={id} alreadyPending={!!pendingRequest} />
            )}
          </>
        }
      />
    <div className="space-y-6 max-w-7xl">
      {pendingRequest && (
        <PendingRequestBanner
          entityType="case"
          requesterName={pendingRequest.requesterName}
          createdAt={pendingRequest.createdAt}
        />
      )}

      <h2 className="text-lg font-semibold text-fg">
        {packageName ?? c.case_type.toUpperCase()}
      </h2>

      {/* Case Header Card */}
      <section className="bg-background rounded-lg p-6 border border-line">
        <div className="grid grid-cols-12 gap-8">
          <div className="col-span-12 lg:col-span-4">
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h3 className="text-lg font-semibold text-fg">MOS-{id.split('-')[0].toUpperCase()}</h3>
              <Chip tone="teal">
                {packageName ? d.packageChip(packageName.toLowerCase()) : (t.cases.types[c.case_type] ?? c.case_type)}
              </Chip>
            </div>
            <p className="text-sm text-fg-secondary font-medium">{d.created} <span className="text-fg">{formatDate(toAppDate(c.created_at), lang)}</span></p>
            <p className="text-sm text-fg-secondary font-medium mt-1">{d.status} <span className="text-fg">{(lang === 'en' ? CASE_STATUS_LABELS[caseStatus] : t.statuses.case[caseStatus]) ?? caseStatus}</span></p>
          </div>
          <div className="col-span-12 lg:col-span-8 flex justify-start lg:justify-end space-x-12 lg:border-l border-line lg:pl-12">
            {primaryClient && (
              <div className="flex flex-col justify-center">
                <p className="text-xs text-fg-tertiary mb-1">{c.case_type === 'package' ? d.petitioner : d.client}</p>
                <Link className="text-primary font-medium hover:underline" href={`/clients/${primaryClient.id}`}>
                  {primaryClient.last_name}, {primaryClient.first_name}
                </Link>
                {c.case_type === 'package' && <p className="text-xs text-fg-secondary mt-1">{d.beneficiarySpouse}</p>}
              </div>
            )}
            {secondaryClient && (
              <div className="flex flex-col justify-center">
                <p className="text-xs text-fg-tertiary mb-1">{d.beneficiary}</p>
                <Link className="text-primary font-medium hover:underline" href={`/clients/${secondaryClient.id}`}>
                  {secondaryClient.last_name}, {secondaryClient.first_name}
                </Link>
                <p className="text-xs text-fg-secondary mt-1">{d.foreignSpouse}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Split */}
      <div className="grid grid-cols-12 gap-8">

        {/* Left: Document Checklist */}
        <div className="col-span-12 lg:col-span-8">
          <DocumentChecklist
            documents={documents.map((d: any) => ({
              id: d.id,
              label: d.label,
              required: d.required,
              received: d.received,
              case_form_id: d.case_form_id,
            }))}
            forms={forms.map((f: any) => ({ id: f.id, form_type: f.form_type }))}
            caseId={id}
            totalDocs={totalDocs}
            receivedDocs={receivedDocs}
          />
        </div>

        {/* Right: Secondary Info */}
        <div className="col-span-12 lg:col-span-4 space-y-8">
          <TasksPanel tasks={tasks} link={{ kind: 'case', id }} today={today} />
          <NotesPanel record={{ kind: 'case', id }} notes={notes} legacy={c.notes ?? null} isAdmin={isAdmin} />

          {/* Filing Assistant Section */}
          <section>
            <h4 className="text-xs font-medium text-fg-tertiary mb-3">{d.filingAssistant}</h4>
            <div className="grid grid-cols-1 gap-3">
              {forms.length === 0 ? (
                <div className="p-4 bg-background rounded-lg border border-dashed border-line text-center text-sm text-fg-secondary">
                  {d.noForms}
                </div>
              ) : (
                forms.map((form: any) => (
                  <div key={form.id} className="bg-background p-4 rounded-lg flex items-center justify-between border border-line hover:border-brand transition-all">
                    <div>
                      <h5 className="text-sm font-bold text-fg">{d.form(form.form_type?.toUpperCase())}</h5>
                      <p className="text-[10px] text-fg-secondary">{filingText(form.filing_mode)}</p>
                    </div>
                    {form.filing_mode === 'online' ? (
                      <Link href={`/cases/${id}/filing/${form.id}`} className="text-primary text-xs font-bold flex items-center hover:opacity-80">
                        {d.openFiling}
                        <ArrowUpRight className="size-3 ml-1" aria-hidden />
                      </Link>
                    ) : (
                      <Link href={`/cases/${id}/pdf/${form.id}`} className="text-primary text-xs font-bold flex items-center hover:opacity-80">
                        {d.generatePdf}
                        <FileText className="size-3 ml-1" aria-hidden />
                      </Link>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Receipt Numbers */}
          <ReceiptNumberForm
            forms={forms.map((f: any) => ({
              id: f.id,
              form_type: f.form_type,
              receipt_number: f.receipt_number,
              current_uscis_status: f.current_uscis_status,
            }))}
          />

          {/* Case Timeline */}
          <section className="text-white p-6 rounded-lg relative overflow-hidden bg-primary">
            <div className="relative z-10">
              <p className="text-xs font-medium opacity-80 mb-4">{d.timeline}</p>
              <div className="flex items-end justify-between space-x-1 h-12 mb-4">
                <div className="w-full bg-background/20 h-4 rounded-t-sm"></div>
                <div className="w-full bg-background/40 h-8 rounded-t-sm"></div>
                <div className="w-full bg-background/60 h-6 rounded-t-sm"></div>
                <div className="w-full bg-background/80 h-10 rounded-t-sm"></div>
                <div className="w-full bg-background h-12 rounded-t-sm"></div>
              </div>
              <p className="text-sm font-bold">{d.daysSince(daysSince)}</p>
              <p className="text-xs opacity-80">{d.estCompletion(estCompletion)}</p>
            </div>
            <div className="absolute right-0 bottom-0 opacity-10 pointer-events-none">
              <ChartColumn className="size-4" aria-hidden />
            </div>
          </section>

        </div>
      </div>
    </div>
    </>
  )
}
