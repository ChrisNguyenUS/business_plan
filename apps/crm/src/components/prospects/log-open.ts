import { createContext } from 'react'

export type LogSheetHandle = { open: () => void }

/** ProspectHeader owns the "Ghi lần nói chuyện" form; call buttons on the page ask it to open. */
export const LogOpenContext = createContext<() => void>(() => {})
