import { notFound } from 'next/navigation'
import { Tags } from 'lucide-react'
import { getDocumentCategories } from '@/actions/document-categories'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { DocumentCategoriesEditor } from '@/components/documents/DocumentCategoriesEditor'

export const dynamic = 'force-dynamic'

export default async function DocumentCategoriesPage() {
  if (!(await isCurrentUserAdmin())) notFound()
  const categories = await getDocumentCategories()
  return (
    <>
      <PageHeader icon={Tags} title="Document categories" />
      <p className="mb-4 text-sm text-fg-secondary">
        Clients see these names in the portal. Archived categories are hidden from new documents; existing documents keep theirs.
      </p>
      <DocumentCategoriesEditor categories={categories} />
    </>
  )
}
