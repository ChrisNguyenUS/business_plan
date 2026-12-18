// apps/crm/__tests__/lib/crm/edits.test.ts
import { editLines, editSection, formatDob } from '@/lib/crm/edits'
import type { ProspectEdit } from '@/lib/crm/types'

const edit = (changes: ProspectEdit['changes']): ProspectEdit => ({ id: 'x', prospect_id: 'p', changes, author_id: null, created_at: '2026-12-18T00:00:00Z' })

describe('edits', () => {
  it('reads each change with labels and readable values', () => {
    const e = edit([
      { field: 'phone', from: null, to: '0777' },
      { field: 'has_spouse', from: false, to: true },
    ])
    expect(editLines(e)).toEqual([
      { field: 'phone', label: 'Số điện thoại', from: '(trống)', to: '0777' },
      { field: 'has_spouse', label: 'Vợ/chồng đi kèm', from: 'Không', to: 'Có' },
    ])
  })
  it('lists children with their date of birth or age', () => {
    const [line] = editLines(edit([{ field: 'children', from: [], to: [{ name: 'An', dob: '2007-01-31', age: null }, { name: null, dob: null, age: 13 }] }]))
    expect(line.from).toBe('Không có con')
    expect(line.to).toBe('An (31/01/2007), Con 2 (13 tuổi)')
  })
  it('names the card the change came from', () => {
    expect(editSection(edit([{ field: 'source', from: null, to: 'tiktok' }, { field: 'source_detail', from: null, to: 'x' }]))).toBe('source')
    expect(editSection(edit([{ field: 'source', from: null, to: 'tiktok' }, { field: 'phone', from: null, to: '1' }]))).toBeNull()
    expect(formatDob('2013-01-01')).toBe('01/01/2013')
  })
})
