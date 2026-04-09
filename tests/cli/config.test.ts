import { describe, it, expect } from 'vitest'
import { loadConfig } from '../../src/cli/config.js'

describe('CLI config', () => {
  it('returns defaults when no config file exists', () => {
    const config = loadConfig('/nonexistent/path')
    expect(config.model).toBeDefined()
    expect(config.provider).toBe('gemini')
    expect(config.systemPrompt).toBeDefined()
  })
})
