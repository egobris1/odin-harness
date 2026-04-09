import { describe, it, expect } from 'vitest'
import { LongTermMemory } from '../../src/memory/long-term.js'
import type { MemoryStorageProvider, EmbeddingProvider, MemoryItem } from '../../src/memory/types.js'

const mockEmbeddings: EmbeddingProvider = {
  embed: async (text) => Array.from({ length: 4 }, (_, i) => text.charCodeAt(i % text.length) / 255),
  embedBatch: async (texts) => Promise.all(texts.map((t) => mockEmbeddings.embed(t))),
}

class MockStorage implements MemoryStorageProvider {
  items: Array<{ item: MemoryItem; vector: number[] }> = []
  async store(scope: string, item: MemoryItem, vector: number[]) { this.items.push({ item, vector }) }
  async search(scope: string, vector: number[], topK: number) {
    return this.items.filter((i) => i.item.scope === scope).slice(0, topK).map((i) => i.item)
  }
  async delete(scope: string, id: string) { this.items = this.items.filter((i) => !(i.item.scope === scope && i.item.id === id)) }
  async clear(scope: string) { this.items = this.items.filter((i) => i.item.scope !== scope) }
}

describe('LongTermMemory', () => {
  it('stores and searches with embeddings', async () => {
    const storage = new MockStorage()
    const ltm = new LongTermMemory(storage, mockEmbeddings)

    await ltm.store('guild-1', { id: 'm1', scope: 'guild-1', content: 'dark mode', tier: 'long', timestamp: Date.now() })
    const results = await ltm.search('guild-1', 'dark mode', 5)
    expect(results).toHaveLength(1)
    expect(results[0].content).toBe('dark mode')
  })
})
