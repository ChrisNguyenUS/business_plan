import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import { AddTaskRow } from '@/components/tasks/AddTaskRow'
import { addTask } from '@/actions/tasks'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn() }))

const show = (lang: 'en' | 'vi') =>
  render(
    <I18nProvider lang={lang}>
      <AddTaskRow link={null} />
    </I18nProvider>
  )

describe('messages from parsers and actions follow the language', () => {
  it('shows a parser message in Vietnamese', () => {
    show('vi')
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Cần nhập tiêu đề.')
  })

  it('shows the same parser message in English for English staff', () => {
    show('en')
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required.')
  })

  it('shows a server action message in Vietnamese', async () => {
    ;(addTask as jest.Mock).mockResolvedValue({ ok: false, error: 'Unknown record.' })
    show('vi')
    fireEvent.change(screen.getByPlaceholderText(/.+/), { target: { value: 'Gọi khách' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Không tìm thấy mục này.'))
  })
})
