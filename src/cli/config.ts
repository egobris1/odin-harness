import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

export interface CliConfig {
  provider: string
  apiKey?: string
  model: string
  systemPrompt: string
}

const DEFAULTS: CliConfig = {
  provider: 'gemini',
  model: 'gemini-2.0-flash',
  systemPrompt: 'You are a helpful AI assistant with access to filesystem tools. Help the user with their tasks.',
}

export function loadConfig(dir?: string): CliConfig {
  const configPath = join(dir ?? process.cwd(), '.odin-harness.json')

  if (!existsSync(configPath)) {
    return { ...DEFAULTS }
  }

  try {
    const raw = readFileSync(configPath, 'utf-8')
    const parsed = JSON.parse(raw)
    return {
      ...DEFAULTS,
      ...parsed,
    }
  } catch {
    return { ...DEFAULTS }
  }
}
