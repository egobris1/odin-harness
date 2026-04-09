import { describe, it, expect } from 'vitest'
import { createCliTools } from '../../src/cli/tools.js'

describe('CLI tools', () => {
  it('creates filesystem tools (read, write, glob, grep, bash)', () => {
    const tools = createCliTools()
    const names = tools.map((t) => t.name)
    expect(names).toContain('read_file')
    expect(names).toContain('write_file')
    expect(names).toContain('glob')
    expect(names).toContain('grep')
    expect(names).toContain('bash')
  })

  it('tools have handlers that are functions', () => {
    const tools = createCliTools()
    for (const tool of tools) {
      expect(typeof tool.handler).toBe('function')
    }
  })
})
