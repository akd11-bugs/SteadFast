import { describe, expect, it } from 'vitest'
import { TEMPLATES, isTemplateId } from './templates'
import { isFieldType, validateConfig } from './fieldTypes'

describe('record templates', () => {
  it('every template field is a valid field with a valid config', () => {
    for (const t of Object.values(TEMPLATES)) {
      for (const f of t.fields) {
        expect(isFieldType(f.type)).toBe(true)
        const checked = validateConfig(f.type, 'config' in f ? f.config : undefined)
        expect(checked, `${t.name}.${f.label}`).not.toHaveProperty('error')
      }
    }
  })

  it('only knows its own ids', () => {
    expect(isTemplateId('tasks')).toBe(true)
    expect(isTemplateId('__proto__')).toBe(false)
    expect(isTemplateId('toString')).toBe(false)
  })
})
