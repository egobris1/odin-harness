import type { Message } from '../core/types.js'
import type { MemoryItem } from '../memory/types.js'
import type { ContextProviderRegistration, ContextBudget } from './types.js'

interface AssemblerConfig {
  systemPrompt: string
  contextProviders: ContextProviderRegistration[]
  countTokens: (messages: Message[]) => Promise<number>
  budget: ContextBudget
}

interface AssembleInput {
  input: string
  scope: string
  shortTermMessages: Message[]
  longTermMemories: MemoryItem[]
}

interface AssembleResult {
  messages: Message[]
  tokenCount: number
  breakdown: Record<string, number>
}

export class ContextAssembler {
  constructor(private config: AssemblerConfig) {}

  async assemble(input: AssembleInput): Promise<AssembleResult> {
    const { systemPrompt, contextProviders, countTokens, budget } = this.config
    const availableBudget = budget.totalTokens - budget.reservedResponseTokens

    // Check system prompt fits
    const systemTokens = await countTokens([{ role: 'system', content: systemPrompt }])
    if (systemTokens > availableBudget) {
      throw new Error(`system prompt exceeds total token budget (${systemTokens} > ${availableBudget})`)
    }

    const breakdown: Record<string, number> = { system: systemTokens }

    // Build context provider blocks
    let contextBlocks = ''
    let remainingProviderBudget = budget.contextProviderBudget
    for (const provider of contextProviders) {
      const result = await provider.handler(input.input, input.scope)
      const block = `\n\n## ${result.label}\n${result.content}`
      const blockTokens = await countTokens([{ role: 'system', content: block }])
      if (blockTokens <= remainingProviderBudget) {
        contextBlocks += block
        remainingProviderBudget -= blockTokens
        breakdown[`context:${provider.name}`] = blockTokens
      }
    }

    // Build memory block
    let memoryBlock = ''
    if (input.longTermMemories.length > 0) {
      const memContent = input.longTermMemories.map((m) => `- ${m.content}`).join('\n')
      memoryBlock = `\n\n## Relevant Memories\n${memContent}`
      const memTokens = await countTokens([{ role: 'system', content: memoryBlock }])
      breakdown.memory = memTokens
    }

    // Assemble system message
    const fullSystem = systemPrompt + contextBlocks + memoryBlock
    const systemMessage: Message = { role: 'system', content: fullSystem }

    // Add conversation history, trimming oldest if needed
    const messages: Message[] = [systemMessage]
    const conversationMessages = [...input.shortTermMessages]

    // Calculate remaining budget for conversation
    const systemTotal = await countTokens([systemMessage])
    let remainingBudget = availableBudget - systemTotal

    // Add conversation messages from newest to oldest, then reverse
    const includedConversation: Message[] = []
    for (let i = conversationMessages.length - 1; i >= 0; i--) {
      const msg = conversationMessages[i]
      const msgTokens = await countTokens([msg])
      if (msgTokens <= remainingBudget) {
        includedConversation.unshift(msg)
        remainingBudget -= msgTokens
      } else {
        break
      }
    }

    messages.push(...includedConversation)

    const totalTokens = await countTokens(messages)
    breakdown.conversation = totalTokens - systemTotal

    return { messages, tokenCount: totalTokens, breakdown }
  }
}
