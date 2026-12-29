import { tappedHere } from '@/lib/push/tap'

const ask = (path: unknown) => ({ type: 'crm-open', path })

describe('tappedHere', () => {
  it('says yes only on the page that is on screen now', () => {
    expect(tappedHere(ask('/prospects/1'), '/prospects/1')).toEqual({ chat: false })
    expect(tappedHere(ask('/prospects/1'), '/prospects/2')).toBeNull()
    expect(tappedHere(ask('/prospects/1'), '/prospects/1/edit')).toBeNull()
  })
  it('knows when the tap was about a message', () => {
    expect(tappedHere(ask('/prospects/1?do=chat'), '/prospects/1')).toEqual({ chat: true })
  })
  it('ignores anything else sent to the page', () => {
    for (const data of [null, undefined, 'crm-refresh', {}, { type: 'other', path: '/today' }, ask(undefined), ask(7)]) {
      expect(tappedHere(data, '/today')).toBeNull()
    }
  })
})
