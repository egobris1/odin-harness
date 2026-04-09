import type { LLMProvider, StreamChunk } from '../providers/types.js'
import type { HarnessEmitter } from '../events/emitter.js'
import type { ToolExecutor } from '../tools/executor.js'
import type { ContextAssembler } from '../context/assembler.js'
import type { MemoryManager } from '../memory/manager.js'
import type { Message, ToolCall } from './types.js'

interface AgentLoopConfig {
  provider: LLMProvider
  emitter: HarnessEmitter
  executor: ToolExecutor
  memoryManager: MemoryManager
  assembler: ContextAssembler
  sessionId: string
  scope: string
  maxSteps: number
  signal?: AbortSignal
}

const MAX_RETRIES = 3
const INITIAL_RETRY_DELAY = 1000

export class AgentLoop {
  constructor(private config: AgentLoopConfig) {}

  async run(input: string): Promise<void> {
    const { provider, emitter, executor, memoryManager, assembler, sessionId, scope, maxSteps, signal } = this.config

    let totalTokensIn = 0
    let totalTokensOut = 0
    let steps = 0

    emitter.emit({
      type: 'agent.start',
      sessionId,
      timestamp: Date.now(),
      input,
    })

    // Add user message to short-term memory
    memoryManager.addToShortTerm(sessionId, { role: 'user', content: input })

    // Conversation messages built during this loop (tool results, etc.)
    const loopMessages: Message[] = []

    try {
      while (steps < maxSteps) {
        // Check abort
        if (signal?.aborted) {
          break
        }

        steps++

        // Step 2: Retrieve memory
        const memoryResult = await memoryManager.retrieve(sessionId, scope, input)
        emitter.emit({
          type: 'memory.retrieved',
          sessionId,
          timestamp: Date.now(),
          tier: 'short',
          items: [],
          durationMs: 0,
        })

        // Step 3+4: Assemble context
        const contextResult = await assembler.assemble({
          input,
          scope,
          shortTermMessages: [...memoryResult.shortTerm, ...loopMessages],
          longTermMemories: memoryResult.longTerm,
        })

        emitter.emit({
          type: 'context.assembled',
          sessionId,
          timestamp: Date.now(),
          tokenCount: contextResult.tokenCount,
          breakdown: contextResult.breakdown,
        })

        // Step 5: Call LLM with retry
        const toolDefs = executor.getToolDefs()
        let streamResult: { text: string; toolCalls: ToolCall[]; tokensIn: number; tokensOut: number } | null = null

        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          try {
            streamResult = await this.streamLLM(
              provider, contextResult.messages, toolDefs.length > 0 ? toolDefs : undefined,
            )
            break
          } catch (err) {
            if (attempt === MAX_RETRIES) {
              emitter.emit({
                type: 'agent.error',
                sessionId,
                timestamp: Date.now(),
                error: err instanceof Error ? err : new Error(String(err)),
              })
              emitter.done()
              return
            }
            await sleep(INITIAL_RETRY_DELAY * Math.pow(2, attempt))
          }
        }

        if (!streamResult) {
          break
        }

        totalTokensIn += streamResult.tokensIn
        totalTokensOut += streamResult.tokensOut

        // Step 6: Parse response
        if (streamResult.toolCalls.length > 0) {
          // Execute tool calls
          const results = await executor.executeParallel(
            streamResult.toolCalls.map((tc) => ({ name: tc.name, args: tc.args }))
          )

          // Build tool result messages and add to loop conversation
          const assistantMsg: Message = {
            role: 'assistant',
            content: streamResult.text || '',
            toolCalls: streamResult.toolCalls,
          }
          loopMessages.push(assistantMsg)

          for (let i = 0; i < streamResult.toolCalls.length; i++) {
            const toolResultMsg: Message = {
              role: 'tool',
              content: typeof results[i] === 'string' ? results[i] as string : JSON.stringify(results[i]),
              toolCallId: streamResult.toolCalls[i].id,
              name: streamResult.toolCalls[i].name,
            }
            loopMessages.push(toolResultMsg)
          }

          // Loop back for next iteration
          continue
        }

        // Text-only response — we're done
        if (streamResult.text) {
          emitter.emit({
            type: 'text.done',
            sessionId,
            timestamp: Date.now(),
            fullText: streamResult.text,
          })

          // Add assistant response to short-term memory
          memoryManager.addToShortTerm(sessionId, { role: 'assistant', content: streamResult.text })
        }

        break
      }
    } catch (err) {
      emitter.emit({
        type: 'agent.error',
        sessionId,
        timestamp: Date.now(),
        error: err instanceof Error ? err : new Error(String(err)),
      })
    }

    emitter.emit({
      type: 'agent.end',
      sessionId,
      timestamp: Date.now(),
      totalTokens: totalTokensIn + totalTokensOut,
      totalCost: 0,
      steps,
    })
    emitter.done()
  }

  private async streamLLM(
    provider: LLMProvider,
    messages: Message[],
    tools?: any[],
  ): Promise<{ text: string; toolCalls: ToolCall[]; tokensIn: number; tokensOut: number }> {
    const { emitter, sessionId } = this.config
    let text = ''
    const toolCalls: ToolCall[] = []
    let tokensIn = 0
    let tokensOut = 0

    emitter.emit({
      type: 'llm.request',
      sessionId,
      timestamp: Date.now(),
      model: 'unknown',
      messages,
      tools: tools ?? [],
    })

    const startTime = Date.now()

    for await (const chunk of provider.stream(messages, tools)) {
      if (chunk.type === 'text') {
        text += chunk.text
        emitter.emit({
          type: 'text.delta',
          sessionId,
          timestamp: Date.now(),
          text: chunk.text,
        })
      } else if (chunk.type === 'tool_call') {
        toolCalls.push({
          id: chunk.id,
          name: chunk.name,
          args: chunk.args,
        })
      } else if (chunk.type === 'done') {
        tokensIn = chunk.usage.tokensIn
        tokensOut = chunk.usage.tokensOut
      }
    }

    emitter.emit({
      type: 'llm.response',
      sessionId,
      timestamp: Date.now(),
      model: 'unknown',
      tokensIn,
      tokensOut,
      durationMs: Date.now() - startTime,
    })

    return { text, toolCalls, tokensIn, tokensOut }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
