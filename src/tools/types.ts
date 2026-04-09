import type { ZodSchema } from 'zod'
import type { ToolContext } from '../core/types.js'

export interface ToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface ToolRegistration extends ToolDef {
  schema: ZodSchema
  handler: (args: Record<string, unknown>, context: ToolContext) => Promise<unknown>
}
