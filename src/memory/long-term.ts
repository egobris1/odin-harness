import type { MemoryItem, MemoryStorageProvider, EmbeddingProvider } from './types.js'

export class LongTermMemory {
  constructor(
    private storage: MemoryStorageProvider,
    private embeddings: EmbeddingProvider,
  ) {}

  async store(scope: string, item: MemoryItem): Promise<void> {
    const vector = await this.embeddings.embed(item.content)
    await this.storage.store(scope, item, vector)
  }

  async search(scope: string, query: string, topK: number): Promise<MemoryItem[]> {
    const vector = await this.embeddings.embed(query)
    return this.storage.search(scope, vector, topK)
  }

  async delete(scope: string, id: string): Promise<void> {
    await this.storage.delete(scope, id)
  }

  async clear(scope: string): Promise<void> {
    await this.storage.clear(scope)
  }
}
