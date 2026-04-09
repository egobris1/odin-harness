import { describe, it, expect } from 'vitest'
import { SubagentManager } from '../../src/subagents/manager.js'
import { Agent } from '../../src/core/agent.js'
import type { LLMProvider, StreamChunk } from '../../src/providers/types.js'

const mockProvider: LLMProvider = {
  chat: async () => ({ role: 'assistant', content: 'subagent result' }),
  stream: async function* (): AsyncIterable<StreamChunk> {
    yield { type: 'text', text: 'subagent result' }
    yield { type: 'done', usage: { tokensIn: 5, tokensOut: 3 } }
  },
  countTokens: async () => 5,
}

describe('SubagentManager', () => {
  it('spawns a child session and returns result', async () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const manager = new SubagentManager(agent, { maxDepth: 3 })

    const result = await manager.delegate({
      task: 'Summarize this text',
      parentSessionId: 'parent-1',
      parentScope: 'guild-1',
    })

    expect(result).toBeDefined()
    expect(result).toBe('subagent result')
  })

  it('rejects when depth limit exceeded', async () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const manager = new SubagentManager(agent, { maxDepth: 0 })

    const result = await manager.delegate({
      task: 'Do something',
      parentSessionId: 'parent-1',
      parentScope: 'guild-1',
    })

    expect(result).toEqual({ error: expect.stringContaining('depth limit') })
  })
})
