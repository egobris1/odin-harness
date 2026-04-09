import type { Message } from '../core/types.js'
import type { ToolDef } from '../tools/types.js'

export interface LLMProvider {
  chat(messages: Message[], tools?: ToolDef[]): Promise<Message>
  stream(messages: Message[], tools?: ToolDef[]): AsyncIterable<StreamChunk>
  countTokens(messages: Message[]): Promise<number>
}

export type StreamChunk =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'done'; usage: { tokensIn: number; tokensOut: number } }
