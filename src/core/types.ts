export interface Message {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | ContentPart[]
  toolCalls?: ToolCall[]
  toolCallId?: string
  name?: string
}

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }

export interface ToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

export interface ToolContext {
  sessionId: string
  scope: string
}

export interface SessionOptions {
  scope: string
  conversationId?: string
  signal?: AbortSignal
}

export interface AgentConfig {
  provider: import('../providers/types.js').LLMProvider
  tools?: import('../tools/types.js').ToolRegistration[]
  systemPrompt: string
  memory?: import('../memory/types.js').MemoryConfig
  contextProviders?: import('../context/types.js').ContextProviderRegistration[]
  maxSteps?: number
}
