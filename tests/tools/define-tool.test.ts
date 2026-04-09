import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { defineTool } from '../../src/tools/define-tool.js'

describe('defineTool', () => {
  it('creates a ToolRegistration from name, description, schema, handler', () => {
    const tool = defineTool({
      name: 'greet',
      description: 'Greets a person',
      schema: z.object({ name: z.string() }),
      handler: async (args) => `Hello, ${args.name}!`,
    })

    expect(tool.name).toBe('greet')
    expect(tool.description).toBe('Greets a person')
    expect(tool.parameters).toHaveProperty('type', 'object')
    expect(tool.parameters).toHaveProperty('properties')
    expect((tool.parameters as any).properties).toHaveProperty('name')
    expect(tool.schema).toBeDefined()
    expect(tool.handler).toBeInstanceOf(Function)
  })
})
