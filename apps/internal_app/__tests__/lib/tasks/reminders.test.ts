import type { SupabaseClient } from '@supabase/supabase-js'
import { runDueReminders } from '@/lib/tasks/reminders'

const db = (rpc: jest.Mock) => ({ rpc }) as unknown as Pick<SupabaseClient, 'rpc'>

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => jest.restoreAllMocks())

it('returns how many reminders were created', async () => {
  const rpc = jest.fn(async () => ({ data: 2, error: null }))
  expect(await runDueReminders(db(rpc))).toBe(2)
  expect(rpc).toHaveBeenCalledWith('notify_due_tasks')
})

it('never throws: a failure logs and returns 0', async () => {
  expect(await runDueReminders(db(jest.fn(async () => ({ data: null, error: { message: 'no' } }))))).toBe(0)
  expect(await runDueReminders(db(jest.fn(async () => Promise.reject(new Error('down')))))).toBe(0)
  expect(console.error).toHaveBeenCalledTimes(2)
})
