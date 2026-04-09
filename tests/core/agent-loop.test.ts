import { describe, it, expect } from 'vitest'
import { AgentLoop } from '../../src/core/agent-loop.js'
import { HarnessEmitter } from '../../src/events/emitter.js'
import { ToolRegistry } from '../../src/tools/registry.js'
import { ToolExecutor } from '../../src/tools/executor.js'
import { ContextAssembler } from '../../src/context/assembler.js'
import { MemoryManager } from '../../src/memory/manager.js'
import { defineTool } from '../../src/tools/define-tool.js'
import { z } from 'zod'
import type { LLMProvider, StreamChunk } from '../../src/providers/types.js'
import type { AgentEvent } from '../../src/events/types.js'

function mockProvider(response: string): LLMProvider {
  return {
    chat: async () => ({ role: 'assistant', content: response }),
    stream: async function* (): AsyncIterable<StreamChunk> {
      yield { type: 'text', text: response }
      yield { type: 'done', usage: { tokensIn: 10, tokensOut: 5 } }
    },
    countTokens: async () => 10,
  }
}

function mockToolProvider(): LLMProvider {
  let callCount = 0
  return {
    chat: async () => ({ role: 'assistant', content: 'done' }),
    stream: async function* (): AsyncIterable<StreamChunk> {
      callCount++
      if (callCount === 1) {
        yield { type: 'tool_call', id: 'tc-1', name: 'greet', args: { name: 'World' } }
        yield { type: 'done', usage: { tokensIn: 10, tokensOut: 5 } }
      } else {
        yield { type: 'text', text: 'Hello, World!' }
        yield { type: 'done', usage: { tokensIn: 15, tokensOut: 10 } }
      }
    },
    countTokens: async () => 10,
  }
}

const mockStorage = {
  store: async () => {},
  search: async () => [],
  delete: async () => {},
  clear: async () => {},
}
const mockEmbeddings = {
  embed: async () => [0.1],
  embedBatch: async (texts: string[]) => texts.map(() => [0.1]),
}

function createSetup(provider: LLMProvider, tools?: any[]) {
  const emitter = new HarnessEmitter()
  const events: AgentEvent[] = []
  emitter.on('*', (e) => events.push(e))

  const registry = new ToolRegistry()
  if (tools) {
    for (const t of tools) registry.register(t)
  }
  const executor = new ToolExecutor(registry, emitter, 'sess-1', 'scope-1')
  const memoryManager = new MemoryManager({ storage: mockStorage, embeddings: mockEmbeddings, shortTermWindowSize: 20 })
  const assembler = new ContextAssembler({
    systemPrompt: 'You are a bot.',
    contextProviders: [],
    countTokens: async () => 10,
    budget: { totalTokens: 10000, reservedResponseTokens: 100, contextProviderBudget: 2000, memoryBudget: 1000 },
  })

  return { emitter, events, registry, executor, memoryManager, assembler }
}

describe('AgentLoop', () => {
  it('runs a simple text response', async () => {
    const { emitter, events, executor, memoryManager, assembler } = createSetup(mockProvider('Hello!'))

    const loop = new AgentLoop({
      provider: mockProvider('Hello!'),
      emitter,
      executor,
      memoryManager,
      assembler,
      sessionId: 'sess-1',
      scope: 'scope-1',
      maxSteps: 10,
    })

    await loop.run('Hi there')

    expect(events.some((e) => e.type === 'agent.start')).toBe(true)
    expect(events.some((e) => e.type === 'text.done')).toBe(true)
    expect(events.some((e) => e.type === 'agent.end')).toBe(true)
  })

  it('retries LLM errors with exponential backoff then emits agent.error', async () => {
    let attempts = 0
    const failProvider: LLMProvider = {
      chat: async () => ({ role: 'assistant', content: 'ok' }),
      stream: async function* (): AsyncIterable<StreamChunk> {
        attempts++
        throw new Error('API unavailable')
      },
      countTokens: async () => 10,
    }

    const { emitter, events, executor, memoryManager, assembler } = createSetup(failProvider)

    const loop = new AgentLoop({
      provider: failProvider,
      emitter,
      executor,
      memoryManager,
      assembler,
      sessionId: 'sess-1',
      scope: 'scope-1',
      maxSteps: 10,
    })

    await loop.run('Hi')

    expect(attempts).toBe(4) // 1 initial + 3 retries
    expect(events.some((e) => e.type === 'agent.error')).toBe(true)
  }, 30000)

  it('executes tool calls and loops', async () => {
    const greetTool = defineTool({
      name: 'greet',
      description: 'Greets',
      schema: z.object({ name: z.string() }),
      handler: async (args) => `Hello, ${args.name}!`,
    })

    const provider = mockToolProvider()
    const { emitter, events, executor, memoryManager, assembler } = createSetup(provider, [greetTool])

    const loop = new AgentLoop({
      provider,
      emitter,
      executor,
      memoryManager,
      assembler,
      sessionId: 'sess-1',
      scope: 'scope-1',
      maxSteps: 10,
    })

    await loop.run('Greet the world')

    expect(events.some((e) => e.type === 'tool.call')).toBe(true)
    expect(events.some((e) => e.type === 'tool.result')).toBe(true)
    expect(events.some((e) => e.type === 'text.done')).toBe(true)
  })
})
