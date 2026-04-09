import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { ToolExecutor } from '../../src/tools/executor.js'
import { ToolRegistry } from '../../src/tools/registry.js'
import { HarnessEmitter } from '../../src/events/emitter.js'
import { defineTool } from '../../src/tools/define-tool.js'
import type { AgentEvent } from '../../src/events/types.js'

describe('ToolExecutor', () => {
  const greetTool = defineTool({
    name: 'greet',
    description: 'Greets',
    schema: z.object({ name: z.string() }),
    handler: async (args) => `Hello, ${args.name}!`,
  })

  function setup() {
    const registry = new ToolRegistry()
    registry.register(greetTool)
    const emitter = new HarnessEmitter()
    const events: AgentEvent[] = []
    emitter.on('*', (e) => events.push(e))
    const executor = new ToolExecutor(registry, emitter, 'sess-1', 'scope-1')
    return { executor, events }
  }

  it('executes a tool and returns the result', async () => {
    const { executor } = setup()
    const result = await executor.execute('greet', { name: 'World' })
    expect(result).toBe('Hello, World!')
  })

  it('emits tool.call and tool.result events', async () => {
    const { executor, events } = setup()
    await executor.execute('greet', { name: 'World' })

    const callEvent = events.find((e) => e.type === 'tool.call')
    const resultEvent = events.find((e) => e.type === 'tool.result')
    expect(callEvent).toBeDefined()
    expect(resultEvent).toBeDefined()
  })

  it('returns error object and emits tool.error when handler throws', async () => {
    const failTool = defineTool({
      name: 'fail',
      description: 'Fails',
      schema: z.object({}),
      handler: async () => { throw new Error('boom') },
    })
    const registry = new ToolRegistry()
    registry.register(failTool)
    const emitter = new HarnessEmitter()
    const events: AgentEvent[] = []
    emitter.on('*', (e) => events.push(e))
    const executor = new ToolExecutor(registry, emitter, 'sess-1', 'scope-1')

    const result = await executor.execute('fail', {})
    expect(result).toEqual({ error: 'boom' })
    expect(events.some((e) => e.type === 'tool.error')).toBe(true)
  })

  it('returns error for unknown tool', async () => {
    const { executor } = setup()
    const result = await executor.execute('unknown', {})
    expect(result).toEqual({ error: 'Tool "unknown" not found' })
  })

  it('validates args against schema', async () => {
    const { executor } = setup()
    const result = await executor.execute('greet', { name: 123 })
    expect(result).toHaveProperty('error')
  })
})
