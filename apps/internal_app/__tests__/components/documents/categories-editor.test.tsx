import { act, fireEvent, render, screen } from '@testing-library/react'
import { DocumentCategoriesEditor } from '@/components/documents/DocumentCategoriesEditor'
import { archiveDocumentCategory, saveDocumentCategory } from '@/actions/document-categories'
import type { DocumentCategory } from '@/lib/eb3/documents'

jest.mock('@/actions/document-categories', () => ({ saveDocumentCategory: jest.fn(), archiveDocumentCategory: jest.fn() }))

const categories: DocumentCategory[] = [
  { id: 'a', system_key: 'personal_identity', name_en: 'Personal Identity', name_vi: 'Nhân thân', position: 10, archived: false },
  { id: 'b', system_key: null, name_en: 'Immigration', name_vi: 'Di trú', position: 20, archived: false },
  { id: 'c', system_key: null, name_en: 'Old', name_vi: 'Cũ', position: 90, archived: true },
]

beforeEach(() => jest.clearAllMocks())

it('lists categories with both names, marks archived ones and protects system ones', () => {
  render(<DocumentCategoriesEditor categories={categories} />)
  expect(screen.getByText('Personal Identity')).toBeTruthy()
  expect(screen.getByText('Di trú')).toBeTruthy()
  expect(screen.getByText('Old').closest('li')!.textContent).toContain('Archived')
  expect(screen.queryByRole('button', { name: 'Archive Personal Identity' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Archive Immigration' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Restore Old' })).toBeTruthy()
})

it('adds a category', async () => {
  ;(saveDocumentCategory as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<DocumentCategoriesEditor categories={categories} />)
  fireEvent.change(screen.getByLabelText('English name'), { target: { value: 'Tax' } })
  fireEvent.change(screen.getByLabelText('Vietnamese name'), { target: { value: 'Thuế' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add category' })))
  expect(saveDocumentCategory).toHaveBeenCalledWith(null, expect.any(FormData))
})

it('archives and shows a refusal', async () => {
  ;(archiveDocumentCategory as jest.Mock).mockResolvedValue({ ok: false, error: 'Only an admin can change categories.' })
  render(<DocumentCategoriesEditor categories={categories} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Archive Immigration' })))
  expect(archiveDocumentCategory).toHaveBeenCalledWith('b', true)
  expect((await screen.findByRole('alert')).textContent).toBe('Only an admin can change categories.')
})
