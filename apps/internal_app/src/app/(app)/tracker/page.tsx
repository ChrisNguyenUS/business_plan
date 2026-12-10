import { createClient } from '@/lib/supabase/server'
import { setReceiptNumber, checkCaseStatus } from '@/actions/tracker'
import Link from 'next/link'
import { ScanSearch } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { getLang } from '@/i18n/server'
import { dictionaryFor } from '@/i18n/dictionaries'
import { formatDate, toAppDate } from '@/i18n/format'

export default async function TrackerPage() {
  const lang = await getLang()
  const dict = dictionaryFor(lang)
  const t = dict.tracker
  const supabase = await createClient()

  // Get all case forms that have a case attached
  const { data: forms } = await supabase
    .from('case_forms')
    .select(`
      id, form_type, receipt_number, current_uscis_status, last_checked_at,
      cases (
        id, primary_client_id, secondary_client_id,
        primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)
      )
    `)
    .not('cases', 'is', null)
    .order('last_checked_at', { ascending: true, nullsFirst: true })

  return (
    <>
      <PageHeader icon={ScanSearch} title={dict.nav.uscisTracker} navLabel={dict.shell.breadcrumb} />
      <div className="overflow-x-auto rounded-lg border border-line bg-background">
        <table className="w-full text-left text-sm text-fg">
          <thead className="text-xs text-fg-tertiary border-b border-line">
            <tr>
              <th className="px-3 py-2 font-normal">{t.clientColumn}</th>
              <th className="px-3 py-2 font-normal">{t.form}</th>
              <th className="px-3 py-2 font-normal">{t.receiptNumber}</th>
              <th className="px-3 py-2 font-normal">{t.uscisStatus}</th>
              <th className="px-3 py-2 font-normal">{t.action}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-light">
            {forms?.map((f: any) => (
              <tr key={f.id} className="hover:bg-surface-secondary transition-colors">
                <td className="px-3 py-2">
                  <Link href={`/cases/${f.cases.id}`} className="font-medium text-primary hover:underline">
                    {(f.cases.primary_client as any)?.last_name}, {(f.cases.primary_client as any)?.first_name}
                  </Link>
                </td>
                <td className="px-3 py-2 font-mono">{f.form_type.toUpperCase()}</td>
                <td className="px-3 py-2">
                  <form action={async (formData) => {
                    'use server'
                    await setReceiptNumber(f.id, formData.get('receipt') as string)
                  }} className="flex max-w-[200px]">
                    <input name="receipt" defaultValue={f.receipt_number ?? ''} placeholder="IOE..."
                      className="h-7 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30 font-mono" />
                    <Button type="submit" variant="outline" size="sm" className="ml-1.5">{t.save}</Button>
                  </form>
                </td>
                <td className="px-3 py-2">
                  <p className="font-medium">{f.current_uscis_status ?? t.unknown}</p>
                  <p className="text-xs text-fg-tertiary">
                    {f.last_checked_at ? formatDate(toAppDate(f.last_checked_at), lang) : t.neverChecked}
                  </p>
                </td>
                <td className="px-3 py-2">
                  <form action={async () => {
                    'use server'
                    await checkCaseStatus(f.id)
                  }}>
                    <Button type="submit" size="sm" disabled={!f.receipt_number}>
                      {t.checkNow}
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
            {(!forms || forms.length === 0) && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-fg-tertiary">
                  {t.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
