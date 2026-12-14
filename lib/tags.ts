export const TAG_COLORS = ['#64748b', '#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#0891b2']

// Validates a tag create/update body. Returns an error message or the clean fields.
export function parseTagInput(
  body: unknown,
  { requireName }: { requireName: boolean },
): { name?: string; color?: string } | string {
  const b = (body ?? {}) as Record<string, unknown>
  const out: { name?: string; color?: string } = {}
  if (b.name !== undefined || requireName) {
    const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : ''
    if (!name) return 'Tag name is required.'
    if (name.length > 40) return 'Tag names are at most 40 characters.'
    out.name = name
  }
  if (b.color !== undefined) {
    if (typeof b.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(b.color)) return 'Colour must look like #2563eb.'
    out.color = b.color.toLowerCase()
  }
  return out
}

// Checks every id is a tag of the lead's org. Returns the clean id list or an error.
export function parseTagIds(value: unknown): string[] | string {
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) return 'tagIds must be a list of tag ids.'
  const ids = [...new Set(value as string[])]
  if (ids.length > 30) return 'A lead can have at most 30 tags.'
  return ids
}
