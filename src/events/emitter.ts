import type { AgentEvent } from './types.js'

type EventType = AgentEvent['type']
type Listener = (event: AgentEvent) => void

export class HarnessEmitter {
  private listeners = new Map<string, Set<Listener>>()
  private queue: AgentEvent[] = []
  private waiting: ((value: IteratorResult<AgentEvent>) => void) | null = null
  private isDone = false

  emit(event: AgentEvent): void {
    // Notify typed listeners
    const typed = this.listeners.get(event.type)
    if (typed) typed.forEach((fn) => fn(event))

    // Notify wildcard listeners
    const wildcard = this.listeners.get('*')
    if (wildcard) wildcard.forEach((fn) => fn(event))

    // Push to async iterable
    if (this.waiting) {
      const resolve = this.waiting
      this.waiting = null
      resolve({ value: event, done: false })
    } else {
      this.queue.push(event)
    }
  }

  on(type: EventType | '*', listener: Listener): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set())
    }
    this.listeners.get(type)!.add(listener)
    return () => this.listeners.get(type)?.delete(listener)
  }

  done(): void {
    this.isDone = true
    if (this.waiting) {
      const resolve = this.waiting
      this.waiting = null
      resolve({ value: undefined as any, done: true })
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<AgentEvent> {
    return {
      next: (): Promise<IteratorResult<AgentEvent>> => {
        if (this.queue.length > 0) {
          return Promise.resolve({ value: this.queue.shift()!, done: false })
        }
        if (this.isDone) {
          return Promise.resolve({ value: undefined as any, done: true })
        }
        return new Promise((resolve) => {
          this.waiting = resolve
        })
      },
    }
  }
}
