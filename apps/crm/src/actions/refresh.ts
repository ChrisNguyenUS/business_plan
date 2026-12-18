import { revalidatePath } from 'next/cache'

// Not a server action (no 'use server'): the one place the actions say which
// screens show a prospect, so a saved change appears everywhere.
export function refreshProspect(id?: string) {
  revalidatePath('/today')
  revalidatePath('/prospects')
  if (id) revalidatePath(`/prospects/${id}`)
}
