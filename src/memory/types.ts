export interface MemoryItem {
  id: string
  scope: string
  content: string
  tier: 'long' | 'summary'
  timestamp: number
  metadata?: Record<string, unknown>
}

export interface MemoryStorageProvider {
  store(scope: string, item: MemoryItem, vector: number[]): Promise<void>
  search(scope: string, vector: number[], topK: number): Promise<MemoryItem[]>
  delete(scope: string, id: string): Promise<void>
  clear(scope: string): Promise<void>
}

export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>
  embedBatch(texts: string[]): Promise<number[][]>
}

export interface MemoryConfig {
  storage?: MemoryStorageProvider
  embeddings?: EmbeddingProvider
  shortTermWindowSize?: number
  summarizationIdleTimeout?: number
  tokenBudget?: number
}
