import { describe, it, expect } from 'vitest'
import { connectMCP } from '../../src/tools/mcp-client.js'

describe('connectMCP', () => {
  it('is a function', () => {
    expect(typeof connectMCP).toBe('function')
  })

  it('rejects invalid transport type', async () => {
    await expect(
      connectMCP({ transport: 'invalid' as any }),
    ).rejects.toThrow()
  })

  it('rejects http transport as not implemented', async () => {
    await expect(
      connectMCP({ transport: 'http', url: 'http://localhost:3000' }),
    ).rejects.toThrow('not yet implemented')
  })

  it('rejects sse transport as not implemented', async () => {
    await expect(
      connectMCP({ transport: 'sse', url: 'http://localhost:3000' }),
    ).rejects.toThrow('not yet implemented')
  })

  it('rejects stdio without command', async () => {
    await expect(
      connectMCP({ transport: 'stdio' }),
    ).rejects.toThrow('requires a command')
  })
})
