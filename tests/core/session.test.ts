import { describe, it, expect } from 'vitest'
import { Agent } from '../../src/core/agent.js'
import type { LLMProvider, StreamChunk } from '../../src/providers/types.js'
import type { AgentEvent } from '../../src/events/types.js'

const mockProvider: LLMProvider = {
  chat: async () => ({ role: 'assistant', content: 'Hello!' }),
  stream: async function* (): AsyncIterable<StreamChunk> {
    yield { type: 'text', text: 'Hello!' }
    yield { type: 'done', usage: { tokensIn: 5, tokensOut: 3 } }
  },
  countTokens: async () => 5,
}

describe('Session', () => {
  it('send() returns async iterable of events', async () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const session = agent.createSession({ scope: 'test' })

    const events: AgentEvent[] = []
    for await (const event of session.send('hi')) {
      events.push(event)
    }

    expect(events.some((e) => e.type === 'agent.start')).toBe(true)
    expect(events.some((e) => e.type === 'agent.end')).toBe(true)
  })

  it('supports event listeners', async () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const session = agent.createSession({ scope: 'test' })

    const textEvents: AgentEvent[] = []
    session.on('text.done', (e) => textEvents.push(e))

    for await (const _ of session.send('hi')) { /* drain */ }

    expect(textEvents).toHaveLength(1)
  })

  it('maintains conversation across sends', async () => {
    let secondCallMessages: any[] = []
    let callCount = 0
    const trackingProvider: LLMProvider = {
      chat: async () => ({ role: 'assistant', content: 'ok' }),
      stream: async function* (messages): AsyncIterable<StreamChunk> {
        callCount++
        if (callCount >= 2) secondCallMessages = [...messages]
        yield { type: 'text', text: 'ok' }
        yield { type: 'done', usage: { tokensIn: 5, tokensOut: 2 } }
      },
      countTokens: async () => 5,
    }

    const agent = new Agent({ provider: trackingProvider, systemPrompt: 'Bot.' })
    const session = agent.createSession({ scope: 'test' })

    for await (const _ of session.send('first')) { }
    for await (const _ of session.send('second')) { }

    expect(secondCallMessages.length).toBeGreaterThan(1)
    const userMessages = secondCallMessages.filter((m: any) => m.role === 'user')
    expect(userMessages.some((m: any) => String(m.content).includes('first'))).toBe(true)
  })

  it('storeMemory delegates to MemoryManager', async () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const session = agent.createSession({ scope: 'test' })

    await session.storeMemory({
      id: 'fact-1',
      scope: 'test',
      content: 'user prefers dark mode',
      tier: 'long',
      timestamp: Date.now(),
    })
  })

  it('supports cancellation via AbortSignal', async () => {
    const slowProvider: LLMProvider = {
      chat: async () => ({ role: 'assistant', content: 'done' }),
      stream: async function* (): AsyncIterable<StreamChunk> {
        yield { type: 'text', text: 'chunk1' }
        yield { type: 'text', text: 'chunk2' }
        yield { type: 'done', usage: { tokensIn: 5, tokensOut: 5 } }
      },
      countTokens: async () => 5,
    }

    const agent = new Agent({ provider: slowProvider, systemPrompt: 'Bot.' })
    const session = agent.createSession({ scope: 'test' })
    const controller = new AbortController()

    const events: AgentEvent[] = []
    for await (const event of session.send('hi', { signal: controller.signal })) {
      events.push(event)
      if (event.type === 'text.delta') controller.abort()
    }

    expect(events.some((e) => e.type === 'agent.end')).toBe(true)
  })
})
