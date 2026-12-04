import { csvDate, csvFileName, toCsv } from '@/lib/bulk/csv'

it('starts with a BOM and ends every line with CRLF', () => {
  expect(toCsv(['Name', 'ID'], [['An', '1']])).toBe('﻿Name,ID\r\nAn,1\r\n')
})

it('quotes commas, quotes and line breaks', () => {
  expect(toCsv(['a'], [['Nguyen, An'], ['say "hi"'], ['two\nlines']])).toBe(
    '﻿a\r\n"Nguyen, An"\r\n"say ""hi"""\r\n"two\nlines"\r\n'
  )
})

it('keeps a spreadsheet from running a cell as a formula', () => {
  expect(toCsv(['a'], [['=SUM(A1)'], ['+1 555'], ['-2'], ['@x'], ['=1,2']])).toBe(
    "﻿a\r\n'=SUM(A1)\r\n'+1 555\r\n'-2\r\n'@x\r\n\"'=1,2\"\r\n"
  )
})

it('keeps Vietnamese text as it is', () => {
  expect(toCsv(['Tên'], [['Nguyễn Văn Ánh']])).toBe('﻿Tên\r\nNguyễn Văn Ánh\r\n')
})

it('names the file by page and local date', () => {
  expect(csvFileName('cases', new Date(2026, 11, 4, 23, 30))).toBe('cases-2026-12-04.csv')
})

it('turns a timestamp into a date, and nothing into blank', () => {
  expect(csvDate('2026-12-04T10:00:00Z')).toBe('2026-12-04')
  expect(csvDate(null)).toBe('')
  expect(csvDate(undefined)).toBe('')
})
