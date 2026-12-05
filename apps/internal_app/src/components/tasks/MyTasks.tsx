'use client'

import { groupTasks } from '@/lib/tasks/dates'
import type { TaskRow } from '@/lib/tasks/types'
import { AddTaskRow } from './AddTaskRow'
import { TaskItem, taskKey } from './TaskItem'

const LIMIT = 10
const GROUPS = [
  ['overdue', 'Overdue'],
  ['today', 'Today'],
  ['upcoming', 'Upcoming'],
  ['later', 'Later'],
  ['noDate', 'No date'],
] as const

/** Dashboard: every open task of mine, by when it is due. */
export function MyTasks({ tasks, today, focusAdd = false }: { tasks: TaskRow[]; today: string; focusAdd?: boolean }) {
  const groups = groupTasks(tasks, today)
  const empty = GROUPS.every(([key]) => groups[key].length === 0)

  return (
    <section aria-label="My tasks" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">My tasks</h2>
      <div className="space-y-3 px-4 py-3">
        {empty && <p className="text-sm text-fg-tertiary">No open tasks</p>}
        {GROUPS.map(([key, label]) => {
          const list = groups[key]
          if (list.length === 0) return null
          return (
            <div key={key} role="group" aria-label={label}>
              <h3 className="text-xs font-medium text-fg-secondary">
                {label} <span className="text-fg-tertiary">({list.length})</span>
              </h3>
              <ul className="divide-y divide-line-light">
                {list.slice(0, LIMIT).map((task) => (
                  <TaskItem key={taskKey(task)} task={task} today={today} showRecord />
                ))}
              </ul>
              {list.length > LIMIT && <p className="text-xs text-fg-tertiary">+{list.length - LIMIT} more</p>}
            </div>
          )
        })}
        <div className="border-t border-line pt-2">
          <AddTaskRow link={null} autoFocus={focusAdd} />
        </div>
      </div>
    </section>
  )
}
