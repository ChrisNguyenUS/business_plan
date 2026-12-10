import { notFound } from 'next/navigation'
import { Tags } from 'lucide-react'
import { getDocumentCategories } from '@/actions/document-categories'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { getT } from '@/i18n/server'
import { DocumentCategoriesEditor } from '@/components/documents/DocumentCategoriesEditor'

export const dynamic = 'force-dynamic'

export default async function DocumentCategoriesPage() {
  if (!(await isCurrentUserAdmin())) notFound()
  const [categories, t] = await Promise.all([getDocumentCategories(), getT()])
  return (
    <>
      <PageHeader icon={Tags} title={t.nav.documentCategories} navLabel={t.shell.breadcrumb} />
      <p className="mb-4 text-sm text-fg-secondary">
        {t.documents.categories.hint}
      </p>
      <DocumentCategoriesEditor categories={categories} />
    </>
  )
}
