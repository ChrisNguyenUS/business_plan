import { JetBrains_Mono } from 'next/font/google';

// Mono face for numbers and dates; loaded only on the Visa Bulletin and DOL times pages.
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-jetbrains', display: 'swap' });

export default function DolTimesLayout({ children }: { children: React.ReactNode }) {
  return <div className={mono.variable}>{children}</div>;
}
