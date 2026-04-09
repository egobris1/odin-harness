import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { ToolRegistry } from '../../src/tools/registry.js'
import { defineTool } from '../../src/tools/define-tool.js'

describe('ToolRegistry', () => {
  const greetTool = defineTool({
    name: 'greet',
    description: 'Greets',
    schema: z.object({ name: z.string() }),
    handler: async (args) => `Hello, ${args.name}!`,
  })

  it('registers and retrieves tools', () => {
    const registry = new ToolRegistry()
    registry.register(greetTool)

    expect(registry.get('greet')).toBe(greetTool)
    expect(registry.get('unknown')).toBeUndefined()
  })

  it('lists all tool definitions (without handlers)', () => {
    const registry = new ToolRegistry()
    registry.register(greetTool)

    const defs = registry.getToolDefs()
    expect(defs).toHaveLength(1)
    expect(defs[0].name).toBe('greet')
    expect((defs[0] as any).handler).toBeUndefined()
  })

  it('rejects duplicate tool names', () => {
    const registry = new ToolRegistry()
    registry.register(greetTool)
    expect(() => registry.register(greetTool)).toThrow('already registered')
  })
})
