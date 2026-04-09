import { describe, it, expect } from 'vitest'
import { Summarizer } from '../../src/memory/summarizer.js'
import type { Message } from '../../src/core/types.js'
import type { LLMProvider, StreamChunk } from '../../src/providers/types.js'

const mockProvider: LLMProvider = {
  chat: async () => ({ role: 'assistant', content: 'User discussed raid signups and preferred dark mode.' }),
  stream: async function* (): AsyncIterable<StreamChunk> {
    yield { type: 'text', text: 'summary' }
    yield { type: 'done', usage: { tokensIn: 50, tokensOut: 20 } }
  },
  countTokens: async () => 50,
}

describe('Summarizer', () => {
  it('summarizes a conversation into a MemoryItem', async () => {
    const summarizer = new Summarizer(mockProvider)
    const messages: Message[] = [
      { role: 'user', content: 'I want raid signups' },
      { role: 'assistant', content: 'Sure, let me set that up.' },
      { role: 'user', content: 'Also I prefer dark mode.' },
    ]

    const item = await summarizer.summarize('scope-1', 'conv-1', messages)
    expect(item.tier).toBe('summary')
    expect(item.scope).toBe('scope-1')
    expect(item.content).toContain('raid')
  })
})
