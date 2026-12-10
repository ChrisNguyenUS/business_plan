import { I18nProvider } from '@/i18n/client'
import { getLang } from '@/i18n/server'

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  return <I18nProvider lang={await getLang()}>{children}</I18nProvider>
}
