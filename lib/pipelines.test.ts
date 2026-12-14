import { describe, expect, it } from 'vitest'
import { defaultPipelineId, parsePipelineName, pipelineWhere } from './pipelines'

describe('pipelines', () => {
  it('the default pipeline also holds leads with no pipeline set', () => {
    expect(pipelineWhere('org-a', defaultPipelineId('org-a'))).toEqual({ OR: [{ pipelineId: null }, { pipelineId: 'pl_default_org-a' }] })
    expect(pipelineWhere('org-a', 'pl-2')).toEqual({ pipelineId: 'pl-2' })
  })

  it('names are trimmed and at most 60 characters', () => {
    expect(parsePipelineName('  Partners   ISOs ')).toBe('Partners ISOs')
    expect(parsePipelineName('')).toBeNull()
    expect(parsePipelineName('x'.repeat(61))).toBeNull()
    expect(parsePipelineName(5)).toBeNull()
  })
})
