import { notificationHref } from '@/lib/tasks/notification-href'

const T = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

it('opens the record of a due task, or the Dashboard', () => {
  const links = new Map([[T, { kind: 'client' as const, id: C }]])
  expect(notificationHref({ type: 'task_due', entity_id: T }, links)).toBe(`/clients/${C}`)
  expect(notificationHref({ type: 'task_due', entity_id: C }, links)).toBe('/dashboard')
  expect(notificationHref({ type: 'task_due', entity_id: null }, links)).toBe('/dashboard')
  expect(notificationHref({ type: 'other', entity_id: T }, links)).toBeNull()
})
