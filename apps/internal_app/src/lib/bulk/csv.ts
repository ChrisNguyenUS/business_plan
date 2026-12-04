// CSV for Excel and Google Sheets: UTF-8 with a BOM (Excel then reads
// Vietnamese correctly), CRLF line ends, RFC 4180 quoting. A cell starting
// with = + - @ (or tab/CR) gets a leading ' so a spreadsheet shows it as text
// instead of running it as a formula (CSV injection).

const BOM = '﻿'

function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(columns: readonly string[], rows: readonly (readonly string[])[]): string {
  return BOM + [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** "cases-2026-12-04.csv", by the viewer's local date. */
export function csvFileName(page: string, today: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${page}-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}.csv`
}

/** The date part of a timestamp or date column; blank when missing. */
export function csvDate(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : ''
}
