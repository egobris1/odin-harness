import { describe, it, expect } from 'vitest'
import { ContextAssembler } from '../../src/context/assembler.js'
import type { Message } from '../../src/core/types.js'
import type { MemoryItem } from '../../src/memory/types.js'

describe('ContextAssembler', () => {
  it('assembles system prompt + memory + context + conversation', async () => {
    const assembler = new ContextAssembler({
      systemPrompt: 'You are Odin.',
      contextProviders: [
        { name: 'templates', handler: async () => ({ label: 'Templates', content: '- raid signup' }) },
      ],
      countTokens: async (msgs) => msgs.reduce((n, m) => n + String(m.content).length, 0),
      budget: {
        totalTokens: 10000,
        reservedResponseTokens: 100,
        contextProviderBudget: 2000,
        memoryBudget: 1000,
      },
    })

    const shortTerm: Message[] = [{ role: 'user', content: 'hello' }]
    const longTerm: MemoryItem[] = [
      { id: 'm1', scope: 's', content: 'user likes dark mode', tier: 'long', timestamp: Date.now() },
    ]

    const result = await assembler.assemble({
      input: 'test',
      scope: 'guild-1',
      shortTermMessages: shortTerm,
      longTermMemories: longTerm,
    })

    expect(result.messages[0].role).toBe('system')
    expect(String(result.messages[0].content)).toContain('You are Odin.')
    expect(String(result.messages[0].content)).toContain('Templates')
    expect(String(result.messages[0].content)).toContain('dark mode')
    expect(result.messages.some((m) => m.role === 'user' && m.content === 'hello')).toBe(true)
  })

  it('emits error when system prompt exceeds budget', async () => {
    const assembler = new ContextAssembler({
      systemPrompt: 'A'.repeat(10000),
      contextProviders: [],
      countTokens: async (msgs) => msgs.reduce((n, m) => n + String(m.content).length, 0),
      budget: { totalTokens: 100, reservedResponseTokens: 50, contextProviderBudget: 20, memoryBudget: 10 },
    })

    await expect(
      assembler.assemble({ input: 'test', scope: 's', shortTermMessages: [], longTermMemories: [] }),
    ).rejects.toThrow('system prompt exceeds')
  })

  it('returns token breakdown in result', async () => {
    const assembler = new ContextAssembler({
      systemPrompt: 'You are Odin.',
      contextProviders: [],
      countTokens: async (msgs) => msgs.reduce((n, m) => n + String(m.content).length, 0),
      budget: { totalTokens: 10000, reservedResponseTokens: 100, contextProviderBudget: 2000, memoryBudget: 1000 },
    })

    const result = await assembler.assemble({ input: 'test', scope: 's', shortTermMessages: [], longTermMemories: [] })
    expect(result.tokenCount).toBeGreaterThan(0)
    expect(result.breakdown).toBeDefined()
  })
})
