'use client'

import { Check, CircleCheck, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { useT } from '@/i18n/client'
import type { FormDefinition } from '@/lib/forms/types'

interface Props {
  formDef: FormDefinition
  client: Record<string, any>
  caseId: string
}

// caseId stays in Props for the page's call; the back link now lives in the page header.
export function CopyPasteScreen({ formDef, client }: Props) {
  const t = useT().cases.filing
  const [activeSection, setActiveSection] = useState(formDef.sections[0]?.id)
  const [copiedFields, setCopiedFields] = useState<Set<string>>(new Set())

  const totalFields = formDef.sections.reduce((acc, s) => acc + s.fields.length, 0)
  const copiedCount = copiedFields.size
  const progress = totalFields > 0 ? Math.round((copiedCount / totalFields) * 100) : 0

  async function copyToClipboard(id: string, value: string) {
    if (!value) return
    await navigator.clipboard.writeText(value)
    setCopiedFields(prev => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }

  function markAllCopied(sectionId: string) {
    const section = formDef.sections.find(s => s.id === sectionId)
    if (!section) return
    
    setCopiedFields(prev => {
      const next = new Set(prev)
      section.fields.forEach(f => {
        const val = f.getValue(client)
        if (val) next.add(`${section.id}-${f.id}`)
      })
      return next
    })
  }

  function resetSection(sectionId: string) {
    const section = formDef.sections.find(s => s.id === sectionId)
    if (!section) return
    
    setCopiedFields(prev => {
      const next = new Set(prev)
      section.fields.forEach(f => {
        next.delete(`${section.id}-${f.id}`)
      })
      return next
    })
  }

  const currentSection = formDef.sections.find(s => s.id === activeSection)

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-6 pb-4 shrink-0">
        <h2 className="text-sm font-medium text-fg">{t.assistant}</h2>
        <div className="flex flex-col items-end w-64">
          <div className="flex justify-between w-full mb-1">
            <span className="text-xs text-fg-tertiary">{t.overall}</span>
            <span className="text-xs font-medium text-fg">{t.copiedOf(copiedCount, totalFields, progress)}</span>
          </div>
          <div className="w-full h-1.5 bg-surface-secondary rounded-full overflow-hidden">
            <div className="h-full bg-brand" style={{ width: `${progress}%` }}></div>
          </div>
        </div>
      </header>

      {/* Section Tabs */}
      <nav className="bg-background border-b border-line shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex gap-6 h-10 items-center min-w-max">
          {formDef.sections.map((section, idx) => {
            const isActive = activeSection === section.id
            const sectionCopied = section.fields.filter(f => copiedFields.has(`${section.id}-${f.id}`)).length
            const isFullyCopied = section.fields.length > 0 && sectionCopied === section.fields.length

            return (
              <button
                key={section.id}
                onClick={() => setActiveSection(section.id)}
                className={`relative h-full flex items-center gap-2 text-sm whitespace-nowrap transition-colors ${
                  isActive 
                    ? 'font-medium border-b-2 text-fg border-brand'
                    : 'text-fg-secondary hover:text-fg'
                }`}
              >
                {isFullyCopied && (
                  <CircleCheck className="size-3.5 text-green-600" aria-hidden />
                )}
                {t.part(idx + 1, section.label)}
              </button>
            )
          })}
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="flex-1 py-6 pb-28">
        <div className="max-w-4xl mx-auto space-y-3">
          {currentSection?.fields.map((field, itemIdx) => {
            const fieldId = `${currentSection.id}-${field.id}`
            const value = field.getValue(client)
            const isCopied = copiedFields.has(fieldId)
            const isMissing = !value

            return (
              <div key={fieldId} className={`group flex items-center gap-4 p-3 rounded-lg border transition-all hover:shadow-sm ${
                isCopied ? 'bg-green-50 border-green-100' :
                isMissing ? 'bg-amber-50 border-amber-200' :
                'bg-background border-line hover:border-line'
              }`}>
                <div className="flex-1 grid grid-cols-[140px_1fr_2fr] items-center gap-4">
                  <div className="flex flex-col">
                    <span className="text-xs text-fg-tertiary">
                      {t.item(itemIdx + 1)}
                    </span>
                    <span className="text-sm font-medium text-fg truncate pr-2" title={field.label}>
                      {field.label}
                    </span>
                  </div>
                  
                  {isCopied ? (
                    <div className="bg-background border border-green-200 px-4 py-2 rounded-md text-sm text-fg font-medium truncate">
                      {value}
                    </div>
                  ) : isMissing ? (
                    <div className="bg-background/50 italic border border-amber-200 px-4 py-2 rounded-md text-sm text-amber-800 font-medium truncate">
                      {t.missingFix}
                    </div>
                  ) : (
                    <div className="bg-surface-secondary border border-line px-4 py-2 rounded-md text-sm text-fg font-medium truncate font-mono">
                      {value}
                    </div>
                  )}

                  <div className="flex justify-end">
                    {isCopied ? (
                      <Chip tone="green" solid>
                        <Check className="size-3" aria-hidden />
                        {t.copied}
                      </Chip>
                    ) : isMissing ? (
                      <a href={`/clients/${client.id}`} target="_blank" className="text-amber-700 text-xs font-medium flex items-center gap-1 hover:underline">
                        <Pencil className="size-3.5" aria-hidden />
                        {t.fixProfile}
                      </a>
                    ) : (
                      <Button size="sm" onClick={() => copyToClipboard(fieldId, value)}>
                        {t.copy}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Sticky Bottom Action Bar */}
      {currentSection && (
        <footer className="-mx-6 -mb-6 h-14 bg-background border-t border-line px-6 flex items-center justify-between sticky bottom-0 z-30">
          <Button variant="outline" size="sm" onClick={() => resetSection(currentSection.id)}>
            {t.resetSection}
          </Button>
          <div className="flex flex-col items-center">
            <span className="text-xs text-fg-tertiary">{t.sectionProgress}</span>
            <span className="text-sm font-medium text-primary">
              {t.sectionCopied(currentSection.fields.filter(f => copiedFields.has(`${currentSection.id}-${f.id}`)).length, currentSection.fields.length)}
            </span>
          </div>
          <Button size="sm" onClick={() => markAllCopied(currentSection.id)}>
            {t.markSection}
          </Button>
        </footer>
      )}
    </div>
  )
}
