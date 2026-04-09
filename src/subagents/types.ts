import type { ToolRegistration } from '../tools/types.js'

export interface SubagentConfig {
  tools?: ToolRegistration[]
  systemPrompt?: string
  maxSteps?: number
  scope?: string
  isolateMemory?: boolean
}
