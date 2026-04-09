import type { Agent } from '../core/agent.js'
import type { SubagentConfig } from './types.js'
import type { AgentEvent } from '../events/types.js'

interface SubagentManagerConfig {
  maxDepth: number
}

interface DelegateInput {
  task: string
  parentSessionId: string
  parentScope: string
  config?: SubagentConfig
  currentDepth?: number
}

export class SubagentManager {
  private agent: Agent
  private maxDepth: number

  constructor(agent: Agent, config: SubagentManagerConfig) {
    this.agent = agent
    this.maxDepth = config.maxDepth
  }

  async delegate(input: DelegateInput): Promise<unknown> {
    const depth = input.currentDepth ?? 0

    if (depth >= this.maxDepth) {
      return { error: `Subagent depth limit exceeded (max: ${this.maxDepth})` }
    }

    const scope = input.config?.isolateMemory
      ? `${input.parentScope}:subagent:${Date.now()}`
      : input.config?.scope ?? input.parentScope

    const session = this.agent.createSession({
      scope,
      conversationId: `subagent-${Date.now()}`,
    })

    let finalText = ''
    const events: AgentEvent[] = []

    for await (const event of session.send(input.task)) {
      events.push(event)
      if (event.type === 'text.done') {
        finalText = (event as any).fullText
      }
    }

    return finalText || { error: 'Subagent produced no text output' }
  }
}
