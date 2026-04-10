import type { Message } from '../core/types.js'
import type { MemoryItem, MemoryStorageProvider, EmbeddingProvider } from './types.js'
import { ShortTermMemory } from './short-term.js'
import { LongTermMemory } from './long-term.js'

interface MemoryManagerConfig {
  storage: MemoryStorageProvider
  embeddings: EmbeddingProvider
  shortTermWindowSize: number
}

export interface RetrievalResult {
  shortTerm: Message[]
  longTerm: MemoryItem[]
}

export class MemoryManager {
  private shortTermBySession = new Map<string, ShortTermMemory>()
  private longTermMemory: LongTermMemory

  constructor(private config: MemoryManagerConfig) {
    this.longTermMemory = new LongTermMemory(config.storage, config.embeddings)
  }

  addToShortTerm(sessionId: string, message: Message): void {
    if (!this.shortTermBySession.has(sessionId)) {
      this.shortTermBySession.set(
        sessionId,
        new ShortTermMemory({ windowSize: this.config.shortTermWindowSize }),
      )
    }
    this.shortTermBySession.get(sessionId)!.add(message)
  }

  getShortTerm(sessionId: string): Message[] {
    return this.shortTermBySession.get(sessionId)?.getMessages() ?? []
  }

  async storeLongTerm(scope: string, item: MemoryItem): Promise<void> {
    await this.longTermMemory.store(scope, item)
  }

  async retrieve(sessionId: string, scope: string, query: string, topK = 5): Promise<RetrievalResult> {
    const shortTerm = this.getShortTerm(sessionId)
    const longTerm = await this.longTermMemory.search(scope, query, topK)
    return { shortTerm, longTerm }
  }

  async searchLongTerm(scope: string, query: string, topK: number = 5): Promise<MemoryItem[]> {
    return this.longTermMemory.search(scope, query, topK)
  }

  async deleteLongTerm(scope: string, id: string): Promise<void> {
    await this.longTermMemory.delete(scope, id)
  }

  async clearScope(scope: string): Promise<void> {
    await this.longTermMemory.clear(scope)
  }
}
