import { describe, it, expect, beforeEach } from 'vitest'
import { SQLiteMemoryStorage } from '../../src/memory/sqlite-storage.js'
import type { MemoryItem } from '../../src/memory/types.js'

describe('SQLiteMemoryStorage', () => {
  let storage: SQLiteMemoryStorage

  beforeEach(() => {
    storage = new SQLiteMemoryStorage(':memory:')
  })

  const item: MemoryItem = {
    id: 'mem-1',
    scope: 'guild-1',
    content: 'User prefers dark mode',
    tier: 'long',
    timestamp: Date.now(),
  }

  const vector = [0.1, 0.2, 0.3, 0.4]

  it('stores and retrieves by vector similarity', async () => {
    await storage.store('guild-1', item, vector)
    const results = await storage.search('guild-1', vector, 5)
    expect(results).toHaveLength(1)
    expect(results[0].content).toBe('User prefers dark mode')
  })

  it('scopes results — different scope returns nothing', async () => {
    await storage.store('guild-1', item, vector)
    const results = await storage.search('guild-2', vector, 5)
    expect(results).toHaveLength(0)
  })

  it('deletes by id', async () => {
    await storage.store('guild-1', item, vector)
    await storage.delete('guild-1', 'mem-1')
    const results = await storage.search('guild-1', vector, 5)
    expect(results).toHaveLength(0)
  })

  it('clears all items in a scope', async () => {
    await storage.store('guild-1', item, vector)
    await storage.store('guild-1', { ...item, id: 'mem-2' }, vector)
    await storage.clear('guild-1')
    const results = await storage.search('guild-1', vector, 5)
    expect(results).toHaveLength(0)
  })

  it('respects topK limit', async () => {
    for (let i = 0; i < 10; i++) {
      await storage.store('guild-1', { ...item, id: `mem-${i}` }, vector)
    }
    const results = await storage.search('guild-1', vector, 3)
    expect(results).toHaveLength(3)
  })
})
