'use client'

import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Circle, CircleCheck, CirclePlus, Download, Eye, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { toggleDocumentReceived } from '@/actions/cases'

interface DocItem {
  id: string
  label: string
  required: boolean
  received: boolean
  case_form_id: string | null
}

interface FormInfo {
  id: string
  form_type: string
}

export default function DocumentChecklist({
  documents,
  forms,
  caseId,
  totalDocs,
  receivedDocs: initialReceived,
}: {
  documents: DocItem[]
  forms: FormInfo[]
  caseId: string
  totalDocs: number
  receivedDocs: number
}) {
  const [docs, setDocs] = useState(documents)
  const [loading, setLoading] = useState<string | null>(null)
  const receivedDocs = docs.filter((d) => d.received).length
  const progressPercent = totalDocs > 0 ? Math.round((receivedDocs / totalDocs) * 100) : 0

  const formMap = new Map(forms.map((f) => [f.id, f.form_type]))

  const grouped = new Map<string, DocItem[]>()
  for (const doc of docs) {
    const key = doc.case_form_id ?? '__general__'
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(doc)
  }

  const groupOrder = forms
    .filter((f) => grouped.has(f.id))
    .map((f) => ({ key: f.id, label: `${f.form_type.toUpperCase()} Documents` }))
  if (grouped.has('__general__')) {
    groupOrder.push({ key: '__general__', label: 'General Documents' })
  }

  async function handleToggle(docId: string, newReceived: boolean) {
    setLoading(docId)
    setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, received: newReceived } : d)))
    try {
      await toggleDocumentReceived(docId, newReceived, caseId)
    } catch {
      setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, received: !newReceived } : d)))
    }
    setLoading(null)
  }

  return (
    <div className="space-y-6">
      {/* Progress Header */}
      <div className="bg-background border border-line p-5 rounded-lg flex flex-wrap md:flex-nowrap items-center justify-between gap-4">
        <div className="flex-grow md:mr-12 w-full">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-fg">Overall Completion</span>
            <span className="text-sm font-medium text-primary">{progressPercent}%</span>
          </div>
          <div className="w-full h-2 bg-surface-secondary rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <p className="text-xs text-fg-secondary mt-2">
            {receivedDocs} of {totalDocs} documents received and verified.
          </p>
        </div>
        {receivedDocs > 0 && (
          <Button size="sm" className="shrink-0 w-full md:w-auto">
            <Download aria-hidden />
            Download All as ZIP
          </Button>
        )}
      </div>

      {/* Document Groups */}
      {groupOrder.map(({ key, label }) => {
        const groupDocs = grouped.get(key) ?? []
        const groupReceived = groupDocs.filter((d) => d.received).length
        const groupMissing = groupDocs.filter((d) => !d.received && d.required).length

        return (
          <section key={key}>
            <div className="flex items-center justify-between mb-2 px-1">
              <h4 className="text-xs font-medium text-fg-tertiary">{label}</h4>
              {groupMissing > 0 ? (
                <span className="text-xs font-medium text-destructive">Missing {groupMissing} items</span>
              ) : (
                <span className="text-xs text-fg-secondary">{groupReceived} of {groupDocs.length} Completed</span>
              )}
            </div>
            <div className="bg-background rounded-lg overflow-hidden border border-line">
              {groupDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between group hover:bg-surface-secondary transition-colors border-b border-line last:border-0"
                >
                  <div className="flex items-center space-x-4">
                    <button
                      onClick={() => handleToggle(doc.id, !doc.received)}
                      disabled={loading === doc.id}
                      className="disabled:opacity-50"
                    >
                      {doc.received ? (
                        <CircleCheck className="size-4 text-primary" aria-hidden />
                      ) : (
                        <Circle className="size-4 text-fg-light cursor-pointer hover:text-primary transition-colors" aria-hidden />
                      )}
                    </button>
                    <span className={`text-sm ${doc.received ? 'text-fg' : 'text-fg-secondary'}`}>
                      {doc.label}
                    </span>
                  </div>
                  <div className="flex items-center space-x-4 mt-2 sm:mt-0 ml-10 sm:ml-0">
                    {doc.received ? (
                      <>
                        <span className="text-xs text-fg-secondary font-medium">Uploaded</span>
                        <Button variant="ghost" size="icon-sm" aria-label="View document">
                          <Eye aria-hidden />
                        </Button>
                      </>
                    ) : (
                      <>
                        {doc.required && (
                          <Chip tone="red">
                            <TriangleAlert className="size-3" aria-hidden />
                            Missing
                          </Chip>
                        )}
                        <Button variant="outline" size="xs">
                          Upload
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )
      })}

      {docs.length === 0 && (
        <div className="p-8 text-center text-sm text-fg-secondary bg-background rounded-lg border border-line">
          No checklist items yet.
        </div>
      )}

      <div className="flex justify-center pt-4">
        <Button variant="ghost" size="sm">
          <CirclePlus aria-hidden />
          Add Custom Item
        </Button>
      </div>
    </div>
  )
}
