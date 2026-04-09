import type { ToolRegistry } from './registry.js'
import type { HarnessEmitter } from '../events/emitter.js'

export class ToolExecutor {
  constructor(
    private registry: ToolRegistry,
    private emitter: HarnessEmitter,
    private sessionId: string,
    private scope: string,
  ) {}

  async execute(name: string, args: Record<string, unknown>): Promise<unknown> {
    const tool = this.registry.get(name)
    if (!tool) {
      return { error: `Tool "${name}" not found` }
    }

    // Validate args
    const parsed = tool.schema.safeParse(args)
    if (!parsed.success) {
      const error = parsed.error.errors.map((e: any) => e.message).join(', ')
      this.emitter.emit({
        type: 'tool.error',
        sessionId: this.sessionId,
        timestamp: Date.now(),
        name,
        error: new Error(error),
      })
      return { error }
    }

    this.emitter.emit({
      type: 'tool.call',
      sessionId: this.sessionId,
      timestamp: Date.now(),
      name,
      args: parsed.data,
    })

    const start = Date.now()
    try {
      const result = await tool.handler(parsed.data, {
        sessionId: this.sessionId,
        scope: this.scope,
      })
      this.emitter.emit({
        type: 'tool.result',
        sessionId: this.sessionId,
        timestamp: Date.now(),
        name,
        result,
        durationMs: Date.now() - start,
      })
      return result
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      this.emitter.emit({
        type: 'tool.error',
        sessionId: this.sessionId,
        timestamp: Date.now(),
        name,
        error,
      })
      return { error: error.message }
    }
  }

  getToolDefs() {
    return this.registry.getToolDefs()
  }

  async executeParallel(
    calls: Array<{ name: string; args: Record<string, unknown> }>,
  ): Promise<unknown[]> {
    return Promise.all(calls.map((c) => this.execute(c.name, c.args)))
  }
}
