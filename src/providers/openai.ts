import OpenAI from 'openai'
import type { LLMProvider, StreamChunk } from './types.js'
import type { Message, ContentPart } from '../core/types.js'
import type { ToolDef } from '../tools/types.js'

export interface OpenAIProviderConfig {
  apiKey: string
  model: string
  /** Optional base URL for OpenAI-compatible APIs */
  baseURL?: string
}

export class OpenAIProvider implements LLMProvider {
  private client: OpenAI
  private modelName: string

  constructor(config: OpenAIProviderConfig) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      ...(config.baseURL ? { baseURL: config.baseURL } : {}),
    })
    this.modelName = config.model
  }

  async chat(messages: Message[], tools?: ToolDef[]): Promise<Message> {
    const openaiMessages = toOpenAIMessages(messages)

    const response = await this.client.chat.completions.create({
      model: this.modelName,
      messages: openaiMessages,
      ...(tools?.length ? { tools: tools.map(toOpenAITool) } : {}),
    })

    return fromOpenAIResponse(response)
  }

  async *stream(messages: Message[], tools?: ToolDef[]): AsyncIterable<StreamChunk> {
    const openaiMessages = toOpenAIMessages(messages)

    const stream = await this.client.chat.completions.create({
      model: this.modelName,
      messages: openaiMessages,
      stream: true,
      stream_options: { include_usage: true },
      ...(tools?.length ? { tools: tools.map(toOpenAITool) } : {}),
    })

    // Accumulate tool call deltas by index
    const toolCallAccum = new Map<number, { id: string; name: string; argsJson: string }>()
    let tokensIn = 0
    let tokensOut = 0

    for await (const chunk of stream) {
      const choice = chunk.choices[0]

      if (chunk.usage) {
        tokensIn = chunk.usage.prompt_tokens
        tokensOut = chunk.usage.completion_tokens
      }

      if (!choice) continue

      const delta = choice.delta

      if (delta.content) {
        yield { type: 'text', text: delta.content }
      }

      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          if (!toolCallAccum.has(tc.index)) {
            toolCallAccum.set(tc.index, { id: tc.id ?? '', name: tc.function?.name ?? '', argsJson: '' })
          }
          const accum = toolCallAccum.get(tc.index)!
          if (tc.id) accum.id = tc.id
          if (tc.function?.name) accum.name = tc.function.name
          if (tc.function?.arguments) accum.argsJson += tc.function.arguments
        }
      }

      if (choice.finish_reason === 'tool_calls' || choice.finish_reason === 'stop') {
        // Emit accumulated tool calls
        for (const [, accum] of toolCallAccum) {
          let args: Record<string, unknown> = {}
          try {
            args = JSON.parse(accum.argsJson)
          } catch {
            // leave args empty if JSON is malformed
          }
          yield { type: 'tool_call', id: accum.id, name: accum.name, args }
        }
        toolCallAccum.clear()
      }
    }

    yield { type: 'done', usage: { tokensIn, tokensOut } }
  }

  async countTokens(messages: Message[]): Promise<number> {
    // OpenAI has no token count endpoint; use ~4 chars/token estimate
    let totalChars = 0
    for (const msg of messages) {
      if (typeof msg.content === 'string') {
        totalChars += msg.content.length
      } else {
        for (const part of msg.content) {
          if (part.type === 'text') totalChars += part.text.length
        }
      }
    }
    return Math.floor(totalChars / 4)
  }
}

function toOpenAIMessages(messages: Message[]): OpenAI.ChatCompletionMessageParam[] {
  const result: OpenAI.ChatCompletionMessageParam[] = []

  for (const msg of messages) {
    if (msg.role === 'system') {
      result.push({
        role: 'system',
        content: typeof msg.content === 'string'
          ? msg.content
          : msg.content
              .filter((p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text')
              .map((p) => p.text)
              .join('\n'),
      })
      continue
    }

    if (msg.role === 'tool') {
      result.push({
        role: 'tool',
        tool_call_id: msg.toolCallId ?? '',
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
      })
      continue
    }

    if (msg.role === 'assistant') {
      const assistantMsg: OpenAI.ChatCompletionAssistantMessageParam = {
        role: 'assistant',
        content: typeof msg.content === 'string' ? msg.content || null : null,
      }
      if (msg.toolCalls?.length) {
        assistantMsg.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args),
          },
        }))
      }
      result.push(assistantMsg)
      continue
    }

    // user message
    if (typeof msg.content === 'string') {
      result.push({ role: 'user', content: msg.content })
    } else {
      result.push({
        role: 'user',
        content: msg.content.map((part) => {
          if (part.type === 'text') return { type: 'text' as const, text: part.text }
          return {
            type: 'image_url' as const,
            image_url: { url: `data:${part.mimeType};base64,${part.data}` },
          }
        }),
      })
    }
  }

  return result
}

function toOpenAITool(tool: ToolDef): OpenAI.ChatCompletionTool {
  const { $schema, additionalProperties, ...schemaProps } = tool.parameters as any
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: schemaProps,
    },
  }
}

function fromOpenAIResponse(response: OpenAI.ChatCompletion): Message {
  const choice = response.choices[0]
  if (!choice) return { role: 'assistant', content: '' }

  const msg = choice.message

  if (msg.tool_calls?.length) {
    return {
      role: 'assistant',
      content: msg.content ?? '',
      toolCalls: msg.tool_calls
        .filter((tc): tc is OpenAI.ChatCompletionMessageToolCall & { type: 'function' } => tc.type === 'function')
        .map((tc) => ({
          id: tc.id,
          name: tc.function.name,
          args: (() => {
            try {
              return JSON.parse(tc.function.arguments) as Record<string, unknown>
            } catch {
              return {}
            }
          })(),
        })),
    }
  }

  return { role: 'assistant', content: msg.content ?? '' }
}
