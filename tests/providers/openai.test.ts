import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Message } from '../../src/core/types.js'
import type { ToolDef } from '../../src/tools/types.js'

// Mock openai before importing the provider
const mockChatCreate = vi.fn()

vi.mock('openai', () => {
  return {
    default: class OpenAI {
      chat = {
        completions: {
          create: mockChatCreate,
        },
      }
    },
  }
})

const { OpenAIProvider } = await import('../../src/providers/openai.js')

describe('OpenAIProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('implements LLMProvider interface (chat, stream, countTokens)', () => {
    const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
    expect(typeof provider.chat).toBe('function')
    expect(typeof provider.stream).toBe('function')
    expect(typeof provider.countTokens).toBe('function')
  })

  it('accepts baseURL for OpenAI-compatible APIs', () => {
    const provider = new OpenAIProvider({
      apiKey: 'test-key',
      model: 'custom-model',
      baseURL: 'https://my-api.example.com/v1',
    })
    expect(provider).toBeInstanceOf(OpenAIProvider)
  })

  describe('chat()', () => {
    it('returns a text message for a plain text response', async () => {
      mockChatCreate.mockResolvedValue({
        choices: [
          {
            message: { role: 'assistant', content: 'Hello, world!', tool_calls: undefined },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      })

      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
      const messages: Message[] = [{ role: 'user', content: 'Hi' }]
      const result = await provider.chat(messages)

      expect(result.role).toBe('assistant')
      expect(result.content).toBe('Hello, world!')
      expect(result.toolCalls).toBeUndefined()
    })

    it('passes system messages correctly', async () => {
      mockChatCreate.mockResolvedValue({
        choices: [{ message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 20, completion_tokens: 1 },
      })

      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
      const messages: Message[] = [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: 'Hello' },
      ]
      await provider.chat(messages)

      const callArgs = mockChatCreate.mock.calls[0][0]
      const systemMsg = callArgs.messages.find((m: any) => m.role === 'system')
      expect(systemMsg).toBeDefined()
      expect(systemMsg.content).toBe('You are a helpful assistant.')
    })

    it('returns tool calls when model responds with tool_calls', async () => {
      mockChatCreate.mockResolvedValue({
        choices: [
          {
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [
                {
                  id: 'call_abc123',
                  type: 'function',
                  function: {
                    name: 'get_weather',
                    arguments: '{"location":"London"}',
                  },
                },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
        usage: { prompt_tokens: 15, completion_tokens: 8 },
      })

      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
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

    it('handles tool result messages as tool role', async () => {
      mockChatCreate.mockResolvedValue({
        choices: [{ message: { role: 'assistant', content: 'The weather is sunny.' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 25, completion_tokens: 5 },
      })

      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
      const messages: Message[] = [
        { role: 'user', content: 'What is the weather?' },
        {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'call_abc', name: 'get_weather', args: { location: 'London' } }],
        },
        { role: 'tool', content: 'Sunny, 22°C', toolCallId: 'call_abc', name: 'get_weather' },
      ]
      await provider.chat(messages)

      const callArgs = mockChatCreate.mock.calls[0][0]
      const toolMsg = callArgs.messages.find((m: any) => m.role === 'tool')
      expect(toolMsg).toBeDefined()
      expect(toolMsg.tool_call_id).toBe('call_abc')
    })
  })

  describe('stream()', () => {
    it('yields text chunks and a done chunk', async () => {
      async function* fakeStream() {
        yield {
          choices: [{ delta: { role: 'assistant', content: 'Hello' }, finish_reason: null }],
          usage: null,
        }
        yield {
          choices: [{ delta: { content: ', world!' }, finish_reason: null }],
          usage: null,
        }
        yield {
          choices: [{ delta: {}, finish_reason: 'stop' }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }
      }

      mockChatCreate.mockResolvedValue(fakeStream())

      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
      const messages: Message[] = [{ role: 'user', content: 'Hi' }]

      const chunks: any[] = []
      for await (const chunk of provider.stream(messages)) {
        chunks.push(chunk)
      }

      const textChunks = chunks.filter((c) => c.type === 'text')
      expect(textChunks.map((c) => c.text).join('')).toBe('Hello, world!')

      const doneChunk = chunks.find((c) => c.type === 'done')
      expect(doneChunk).toBeDefined()
      expect(doneChunk.usage).toBeDefined()
    })

    it('yields tool_call chunks when streaming tool calls', async () => {
      async function* fakeStream() {
        yield {
          choices: [
            {
              delta: {
                role: 'assistant',
                content: null,
                tool_calls: [{ index: 0, id: 'call_xyz', type: 'function', function: { name: 'get_weather', arguments: '' } }],
              },
              finish_reason: null,
            },
          ],
          usage: null,
        }
        yield {
          choices: [
            {
              delta: {
                tool_calls: [{ index: 0, function: { arguments: '{"location":"London"}' } }],
              },
              finish_reason: null,
            },
          ],
          usage: null,
        }
        yield {
          choices: [{ delta: {}, finish_reason: 'tool_calls' }],
          usage: { prompt_tokens: 15, completion_tokens: 10 },
        }
      }

      mockChatCreate.mockResolvedValue(fakeStream())

      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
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
    it('returns an estimate based on character count (~4 chars/token)', async () => {
      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
      // "Hello" = 5 chars, "How are you?" = 12 chars → total 17 chars → ~4 tokens
      const messages: Message[] = [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'How are you?' },
      ]
      const count = await provider.countTokens(messages)
      // 17 chars / 4 = ~4 tokens (floor)
      expect(count).toBe(Math.floor(17 / 4))
    })

    it('handles ContentPart arrays in messages', async () => {
      const provider = new OpenAIProvider({ apiKey: 'test-key', model: 'gpt-4o-mini' })
      const messages: Message[] = [
        { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
      ]
      const count = await provider.countTokens(messages)
      expect(count).toBeGreaterThanOrEqual(0)
    })
  })
})
