import { describe, it, expect } from 'vitest'
import { createSubagentTool } from '../../src/subagents/tool.js'
import { SubagentManager } from '../../src/subagents/manager.js'
import { Agent } from '../../src/core/agent.js'
import type { LLMProvider, StreamChunk } from '../../src/providers/types.js'

const mockProvider: LLMProvider = {
  chat: async () => ({ role: 'assistant', content: 'delegated result' }),
  stream: async function* (): AsyncIterable<StreamChunk> {
    yield { type: 'text', text: 'delegated result' }
    yield { type: 'done', usage: { tokensIn: 5, tokensOut: 3 } }
  },
  countTokens: async () => 5,
}

describe('SubagentTool', () => {
  it('creates a delegate tool registration', () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const manager = new SubagentManager(agent, { maxDepth: 3 })
    const tool = createSubagentTool(manager, 'sess-1', 'guild-1')

    expect(tool.name).toBe('delegate')
    expect(typeof tool.handler).toBe('function')
  })

  it('delegate tool executes and returns result', async () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'Bot.' })
    const manager = new SubagentManager(agent, { maxDepth: 3 })
    const tool = createSubagentTool(manager, 'sess-1', 'guild-1')

    const result = await tool.handler({ task: 'Do this' }, { sessionId: 'sess-1', scope: 'guild-1' })
    expect(result).toBe('delegated result')
  })
})
