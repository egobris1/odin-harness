import { describe, it, expect } from 'vitest'
import { ShortTermMemory } from '../../src/memory/short-term.js'
import type { Message } from '../../src/core/types.js'

describe('ShortTermMemory', () => {
  const msg = (content: string): Message => ({
    role: 'user',
    content,
  })

  it('stores and retrieves messages', () => {
    const stm = new ShortTermMemory({ windowSize: 10 })
    stm.add(msg('hello'))
    stm.add(msg('world'))
    expect(stm.getMessages()).toHaveLength(2)
  })

  it('enforces sliding window', () => {
    const stm = new ShortTermMemory({ windowSize: 3 })
    stm.add(msg('a'))
    stm.add(msg('b'))
    stm.add(msg('c'))
    stm.add(msg('d'))

    const messages = stm.getMessages()
    expect(messages).toHaveLength(3)
    expect(messages[0].content).toBe('b')
  })

  it('returns empty array when no messages', () => {
    const stm = new ShortTermMemory({ windowSize: 10 })
    expect(stm.getMessages()).toEqual([])
  })

  it('clears all messages', () => {
    const stm = new ShortTermMemory({ windowSize: 10 })
    stm.add(msg('hello'))
    stm.clear()
    expect(stm.getMessages()).toEqual([])
  })
})
