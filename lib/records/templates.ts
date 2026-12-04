import type { FieldConfig, FieldType } from './fieldTypes'

// Ready-made record types an admin adds in one click. Each field's config goes
// through validateConfig like any other field (checked in templates.test.ts).
export interface Template {
  name: string
  restrictToOwner: boolean
  fields: { label: string; type: FieldType; config?: FieldConfig; required?: boolean }[]
}

export const TEMPLATES = {
  // Jira-style task board: the record owner is the assignee, and reps see only
  // tickets assigned to them (restrictToOwner).
  tasks: {
    name: 'Tasks',
    restrictToOwner: true,
    fields: [
      { label: 'Title', type: 'text', required: true },
      {
        label: 'Status',
        type: 'status',
        required: true,
        config: {
          options: [
            { key: 'todo', label: 'To do', color: '#94a3b8' },
            { key: 'in_progress', label: 'In progress', color: '#3b82f6' },
            { key: 'in_review', label: 'In review', color: '#a855f7' },
            { key: 'done', label: 'Done', color: '#22c55e', isWon: true },
          ],
        },
      },
      {
        label: 'Priority',
        type: 'select',
        config: {
          options: [
            { key: 'highest', label: 'Highest', color: '#dc2626' },
            { key: 'high', label: 'High', color: '#f97316' },
            { key: 'medium', label: 'Medium', color: '#eab308' },
            { key: 'low', label: 'Low', color: '#3b82f6' },
          ],
        },
      },
      { label: 'Due date', type: 'date' },
      { label: 'Lead', type: 'lead' },
      { label: 'Description', type: 'long_text' },
    ],
  },
} satisfies Record<string, Template>

export type TemplateId = keyof typeof TEMPLATES
export const isTemplateId = (t: unknown): t is TemplateId => typeof t === 'string' && Object.hasOwn(TEMPLATES, t)
