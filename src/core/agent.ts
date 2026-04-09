import type { AgentConfig, SessionOptions } from './types.js'
import { Session } from './session.js'
import { ToolRegistry } from '../tools/registry.js'
import { MemoryManager } from '../memory/manager.js'
import { SQLiteMemoryStorage } from '../memory/sqlite-storage.js'

const DEFAULT_SHORT_TERM_WINDOW = 20
const DEFAULT_MAX_STEPS = 10

// Default no-op embedding provider (returns zero vectors)
const noopEmbeddings = {
  embed: async () => new Array(384).fill(0),
  embedBatch: async (texts: string[]) => texts.map(() => new Array(384).fill(0)),
}

export class Agent {
  private config: AgentConfig
  private registry: ToolRegistry
  private memoryManager: MemoryManager

  constructor(config: AgentConfig) {
    this.config = config

    // Set up tool registry
    this.registry = new ToolRegistry()
    if (config.tools) {
      for (const tool of config.tools) {
        this.registry.register(tool)
      }
    }

    // Set up memory manager with defaults
    const storage = config.memory?.storage ?? new SQLiteMemoryStorage()
    const embeddings = config.memory?.embeddings ?? noopEmbeddings
    const shortTermWindowSize = config.memory?.shortTermWindowSize ?? DEFAULT_SHORT_TERM_WINDOW

    this.memoryManager = new MemoryManager({
      storage,
      embeddings,
      shortTermWindowSize,
    })
  }

  createSession(options: SessionOptions): Session {
    return new Session({
      agent: this,
      config: this.config,
      registry: this.registry,
      memoryManager: this.memoryManager,
      options,
    })
  }

  getMaxSteps(): number {
    return this.config.maxSteps ?? DEFAULT_MAX_STEPS
  }
}
