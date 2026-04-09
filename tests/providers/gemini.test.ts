import { describe, it, expect } from 'vitest'
import { GeminiProvider } from '../../src/providers/gemini.js'

describe('GeminiProvider', () => {
  it('can be instantiated with a model name', () => {
    const provider = new GeminiProvider({
      apiKey: 'test-key',
      model: 'gemini-2.0-flash',
    })
    expect(provider).toBeDefined()
  })

  it('implements LLMProvider interface', () => {
    const provider = new GeminiProvider({
      apiKey: 'test-key',
      model: 'gemini-2.0-flash',
    })
    expect(typeof provider.chat).toBe('function')
    expect(typeof provider.stream).toBe('function')
    expect(typeof provider.countTokens).toBe('function')
  })
})
