import { z } from 'zod'
import { defineTool } from '../tools/define-tool.js'
import type { SubagentManager } from './manager.js'
import type { ToolRegistration } from '../tools/types.js'

export function createSubagentTool(manager: SubagentManager, parentSessionId: string, parentScope: string): ToolRegistration {
  return defineTool({
    name: 'delegate',
    description: 'Delegate a task to a subagent. The subagent runs the full agent loop independently and returns its result.',
    schema: z.object({
      task: z.string().describe('The task to delegate to the subagent'),
    }),
    handler: async (args) => {
      return manager.delegate({
        task: args.task as string,
        parentSessionId,
        parentScope,
      })
    },
  })
}
