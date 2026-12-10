// Finds UI text in .tsx files that is not coming from the dictionary.
//   node scripts/i18n-check.ts src/components/layout src/components/search ...
// (Node 24 runs TypeScript directly; `npx tsx` works too.) Scans JSX text nodes
// and the string props placeholder, title, aria-label, alt, label that contain
// ASCII letters, and prints file:line for each. A heuristic, not a parser: read
// the list, fix real strings, ignore noise. Exit code 1 when something is found.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Official names and product words that stay English in the Vietnamese UI.
const ALLOWED = [
  'N-400', 'I-485', 'I-140', 'I-130', 'I-589', 'DS-260', 'ETA-9089', 'PERM', 'EB-3', 'NVC', 'USCIS', 'RFE',
  'Priority date', 'Receipt #', 'A-Number', 'Green card', 'Visa Bulletin', 'SSN', 'AI', 'MOS', 'ZIP', 'PDF',
  'Manna One', 'MANNA', 'ONE SOLUTION', 'Houston, TX', 'mannaos.com', 'Email', 'Admin', 'M', 'Aa',
]
const PROPS = ['placeholder', 'title', 'aria-label', 'alt', 'label']

function files(path: string): string[] {
  if (statSync(path).isFile()) return path.endsWith('.tsx') ? [path] : []
  return readdirSync(path).flatMap((name) => (name === '__tests__' ? [] : files(join(path, name))))
}

function isAllowed(text: string): boolean {
  let rest = text
  for (const word of [...ALLOWED].sort((a, b) => b.length - a.length)) rest = rest.split(word).join(' ')
  return !/[A-Za-z]{2,}/.test(rest)
}

const lineOf = (source: string, index: number) => source.slice(0, index).split('\n').length

export function scan(source: string): { line: number; text: string }[] {
  const found: { line: number; text: string }[] = []
  const add = (index: number, raw: string) => {
    const text = raw.replace(/\s+/g, ' ').trim()
    if (text !== '' && /[A-Za-z]{2,}/.test(text) && !isAllowed(text)) found.push({ line: lineOf(source, index), text })
  }
  // JSX text: between a closing ">" and the next "<", no braces. Skips arrows (=>) and generics (>>).
  for (const m of source.matchAll(/(?<![=>-])>([^<>{}=;()]+)</g)) {
    const before = source.slice(Math.max(0, m.index - 80), m.index)
    if (/\b(?:Promise|Record|Array|Partial|Omit|Pick|Set|Map|useState|useRef|createContext)<[^>]*$/.test(before)) continue
    add(m.index, m[1])
  }
  for (const prop of PROPS) {
    for (const m of source.matchAll(new RegExp(`\\s${prop}=(?:"([^"]*)"|'([^']*)')`, 'g'))) add(m.index, m[1] ?? m[2] ?? '')
  }
  return found.sort((a, b) => a.line - b.line)
}

if (process.argv[1]?.endsWith('i18n-check.ts')) {
  const targets = process.argv.slice(2)
  if (targets.length === 0) {
    console.error('Usage: node scripts/i18n-check.ts <file-or-folder>...')
    process.exit(2)
  }
  let count = 0
  for (const file of targets.flatMap(files)) {
    for (const hit of scan(readFileSync(file, 'utf8'))) {
      console.log(`${file}:${hit.line}  ${hit.text}`)
      count++
    }
  }
  console.log(count === 0 ? 'No hard-coded UI text found.' : `${count} possible hard-coded string(s).`)
  process.exit(count === 0 ? 0 : 1)
}
