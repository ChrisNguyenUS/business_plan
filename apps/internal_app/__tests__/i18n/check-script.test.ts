import { scan } from '../../scripts/i18n-check'

describe('i18n-check scan', () => {
  it('flags JSX text and string props with English words', () => {
    const src = `<div>\n  <button aria-label="Close panel">x</button>\n  <p>Not available</p>\n</div>`
    expect(scan(src).map((h) => h.text)).toEqual(['Close panel', 'Not available'])
  })
  it('ignores dictionary calls, official names and generics', () => {
    const src = `const a = useState<Foo>(1)\n<p>{t.title}</p>\n<span>N-400</span>\n<b>USCIS Receipt #</b>`
    expect(scan(src)).toEqual([])
  })
})
