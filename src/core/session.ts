import type { Agent } from './agent.js'
import type { AgentConfig, SessionOptions, Message } from './types.js'
import type { ToolRegistry } from '../tools/registry.js'
import type { MemoryManager } from '../memory/manager.js'
import type { MemoryItem } from '../memory/types.js'
import type { AgentEvent } from '../events/types.js'
import { HarnessEmitter } from '../events/emitter.js'
import { ToolExecutor } from '../tools/executor.js'
import { ContextAssembler } from '../context/assembler.js'
import { AgentLoop } from './agent-loop.js'
import { randomUUID } from 'crypto'

type EventType = AgentEvent['type']
type Listener = (event: AgentEvent) => void

interface SessionInternals {
  agent: Agent
  config: AgentConfig
  registry: ToolRegistry
  memoryManager: MemoryManager
  options: SessionOptions
}

export class Session {
  private agent: Agent
  private config: AgentConfig
  private registry: ToolRegistry
  private memoryManager: MemoryManager
  private scope: string
  private sessionId: string
  private persistentListeners: Array<{ type: EventType | '*'; listener: Listener }> = []

  constructor(internals: SessionInternals) {
    this.agent = internals.agent
    this.config = internals.config
    this.registry = internals.registry
    this.memoryManager = internals.memoryManager
    this.scope = internals.options.scope
    this.sessionId = internals.options.conversationId ?? randomUUID()
  }

  send(input: string, options?: { signal?: AbortSignal }): AsyncIterable<AgentEvent> {
    const emitter = new HarnessEmitter()

    // Register any persistent listeners on this new emitter
    for (const { type, listener } of this.persistentListeners) {
      emitter.on(type, listener)
    }

    const executor = new ToolExecutor(this.registry, emitter, this.sessionId, this.scope)
    const assembler = new ContextAssembler({
      systemPrompt: this.config.systemPrompt,
      contextProviders: this.config.contextProviders ?? [],
      countTokens: async (msgs) => this.config.provider.countTokens(msgs),
      budget: {
        totalTokens: 100000,
        reservedResponseTokens: 4096,
        contextProviderBudget: 2000,
        memoryBudget: this.config.memory?.tokenBudget ?? 1000,
      },
    })

    const loop = new AgentLoop({
      provider: this.config.provider,
      emitter,
      executor,
      memoryManager: this.memoryManager,
      assembler,
      sessionId: this.sessionId,
      scope: this.scope,
      maxSteps: this.agent.getMaxSteps(),
      signal: options?.signal,
    })

    // Start the loop in the background
    loop.run(input).catch((err) => {
      emitter.emit({
        type: 'agent.error',
        sessionId: this.sessionId,
        timestamp: Date.now(),
        error: err instanceof Error ? err : new Error(String(err)),
      })
      emitter.done()
    })

    return emitter
  }

  on(type: EventType | '*', listener: Listener): () => void {
    this.persistentListeners.push({ type, listener })
    return () => {
      this.persistentListeners = this.persistentListeners.filter(
        (l) => !(l.type === type && l.listener === listener)
      )
    }
  }

  getMessages(): Message[] {
    return this.memoryManager.getShortTerm(this.sessionId)
  }

  async searchMemory(query: string, topK: number = 5): Promise<MemoryItem[]> {
    return this.memoryManager.searchLongTerm(this.scope, query, topK)
  }

  async deleteMemory(id: string): Promise<void> {
    await this.memoryManager.deleteLongTerm(this.scope, id)
  }

  async storeMemory(item: MemoryItem): Promise<void> {
    await this.memoryManager.storeLongTerm(this.scope, item)
  }

  getSessionId(): string {
    return this.sessionId
  }

  getScope(): string {
    return this.scope
  }
}
