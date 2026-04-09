import { describe, it, expect } from 'vitest'
import { HarnessEmitter } from '../../src/events/emitter.js'
import type { AgentEvent } from '../../src/events/types.js'

describe('HarnessEmitter', () => {
  const makeEvent = (type: string, overrides?: Partial<AgentEvent>): AgentEvent => ({
    sessionId: 'test-session',
    timestamp: Date.now(),
    type: type as any,
    ...overrides,
  } as AgentEvent)

  it('emits events to async iterable', async () => {
    const emitter = new HarnessEmitter()
    const events: AgentEvent[] = []

    const iterating = (async () => {
      for await (const event of emitter) {
        events.push(event)
        if (event.type === 'agent.end') break
      }
    })()

    emitter.emit(makeEvent('agent.start', { input: 'hello' } as any))
    emitter.emit(makeEvent('agent.end', { totalTokens: 10, totalCost: 0.01, steps: 1 } as any))

    await iterating
    expect(events).toHaveLength(2)
    expect(events[0].type).toBe('agent.start')
    expect(events[1].type).toBe('agent.end')
  })

  it('calls event listeners by type', () => {
    const emitter = new HarnessEmitter()
    const calls: string[] = []

    emitter.on('tool.call', () => calls.push('tool'))
    emitter.on('text.delta', () => calls.push('text'))

    emitter.emit(makeEvent('tool.call', { name: 'test', args: {} } as any))
    emitter.emit(makeEvent('text.delta', { text: 'hi' } as any))

    expect(calls).toEqual(['tool', 'text'])
  })

  it('calls wildcard listeners for all events', () => {
    const emitter = new HarnessEmitter()
    const events: AgentEvent[] = []

    emitter.on('*', (e) => events.push(e))

    emitter.emit(makeEvent('tool.call', { name: 'test', args: {} } as any))
    emitter.emit(makeEvent('text.delta', { text: 'hi' } as any))

    expect(events).toHaveLength(2)
  })

  it('completes async iterable when done() is called', async () => {
    const emitter = new HarnessEmitter()
    const events: AgentEvent[] = []

    const iterating = (async () => {
      for await (const event of emitter) {
        events.push(event)
      }
    })()

    emitter.emit(makeEvent('text.delta', { text: 'hi' } as any))
    emitter.done()

    await iterating
    expect(events).toHaveLength(1)
  })
})
