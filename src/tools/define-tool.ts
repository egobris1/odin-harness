import type { ZodSchema } from 'zod'
import { zodToJsonSchema } from 'zod-to-json-schema'
import type { ToolRegistration } from './types.js'
import type { ToolContext } from '../core/types.js'

interface DefineToolInput {
  name: string
  description: string
  schema: ZodSchema
  handler: (args: Record<string, unknown>, context: ToolContext) => Promise<unknown>
}

export function defineTool(input: DefineToolInput): ToolRegistration {
  const jsonSchema = zodToJsonSchema(input.schema, { target: 'jsonSchema7' })

  return {
    name: input.name,
    description: input.description,
    parameters: jsonSchema as Record<string, unknown>,
    schema: input.schema,
    handler: input.handler,
  }
}
