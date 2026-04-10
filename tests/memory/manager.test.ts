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

  it('searchLongTerm returns matching items', async () => {
    const storage = new MockStorage()
    const manager = new MemoryManager({
      storage,
      embeddings: mockEmbeddings,
      shortTermWindowSize: 10,
    })

    await manager.storeLongTerm('guild-2', {
      id: 'a1', scope: 'guild-2', content: 'user prefers light theme', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-2', {
      id: 'a2', scope: 'guild-2', content: 'user timezone is UTC', tier: 'long', timestamp: Date.now(),
    })

    const results = await manager.searchLongTerm('guild-2', 'theme preferences', 5)
    expect(results).toHaveLength(2)
  })

  it('searchLongTerm respects topK limit', async () => {
    const storage = new MockStorage()
    const manager = new MemoryManager({
      storage,
      embeddings: mockEmbeddings,
      shortTermWindowSize: 10,
    })

    await manager.storeLongTerm('guild-3', {
      id: 'b1', scope: 'guild-3', content: 'item one', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-3', {
      id: 'b2', scope: 'guild-3', content: 'item two', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-3', {
      id: 'b3', scope: 'guild-3', content: 'item three', tier: 'long', timestamp: Date.now(),
    })

    const results = await manager.searchLongTerm('guild-3', 'items', 2)
    expect(results).toHaveLength(2)
  })

  it('deleteLongTerm removes a specific item', async () => {
    const storage = new MockStorage()
    const manager = new MemoryManager({
      storage,
      embeddings: mockEmbeddings,
      shortTermWindowSize: 10,
    })

    await manager.storeLongTerm('guild-4', {
      id: 'c1', scope: 'guild-4', content: 'to be deleted', tier: 'long', timestamp: Date.now(),
    })
    await manager.storeLongTerm('guild-4', {
      id: 'c2', scope: 'guild-4', content: 'to keep', tier: 'long', timestamp: Date.now(),
    })

    await manager.deleteLongTerm('guild-4', 'c1')

    const results = await manager.searchLongTerm('guild-4', 'any', 10)
    expect(results).toHaveLength(1)
    expect(results[0].id).toBe('c2')
  })
})
