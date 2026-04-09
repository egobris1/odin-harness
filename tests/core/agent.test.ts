import { describe, it, expect } from 'vitest'
import { Agent } from '../../src/core/agent.js'
import type { LLMProvider, StreamChunk } from '../../src/providers/types.js'

const mockProvider: LLMProvider = {
  chat: async () => ({ role: 'assistant', content: 'hi' }),
  stream: async function* (): AsyncIterable<StreamChunk> {
    yield { type: 'text', text: 'hi' }
    yield { type: 'done', usage: { tokensIn: 5, tokensOut: 2 } }
  },
  countTokens: async () => 5,
}

describe('Agent', () => {
  it('creates with config and exposes createSession', () => {
    const agent = new Agent({
      provider: mockProvider,
      systemPrompt: 'You are a bot.',
    })
    expect(typeof agent.createSession).toBe('function')
  })

  it('createSession returns a Session with scope', () => {
    const agent = new Agent({ provider: mockProvider, systemPrompt: 'You are a bot.' })
    const session = agent.createSession({ scope: 'guild-1' })
    expect(session).toBeDefined()
  })
})
