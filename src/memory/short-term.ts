import type { Message } from '../core/types.js'

interface ShortTermConfig {
  windowSize: number
}

export class ShortTermMemory {
  private messages: Message[] = []
  private windowSize: number

  constructor(config: ShortTermConfig) {
    this.windowSize = config.windowSize
  }

  add(message: Message): void {
    this.messages.push(message)
    if (this.messages.length > this.windowSize) {
      this.messages = this.messages.slice(-this.windowSize)
    }
  }

  getMessages(): Message[] {
    return [...this.messages]
  }

  clear(): void {
    this.messages = []
  }
}
