'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { sortTasks } from '@/lib/tasks/dates'
import type { TaskLink, TaskRow } from '@/lib/tasks/types'
import { AddTaskRow } from './AddTaskRow'
import { TaskItem, taskKey } from './TaskItem'

/** My tasks on one record (RLS returns only mine). Done ones stay folded. */
export function TasksPanel({ tasks, link, today }: { tasks: TaskRow[]; link: TaskLink; today: string }) {
  const [showDone, setShowDone] = useState(false)
  const sorted = sortTasks(tasks)
  const open = sorted.filter((task) => !task.done_at)
  const done = sorted.filter((task) => task.done_at)

  return (
    <section aria-label="Tasks" className="rounded-lg border border-line bg-background">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-medium text-fg">Tasks</h2>
      <div className="px-4 py-2">
        {open.length === 0 ? (
          <p className="py-2 text-sm text-fg-tertiary">No open tasks on this record.</p>
        ) : (
          <ul className="divide-y divide-line-light">
            {open.map((task) => (
              <TaskItem key={taskKey(task)} task={task} today={today} />
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <>
            <Button type="button" variant="ghost" size="xs" className="mt-1" onClick={() => setShowDone((v) => !v)}>
              {showDone ? 'Hide done' : `Show done (${done.length})`}
            </Button>
            {showDone && (
              <ul className="divide-y divide-line-light">
                {done.map((task) => (
                  <TaskItem key={taskKey(task)} task={task} today={today} />
                ))}
              </ul>
            )}
          </>
        )}
        <div className="mt-2 border-t border-line pt-2">
          <AddTaskRow link={link} />
        </div>
      </div>
    </section>
  )
}
