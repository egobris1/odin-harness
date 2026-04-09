import { describe, it, expect } from 'vitest'
import { MemoryManager } from '../../src/memory/manager.js'
import type { MemoryStorageProvider, EmbeddingProvider } from '../../src/memory/types.js'

const mockEmbeddings: EmbeddingProvider = {
  embed: async () => [0.1, 0.2, 0.3],
  embedBatch: async (texts) => texts.map(() => [0.1, 0.2, 0.3]),
}

class MockStorage implements MemoryStorageProvider {
  items: Array<{ item: any; vector: number[] }> = []
  async store(scope: string, item: any, vector: number[]) { this.items.push({ item, vector }) }
  async search(scope: string, vector: number[], topK: number) {
    return this.items.filter((i) => i.item.scope === scope).slice(0, topK).map((i) => i.item)
  }
  async delete(scope: string, id: string) { this.items = this.items.filter((i) => !(i.item.scope === scope && i.item.id === id)) }
  async clear(scope: string) { this.items = this.items.filter((i) => i.item.scope !== scope) }
}

describe('MemoryManager', () => {
  it('retrieves from short-term and long-term', async () => {
    const storage = new MockStorage()
    const manager = new MemoryManager({
      storage,
      embeddings: mockEmbeddings,
      shortTermWindowSize: 10,
    })

    manager.addToShortTerm('sess-1', { role: 'user', content: 'hello' })

    await manager.storeLongTerm('guild-1', {
      id: 'm1', scope: 'guild-1', content: 'user likes dark mode', tier: 'long', timestamp: Date.now(),
    })

    const result = await manager.retrieve('sess-1', 'guild-1', 'preferences')
    expect(result.shortTerm).toHaveLength(1)
    expect(result.longTerm).toHaveLength(1)
  })
})
