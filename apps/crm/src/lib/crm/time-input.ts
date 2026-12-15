/**
 * A datetime-local input reports value '' both when empty and when half-typed
 * (validity.badInput). Either way there is no usable time, so the form must not submit.
 */
export function isTimeMissing(input: { value: string; validity?: { badInput: boolean } } | null | undefined): boolean {
  if (!input) return false
  return input.value === '' || input.validity?.badInput === true
}
