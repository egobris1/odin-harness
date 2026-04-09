import { spawn } from 'child_process'
import { z } from 'zod'
import { defineTool } from './define-tool.js'
import type { ToolRegistration } from './types.js'

interface MCPConfig {
  transport: 'stdio' | 'http' | 'sse'
  command?: string
  args?: string[]
  url?: string
}

interface JSONRPCRequest {
  jsonrpc: '2.0'
  id: number
  method: string
  params?: Record<string, unknown>
}

interface JSONRPCResponse {
  jsonrpc: '2.0'
  id: number
  result?: any
  error?: { code: number; message: string }
}

export async function connectMCP(config: MCPConfig): Promise<ToolRegistration[]> {
  if (config.transport === 'stdio') {
    if (!config.command) {
      throw new Error('stdio transport requires a command')
    }
    return connectStdio(config.command, config.args ?? [])
  }

  if (config.transport === 'http' || config.transport === 'sse') {
    throw new Error(`${config.transport} transport is not yet implemented`)
  }

  throw new Error(`Unknown transport: ${config.transport}`)
}

async function connectStdio(command: string, args: string[]): Promise<ToolRegistration[]> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true,
    })

    let buffer = ''
    let requestId = 0
    const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>()

    proc.stdout!.on('data', (data: Buffer) => {
      buffer += data.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop()!

      for (const line of lines) {
        if (!line.trim()) continue
        try {
          const msg = JSON.parse(line) as JSONRPCResponse
          const handler = pending.get(msg.id)
          if (handler) {
            pending.delete(msg.id)
            if (msg.error) {
              handler.reject(new Error(msg.error.message))
            } else {
              handler.resolve(msg.result)
            }
          }
        } catch {
          // Ignore non-JSON lines
        }
      }
    })

    proc.on('error', (err) => reject(err))

    function sendRequest(method: string, params?: Record<string, unknown>): Promise<any> {
      const id = ++requestId
      const request: JSONRPCRequest = { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }
      return new Promise((res, rej) => {
        pending.set(id, { resolve: res, reject: rej })
        proc.stdin!.write(JSON.stringify(request) + '\n')
      })
    }

    // Initialize and discover tools
    sendRequest('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'odin-harness', version: '0.1.0' },
    })
      .then(() => sendRequest('tools/list'))
      .then((result: { tools: Array<{ name: string; description: string; inputSchema: any }> }) => {
        const tools: ToolRegistration[] = result.tools.map((t) => {
          return defineTool({
            name: `mcp:${t.name}`,
            description: t.description ?? '',
            schema: z.object({}).passthrough(), // Accept any args for MCP tools
            handler: async (args) => {
              const callResult = await sendRequest('tools/call', {
                name: t.name,
                arguments: args,
              })
              return callResult
            },
          })
        })
        resolve(tools)
      })
      .catch((err) => {
        proc.kill()
        reject(err)
      })

    // Timeout after 10 seconds
    setTimeout(() => {
      proc.kill()
      reject(new Error('MCP connection timed out'))
    }, 10000)
  })
}
