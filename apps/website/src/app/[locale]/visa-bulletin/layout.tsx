import { JetBrains_Mono } from 'next/font/google';

// Mono face for cut-off dates and codes; loaded only on the Visa Bulletin pages.
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-jetbrains', display: 'swap' });

export default function VisaBulletinLayout({ children }: { children: React.ReactNode }) {
  return <div className={mono.variable}>{children}</div>;
}
