/**
 * The eight chip colours (Twenty tag palette, teal instead of Twenty blue).
 * Status maps (cases, jobs, leads) point at these names, never at raw classes.
 */
export const CHIP_TONES = ['gray', 'teal', 'blue', 'sky', 'amber', 'red', 'green', 'purple'] as const

export type ChipTone = (typeof CHIP_TONES)[number]
