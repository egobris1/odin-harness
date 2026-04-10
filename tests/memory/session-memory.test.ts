import { describe, it, expect, vi } from 'vitest'
import { Session } from '../../src/core/session.js'
import { MemoryManager } from '../../src/memory/manager.js'
import type { MemoryStorageProvider, EmbeddingProvider } from '../../src/memory/types.js'
import type { LLMProvider } from '../../src/providers/types.js'
import type { AgentConfig } from '../../src/core/types.js'

const mockEmbeddings: EmbeddingProvider = {
  embed: async () => [0.1, 0.2, 0.3],
  embedBatch: async (texts) => texts.map(() => [0.1, 0.2, 0.3]),
}

class MockStorage implements MemoryStorageProvider {
  items: Array<{ scope: string; item: any; vector: number[] }> = []

  async store(scope: string, item: any, vector: number[]) {
    this.items.push({ scope, item, vector })
  }

  async search(scope: string, vector: number[], topK: number) {
    return this.items
      .filter((i) => i.scope === scope)
      .slice(0, topK)
      .map((i) => i.item)
  }

  async delete(scope: string, id: string) {
    this.items = this.items.filter((i) => !(i.scope === scope && i.item.id === id))
  }

  async clear(scope: string) {
    this.items = this.items.filter((i) => i.scope !== scope)
  }
}

const mockProvider: LLMProvider = {
  chat: vi.fn().mockResolvedValue({ role: 'assistant', content: 'ok' }),
  stream: vi.fn().mockImplementation(async function* () {}),
  countTokens: vi.fn().mockResolvedValue(10),
}

const mockAgentConfig: AgentConfig = {
  provider: mockProvider,
  systemPrompt: 'You are Odin.',
}

// Minimal Agent stub so Session constructor is satisfied
const mockAgent = { getMaxSteps: () => 10 } as any

function makeSession(scope: string, storage: MockStorage) {
  const manager = new MemoryManager({
    storage,
    embeddings: mockEmbeddings,
    shortTermWindowSize: 10,
  })

  const session = new Session({
    agent: mockAgent,
    config: mockAgentConfig,
    registry: { tools: [], get: () => undefined, register: () => {} } as any,
    memoryManager: manager,
    options: { scope, conversationId: 'test-conv-id' },
  })

  return { session, manager }
}

describe('Session memory methods', () => {
  it('getMessages returns empty array when no messages sent', () => {
    const { session } = makeSession('guild-1', new MockStorage())
    const messages = session.getMessages()
    expect(messages).toEqual([])
  })

  it('getMessages returns messages after they are added to short-term via manager', () => {
    const storage = new MockStorage()
    const { session, manager } = makeSession('guild-5', storage)
    const sessionId = session.getSessionId()

    manager.addToShortTerm(sessionId, { role: 'user', content: 'hello' })
    manager.addToShortTerm(sessionId, { role: 'assistant', content: 'hi there' })

    const messages = session.getMessages()
    expect(messages).toHaveLength(2)
    expect(messages[0].content).toBe('hello')
    expect(messages[1].content).toBe('hi there')
  })

  it('searchMemory delegates to manager with session scope', async () => {
    const storage = new MockStorage()
    const { session, manager } = makeSession('guild-6', storage)

    await manager.storeLongTerm('guild-6', {
      id: 'mem1', scope: 'guild-6', content: 'user likes dark mode', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-6', {
      id: 'mem2', scope: 'guild-6', content: 'user timezone UTC', tier: 'long', timestamp: Date.now(),
    })

    const results = await session.searchMemory('theme', 10)
    expect(results).toHaveLength(2)
  })

  it('searchMemory respects topK', async () => {
    const storage = new MockStorage()
    const { session, manager } = makeSession('guild-7', storage)

    for (let i = 0; i < 5; i++) {
      await manager.storeLongTerm('guild-7', {
        id: `item-${i}`, scope: 'guild-7', content: `memory ${i}`, tier: 'long', timestamp: Date.now(),
      })
    }

    const results = await session.searchMemory('memory', 3)
    expect(results).toHaveLength(3)
  })

  it('searchMemory only returns items from session scope', async () => {
    const storage = new MockStorage()
    const { session, manager } = makeSession('guild-8', storage)

    await manager.storeLongTerm('guild-8', {
      id: 'g8-m1', scope: 'guild-8', content: 'in scope', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-999', {
      id: 'g9-m1', scope: 'guild-999', content: 'out of scope', tier: 'long', timestamp: Date.now(),
    })

    const results = await session.searchMemory('scope', 10)
    expect(results).toHaveLength(1)
    expect(results[0].id).toBe('g8-m1')
  })

  it('deleteMemory removes item from session scope', async () => {
    const storage = new MockStorage()
    const { session, manager } = makeSession('guild-9', storage)

    await manager.storeLongTerm('guild-9', {
      id: 'del-me', scope: 'guild-9', content: 'to be deleted', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-9', {
      id: 'keep-me', scope: 'guild-9', content: 'to keep', tier: 'long', timestamp: Date.now(),
    })

    await session.deleteMemory('del-me')

    const results = await session.searchMemory('any', 10)
    expect(results).toHaveLength(1)
    expect(results[0].id).toBe('keep-me')
  })
})
