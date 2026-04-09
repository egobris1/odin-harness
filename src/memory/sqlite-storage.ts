import Database from 'better-sqlite3'
import type { MemoryItem, MemoryStorageProvider } from './types.js'

export class SQLiteMemoryStorage implements MemoryStorageProvider {
  private db: Database.Database

  constructor(dbPath: string = ':memory:') {
    this.db = new Database(dbPath)
    this.db.pragma('journal_mode = WAL')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT NOT NULL,
        scope TEXT NOT NULL,
        content TEXT NOT NULL,
        tier TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        metadata TEXT,
        vector TEXT NOT NULL,
        PRIMARY KEY (scope, id)
      )
    `)
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_memories_scope ON memories (scope)`)
  }

  async store(scope: string, item: MemoryItem, vector: number[]): Promise<void> {
    this.db.prepare(`
      INSERT OR REPLACE INTO memories (id, scope, content, tier, timestamp, metadata, vector)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      item.id,
      scope,
      item.content,
      item.tier,
      item.timestamp,
      item.metadata ? JSON.stringify(item.metadata) : null,
      JSON.stringify(vector),
    )
  }

  async search(scope: string, queryVector: number[], topK: number): Promise<MemoryItem[]> {
    const rows = this.db.prepare(
      `SELECT id, scope, content, tier, timestamp, metadata, vector FROM memories WHERE scope = ?`
    ).all(scope) as Array<{
      id: string; scope: string; content: string; tier: string;
      timestamp: number; metadata: string | null; vector: string
    }>

    const scored = rows.map((row) => {
      const storedVector = JSON.parse(row.vector) as number[]
      const similarity = cosineSimilarity(queryVector, storedVector)
      return { row, similarity }
    })

    scored.sort((a, b) => b.similarity - a.similarity)

    return scored.slice(0, topK).map(({ row }) => ({
      id: row.id,
      scope: row.scope,
      content: row.content,
      tier: row.tier as 'long' | 'summary',
      timestamp: row.timestamp,
      ...(row.metadata ? { metadata: JSON.parse(row.metadata) } : {}),
    }))
  }

  async delete(scope: string, id: string): Promise<void> {
    this.db.prepare(`DELETE FROM memories WHERE scope = ? AND id = ?`).run(scope, id)
  }

  async clear(scope: string): Promise<void> {
    this.db.prepare(`DELETE FROM memories WHERE scope = ?`).run(scope)
  }

  close(): void {
    this.db.close()
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let magA = 0
  let magB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    magA += a[i] * a[i]
    magB += b[i] * b[i]
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB)
  return denom === 0 ? 0 : dot / denom
}
