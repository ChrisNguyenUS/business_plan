import { en } from '@/i18n/en'
import { vi } from '@/i18n/vi'
import { dictionaries } from '@/i18n/dictionaries'

type Tree = { [k: string]: unknown }

function shape(node: unknown, path = ''): string[] {
  if (typeof node === 'string') return [`${path}:string`]
  if (typeof node === 'function') return [`${path}:function`]
  if (node && typeof node === 'object') {
    return Object.keys(node as Tree)
      .sort()
      .flatMap((k) => shape((node as Tree)[k], path ? `${path}.${k}` : k))
  }
  return [`${path}:${typeof node}`]
}

describe('dictionaries', () => {
  it('vi has exactly the keys of en (same kind of value everywhere)', () => {
    expect(shape(vi)).toEqual(shape(en))
  })
  it('no Vietnamese string is empty', () => {
    const empties = shape(vi).filter((s) => s.endsWith(':string'))
    expect(empties.length).toBeGreaterThan(0)
    const walk = (n: unknown, p: string): string[] =>
      typeof n === 'string' ? (n.trim() === '' ? [p] : []) : n && typeof n === 'object' ? Object.entries(n as Tree).flatMap(([k, v]) => walk(v, `${p}.${k}`)) : []
    expect(walk(vi, 'vi')).toEqual([])
  })
  it('is looked up by language', () => {
    expect(dictionaries.en).toBe(en)
    expect(dictionaries.vi).toBe(vi)
  })
})
