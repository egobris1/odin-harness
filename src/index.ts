// Core
export { Agent } from './core/agent.js'
export { Session } from './core/session.js'
export type { Message, ContentPart, ToolCall, ToolContext, SessionOptions, AgentConfig } from './core/types.js'

// Tools
export { defineTool } from './tools/define-tool.js'
export { connectMCP } from './tools/mcp-client.js'
export type { ToolDef, ToolRegistration } from './tools/types.js'

// Memory
export type { MemoryItem, MemoryConfig, MemoryStorageProvider, EmbeddingProvider } from './memory/types.js'
export { SQLiteMemoryStorage } from './memory/sqlite-storage.js'

// Context
export { defineContextProvider } from './context/define-provider.js'
export type { ContextProviderResult, ContextProviderRegistration, ContextBudget } from './context/types.js'

// Events
export type { AgentEvent, BaseEvent } from './events/types.js'

// Providers (note: GeminiProvider exported from subpath, not here)
export type { LLMProvider, StreamChunk } from './providers/types.js'
export { AnthropicProvider } from './providers/anthropic.js'
export { OpenAIProvider } from './providers/openai.js'

// Memory utilities
export { Summarizer } from './memory/summarizer.js'
