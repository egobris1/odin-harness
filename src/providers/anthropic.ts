import Anthropic from '@anthropic-ai/sdk'
import type { LLMProvider, StreamChunk } from './types.js'
import type { Message, ContentPart } from '../core/types.js'
import type { ToolDef } from '../tools/types.js'

export interface AnthropicProviderConfig {
  apiKey: string
  model: string
}

export class AnthropicProvider implements LLMProvider {
  private client: Anthropic
  private modelName: string

  constructor(config: AnthropicProviderConfig) {
    this.client = new Anthropic({ apiKey: config.apiKey })
    this.modelName = config.model
  }

  async chat(messages: Message[], tools?: ToolDef[]): Promise<Message> {
    const { system, anthropicMessages } = toAnthropicMessages(messages)

    const response = await this.client.messages.create({
      model: this.modelName,
      max_tokens: 8096,
      stream: false,
      ...(system ? { system } : {}),
      messages: anthropicMessages,
      ...(tools?.length ? { tools: tools.map(toAnthropicTool) } : {}),
    })

    return fromAnthropicResponse(response)
  }

  async *stream(messages: Message[], tools?: ToolDef[]): AsyncIterable<StreamChunk> {
    const { system, anthropicMessages } = toAnthropicMessages(messages)

    const stream = this.client.messages.stream({
      model: this.modelName,
      max_tokens: 8096,
      ...(system ? { system } : {}),
      messages: anthropicMessages,
      ...(tools?.length ? { tools: tools.map(toAnthropicTool) } : {}),
    } as Parameters<Anthropic['messages']['stream']>[0])

    // Track in-progress tool calls by block index
    const toolBlocks = new Map<number, { id: string; name: string; jsonAccum: string }>()

    for await (const event of stream) {
      if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
        toolBlocks.set(event.index, {
          id: event.content_block.id,
          name: event.content_block.name,
          jsonAccum: '',
        })
      } else if (event.type === 'content_block_delta') {
        const delta = event.delta
        if (delta.type === 'text_delta') {
          yield { type: 'text', text: delta.text }
        } else if (delta.type === 'input_json_delta') {
          const block = toolBlocks.get(event.index)
          if (block) {
            block.jsonAccum += delta.partial_json
          }
        }
      } else if (event.type === 'content_block_stop') {
        const block = toolBlocks.get(event.index)
        if (block) {
          let args: Record<string, unknown> = {}
          try {
            args = JSON.parse(block.jsonAccum)
          } catch {
            // leave args empty if JSON is malformed
          }
          yield { type: 'tool_call', id: block.id, name: block.name, args }
          toolBlocks.delete(event.index)
        }
      }
    }

    const final = await stream.finalMessage()
    yield {
      type: 'done',
      usage: {
        tokensIn: final.usage.input_tokens,
        tokensOut: final.usage.output_tokens,
      },
    }
  }

  async countTokens(messages: Message[]): Promise<number> {
    const { system, anthropicMessages } = toAnthropicMessages(messages)

    const result = await this.client.messages.countTokens({
      model: this.modelName,
      ...(system ? { system } : {}),
      messages: anthropicMessages,
    } as Parameters<Anthropic['messages']['countTokens']>[0])

    return result.input_tokens
  }
}

function toAnthropicMessages(messages: Message[]): {
  system?: string
  anthropicMessages: Anthropic.MessageParam[]
} {
  let system: string | undefined
  const anthropicMessages: Anthropic.MessageParam[] = []

  for (const msg of messages) {
    if (msg.role === 'system') {
      system = typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter((p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text')
            .map((p) => p.text)
            .join('\n')
      continue
    }

    if (msg.role === 'tool') {
      // Tool results are sent as user messages with tool_result content
      anthropicMessages.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: msg.toolCallId ?? '',
            content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
          },
        ],
      })
      continue
    }

    if (msg.role === 'assistant' && msg.toolCalls?.length) {
      // Assistant message with tool calls
      const content: Anthropic.ContentBlock[] = []
      if (msg.content) {
        content.push({ type: 'text', text: typeof msg.content === 'string' ? msg.content : '' } as Anthropic.TextBlock)
      }
      for (const tc of msg.toolCalls) {
        content.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.args,
        } as Anthropic.ToolUseBlock)
      }
      anthropicMessages.push({ role: 'assistant', content })
      continue
    }

    // Regular user or assistant message
    const content = toAnthropicContent(msg.content)
    anthropicMessages.push({ role: msg.role as 'user' | 'assistant', content })
  }

  return { system, anthropicMessages }
}

function toAnthropicContent(content: Message['content']): string | Anthropic.ContentBlockParam[] {
  if (typeof content === 'string') return content
  return content.map((part) => {
    if (part.type === 'text') return { type: 'text' as const, text: part.text }
    return {
      type: 'image' as const,
      source: { type: 'base64' as const, media_type: part.mimeType as Anthropic.Base64ImageSource['media_type'], data: part.data },
    }
  })
}

function toAnthropicTool(tool: ToolDef): Anthropic.Tool {
  const { $schema, additionalProperties, ...schemaProps } = tool.parameters as any
  return {
    name: tool.name,
    description: tool.description,
    input_schema: schemaProps as Anthropic.Tool['input_schema'],
  }
}

function fromAnthropicResponse(response: Anthropic.Message): Message {
  const toolCalls = response.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    .map((block) => ({
      id: block.id,
      name: block.name,
      args: block.input as Record<string, unknown>,
    }))

  if (toolCalls.length > 0) {
    return { role: 'assistant', content: '', toolCalls }
  }

  const text = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('')

  return { role: 'assistant', content: text }
}
