import type { ToolDef, ToolRegistration } from './types.js'

export class ToolRegistry {
  private tools = new Map<string, ToolRegistration>()

  register(tool: ToolRegistration): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool "${tool.name}" is already registered`)
    }
    this.tools.set(tool.name, tool)
  }

  get(name: string): ToolRegistration | undefined {
    return this.tools.get(name)
  }

  getToolDefs(): ToolDef[] {
    return Array.from(this.tools.values()).map(({ name, description, parameters }) => ({
      name,
      description,
      parameters,
    }))
  }

  getAll(): ToolRegistration[] {
    return Array.from(this.tools.values())
  }
}
