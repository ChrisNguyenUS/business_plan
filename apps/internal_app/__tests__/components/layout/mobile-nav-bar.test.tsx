import { render, screen } from '@testing-library/react'
import { SidebarProvider } from '@/components/ui/sidebar'
import { MobileNavBar } from '@/components/layout/MobileNavBar'

// On narrow screens the shadcn sidebar is a closed Sheet; this bar is the only way to open it.
beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  })
})

it('renders a menu button that opens the sidebar on small screens', () => {
  render(
    <SidebarProvider>
      <MobileNavBar />
    </SidebarProvider>
  )
  expect(screen.getByRole('button', { name: /toggle sidebar/i })).toBeInTheDocument()
})
