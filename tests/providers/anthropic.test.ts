import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Message } from '../../src/core/types.js'
import type { ToolDef } from '../../src/tools/types.js'

// Mock @anthropic-ai/sdk before importing the provider
const mockCreate = vi.fn()
const mockStream = vi.fn()
const mockCountTokens = vi.fn()

vi.mock('@anthropic-ai/sdk', () => {
  return {
    default: class Anthropic {
      messages = {
        create: mockCreate,
        stream: mockStream,
        countTokens: mockCountTokens,
      }
    },
  }
})

// Import after mock is set up
const { AnthropicProvider } = await import('../../src/providers/anthropic.js')

describe('AnthropicProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('implements LLMProvider interface (chat, stream, countTokens)', () => {
    const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
    expect(typeof provider.chat).toBe('function')
    expect(typeof provider.stream).toBe('function')
    expect(typeof provider.countTokens).toBe('function')
  })

  describe('chat()', () => {
    it('returns a text message for a plain text response', async () => {
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: 'Hello, world!' }],
        usage: { input_tokens: 10, output_tokens: 5 },
      })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const messages: Message[] = [{ role: 'user', content: 'Hi' }]
      const result = await provider.chat(messages)

      expect(result.role).toBe('assistant')
      expect(result.content).toBe('Hello, world!')
      expect(result.toolCalls).toBeUndefined()
    })

    it('extracts system message and passes it separately', async () => {
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: 'Response' }],
        usage: { input_tokens: 20, output_tokens: 3 },
      })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const messages: Message[] = [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: 'Hello' },
      ]
      await provider.chat(messages)

      const callArgs = mockCreate.mock.calls[0][0]
      expect(callArgs.system).toBe('You are a helpful assistant.')
      expect(callArgs.messages.every((m: any) => m.role !== 'system')).toBe(true)
    })

    it('returns tool calls when model responds with tool_use', async () => {
      mockCreate.mockResolvedValue({
        content: [
          {
            type: 'tool_use',
            id: 'call_abc123',
            name: 'get_weather',
            input: { location: 'London' },
          },
        ],
        usage: { input_tokens: 15, output_tokens: 8 },
      })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const tools: ToolDef[] = [
        {
          name: 'get_weather',
          description: 'Gets the weather',
          parameters: { type: 'object', properties: { location: { type: 'string' } }, required: ['location'] },
        },
      ]
      const messages: Message[] = [{ role: 'user', content: 'What is the weather in London?' }]
      const result = await provider.chat(messages, tools)

      expect(result.role).toBe('assistant')
      expect(result.toolCalls).toHaveLength(1)
      expect(result.toolCalls![0].id).toBe('call_abc123')
      expect(result.toolCalls![0].name).toBe('get_weather')
      expect(result.toolCalls![0].args).toEqual({ location: 'London' })
    })

    it('handles tool result messages', async () => {
      mockCreate.mockResolvedValue({
        content: [{ type: 'text', text: 'The weather is sunny.' }],
        usage: { input_tokens: 25, output_tokens: 6 },
      })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const messages: Message[] = [
        { role: 'user', content: 'What is the weather?' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'call_abc', name: 'get_weather', args: { location: 'London' } }],
        },
        { role: 'tool', content: 'Sunny, 22°C', toolCallId: 'call_abc', name: 'get_weather' },
      ]
      const result = await provider.chat(messages)

      expect(result.content).toBe('The weather is sunny.')
      const callArgs = mockCreate.mock.calls[0][0]
      // tool result should be a user message with tool_result content
      const toolResultMsg = callArgs.messages.find((m: any) => m.role === 'user' && Array.isArray(m.content))
      expect(toolResultMsg).toBeDefined()
    })
  })

  describe('stream()', () => {
    it('yields text chunks and a done chunk', async () => {
      async function* fakeStream() {
        yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello' } }
        yield { type: 'content_block_delta', delta: { type: 'text_delta', text: ', world!' } }
        yield {
          type: 'message_delta',
          usage: { output_tokens: 5 },
        }
      }

      mockStream.mockReturnValue({
        [Symbol.asyncIterator]: fakeStream,
        finalMessage: async () => ({
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
      })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const messages: Message[] = [{ role: 'user', content: 'Hi' }]

      const chunks: any[] = []
      for await (const chunk of provider.stream(messages)) {
        chunks.push(chunk)
      }

      const textChunks = chunks.filter((c) => c.type === 'text')
      expect(textChunks.map((c) => c.text).join('')).toBe('Hello, world!')

      const doneChunk = chunks.find((c) => c.type === 'done')
      expect(doneChunk).toBeDefined()
      expect(doneChunk.usage.tokensIn).toBeGreaterThanOrEqual(0)
      expect(doneChunk.usage.tokensOut).toBeGreaterThanOrEqual(0)
    })

    it('yields tool_call chunks for input_json_delta streaming', async () => {
      async function* fakeStream() {
        yield {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'tool_use', id: 'call_xyz', name: 'get_weather' },
        }
        yield {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: '{"location":' },
        }
        yield {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: '"London"}' },
        }
        yield { type: 'content_block_stop', index: 0 }
        yield { type: 'message_delta', usage: { output_tokens: 10 } }
      }

      mockStream.mockReturnValue({
        [Symbol.asyncIterator]: fakeStream,
        finalMessage: async () => ({
          usage: { input_tokens: 15, output_tokens: 10 },
        }),
      })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const messages: Message[] = [{ role: 'user', content: 'Weather?' }]

      const chunks: any[] = []
      for await (const chunk of provider.stream(messages)) {
        chunks.push(chunk)
      }

      const toolChunk = chunks.find((c) => c.type === 'tool_call')
      expect(toolChunk).toBeDefined()
      expect(toolChunk.id).toBe('call_xyz')
      expect(toolChunk.name).toBe('get_weather')
      expect(toolChunk.args).toEqual({ location: 'London' })
    })
  })

  describe('countTokens()', () => {
    it('returns the token count from the API', async () => {
      mockCountTokens.mockResolvedValue({ input_tokens: 42 })

      const provider = new AnthropicProvider({ apiKey: 'test-key', model: 'claude-3-5-haiku-20241022' })
      const messages: Message[] = [{ role: 'user', content: 'Hello' }]
      const count = await provider.countTokens(messages)

      expect(count).toBe(42)
    })
  })
})
