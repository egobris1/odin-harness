import { describe, it, expect } from 'vitest'
import { defineContextProvider } from '../../src/context/define-provider.js'

describe('defineContextProvider', () => {
  it('creates a context provider registration', () => {
    const provider = defineContextProvider({
      name: 'templates',
      handler: async () => ({ label: 'Templates', content: '- raid signup' }),
    })
    expect(provider.name).toBe('templates')
    expect(typeof provider.handler).toBe('function')
  })
})
