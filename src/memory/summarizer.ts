import type { LLMProvider } from '../providers/types.js'
import type { Message } from '../core/types.js'
import type { MemoryItem } from './types.js'
import { randomUUID } from 'crypto'

const SUMMARIZE_PROMPT = `Summarize the following conversation into key takeaways. Focus on important facts, decisions, preferences, and action items. Be concise but thorough.`

export class Summarizer {
  constructor(private provider: LLMProvider) {}

  async summarize(scope: string, conversationId: string, messages: Message[]): Promise<MemoryItem> {
    const conversationText = messages
      .map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`)
      .join('\n')

    const response = await this.provider.chat([
      { role: 'system', content: SUMMARIZE_PROMPT },
      { role: 'user', content: conversationText },
    ])

    const summaryContent = typeof response.content === 'string'
      ? response.content
      : (response.content as any[]).filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n')

    return {
      id: `summary-${conversationId}-${Date.now()}`,
      scope,
      content: summaryContent,
      tier: 'summary',
      timestamp: Date.now(),
      metadata: {
        conversationId,
        messageCount: messages.length,
      },
    }
  }
}
