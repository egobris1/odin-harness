import type { Message } from '../core/types.js'
import type { ToolDef } from '../tools/types.js'
import type { MemoryItem } from '../memory/types.js'

export interface BaseEvent {
  sessionId: string
  timestamp: number
}

export type AgentEvent =
  | BaseEvent & { type: 'agent.start'; input: string }
  | BaseEvent & { type: 'agent.end'; totalTokens: number; totalCost: number; steps: number }
  | BaseEvent & { type: 'agent.error'; error: Error }
  | BaseEvent & { type: 'llm.request'; model: string; messages: Message[]; tools: ToolDef[] }
  | BaseEvent & { type: 'llm.response'; model: string; tokensIn: number; tokensOut: number; durationMs: number }
  | BaseEvent & { type: 'text.delta'; text: string }
  | BaseEvent & { type: 'text.done'; fullText: string }
  | BaseEvent & { type: 'tool.call'; name: string; args: Record<string, unknown> }
  | BaseEvent & { type: 'tool.result'; name: string; result: unknown; durationMs: number }
  | BaseEvent & { type: 'tool.error'; name: string; error: Error }
  | BaseEvent & { type: 'memory.retrieved'; tier: 'short' | 'long' | 'summary'; items: MemoryItem[]; durationMs: number }
  | BaseEvent & { type: 'memory.stored'; tier: 'short' | 'long' | 'summary'; item: MemoryItem }
  | BaseEvent & { type: 'context.assembled'; tokenCount: number; breakdown: Record<string, number> }
  | BaseEvent & { type: 'context.provider'; name: string; tokenCount: number }
  | BaseEvent & { type: 'subagent.spawn'; parentSessionId: string; childSessionId: string; task: string }
  | BaseEvent & { type: 'subagent.result'; childSessionId: string; result: unknown }
