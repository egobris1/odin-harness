#!/usr/bin/env node

import { createInterface } from 'readline'
import { Agent } from '../core/agent.js'
import { createCliTools } from './tools.js'
import { loadConfig } from './config.js'
import type { LLMProvider, StreamChunk } from '../providers/types.js'

async function main() {
  const args = process.argv.slice(2)

  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
odin-harness — Interactive AI agent CLI

Usage:
  odin-harness [options]

Options:
  --model <name>    Model to use (default: gemini-2.0-flash)
  --api-key <key>   API key (or set GEMINI_API_KEY env var)
  --help, -h        Show this help message

Config:
  Place .odin-harness.json in your working directory to configure defaults.
`)
    process.exit(0)
  }

  const config = loadConfig()

  // Parse CLI args
  const modelIdx = args.indexOf('--model')
  if (modelIdx !== -1 && args[modelIdx + 1]) {
    config.model = args[modelIdx + 1]
  }

  const keyIdx = args.indexOf('--api-key')
  if (keyIdx !== -1 && args[keyIdx + 1]) {
    config.apiKey = args[keyIdx + 1]
  }

  const apiKey = config.apiKey ?? process.env.GEMINI_API_KEY

  let provider: LLMProvider

  if (apiKey) {
    // Dynamic import to avoid requiring the Gemini SDK when not used
    const { GeminiProvider } = await import('../providers/gemini.js')
    provider = new GeminiProvider({ apiKey, model: config.model })
  } else {
    console.log('No API key provided. Set GEMINI_API_KEY or use --api-key.')
    console.log('Running in echo mode (no LLM calls).\n')
    provider = createEchoProvider()
  }

  const tools = createCliTools()
  const agent = new Agent({
    provider,
    systemPrompt: config.systemPrompt,
    tools,
  })

  const session = agent.createSession({ scope: 'cli' })

  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  })

  console.log('odin-harness interactive CLI')
  console.log('Type your message. Press Ctrl+C to exit.\n')

  const prompt = () => {
    rl.question('> ', async (input) => {
      if (!input.trim()) {
        prompt()
        return
      }

      const controller = new AbortController()

      // Handle Ctrl+C during response
      const sigHandler = () => {
        controller.abort()
        process.stdout.write('\n[cancelled]\n')
      }
      process.once('SIGINT', sigHandler)

      try {
        for await (const event of session.send(input, { signal: controller.signal })) {
          if (event.type === 'text.delta') {
            process.stdout.write((event as any).text)
          } else if (event.type === 'tool.call') {
            const e = event as any
            process.stdout.write(`\n[tool: ${e.name}(${JSON.stringify(e.args)})]\n`)
          } else if (event.type === 'tool.result') {
            const e = event as any
            const preview = String(e.result).slice(0, 200)
            process.stdout.write(`[result: ${preview}${String(e.result).length > 200 ? '...' : ''}]\n`)
          } else if (event.type === 'agent.error') {
            console.error(`\n[error: ${(event as any).error.message}]`)
          }
        }
        process.stdout.write('\n\n')
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error('Error:', (err as Error).message)
        }
      }

      process.removeListener('SIGINT', sigHandler)
      prompt()
    })
  }

  rl.on('close', () => {
    console.log('\nBye!')
    process.exit(0)
  })

  prompt()
}

function createEchoProvider(): LLMProvider {
  return {
    chat: async (messages) => ({
      role: 'assistant',
      content: `[echo] Received ${messages.length} messages. Last: "${String(messages[messages.length - 1]?.content).slice(0, 100)}"`,
    }),
    stream: async function* (messages): AsyncIterable<StreamChunk> {
      const text = `[echo] Received ${messages.length} messages. Last: "${String(messages[messages.length - 1]?.content).slice(0, 100)}"`
      yield { type: 'text', text }
      yield { type: 'done', usage: { tokensIn: 0, tokensOut: 0 } }
    },
    countTokens: async () => 0,
  }
}

main().catch(console.error)
