'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, errorMessage, type PersonDTO } from '@/lib/records/client'

// Who a record (ticket) is assigned to = its owner. Admin/operations can
// reassign; everyone else sees the name. The API re-checks the role.
export function AssigneeControl({ recordId, ownerId, people, canAssign }: { recordId: string; ownerId: string | null; people: PersonDTO[]; canAssign: boolean }) {
  const router = useRouter()
  const [value, setValue] = useState(ownerId)
  const [error, setError] = useState<string | null>(null)
  const name = people.find((p) => p.id === value)?.name ?? 'Unassigned'

  if (!canAssign) return <p className="text-sm">Assigned to <span className="font-medium">{name}</span></p>

  async function change(next: string) {
    const before = value
    setValue(next)
    setError(null)
    try {
      await api(`/api/records/${recordId}`, { method: 'PATCH', body: { ownerId: next } })
      router.refresh()
    } catch (e) {
      setValue(before)
      setError(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="assignee" className="text-muted-foreground">
        Assigned to
      </label>
      <Select value={value ?? undefined} onValueChange={change}>
        <SelectTrigger id="assignee" className="h-8 w-auto min-w-[10rem]">
          <SelectValue placeholder="Unassigned" />
        </SelectTrigger>
        <SelectContent>
          {people
            .filter((p) => p.isActive || p.id === value)
            .map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.isActive ? p.name : `${p.name} (inactive)`}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      {error && <span className="text-destructive" role="alert">{error}</span>}
    </div>
  )
}
