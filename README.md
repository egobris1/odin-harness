# Odin Harness

An open-source TypeScript agent harness for building LLM-powered agents. Provides a composable core with tool registration, MCP support, context assembly, long-term memory, sub-agents, and multi-provider LLM backends.

## Features

- **Multi-provider** — Gemini, Anthropic, and OpenAI out of the box
- **Tool system** — `defineTool()` for custom tools, `connectMCP()` for MCP servers
- **Context assembly** — pluggable context providers with budget management
- **Long-term memory** — SQLite-backed storage with semantic search and summarization
- **Sub-agents** — spawn child agents for parallel or delegated work
- **CLI included** — interactive REPL with filesystem tools for quick testing

## Install

```bash
npm install odin-harness
```

## Quick Start

```typescript
import { Agent, defineTool } from 'odin-harness'
import { GeminiProvider } from 'odin-harness/providers/gemini'

const agent = new Agent({
  provider: new GeminiProvider({ apiKey: process.env.GEMINI_API_KEY! }),
  tools: [
    defineTool({
      name: 'greet',
      description: 'Say hello',
      parameters: { name: { type: 'string' } },
      execute: async ({ name }) => `Hello, ${name}!`,
    }),
  ],
})

const session = agent.createSession()
const response = await session.send('Say hi to the world')
```

## Providers

```typescript
import { GeminiProvider } from 'odin-harness/providers/gemini'
import { AnthropicProvider } from 'odin-harness/providers/anthropic'
import { OpenAIProvider } from 'odin-harness/providers/openai'
```

## CLI

```bash
npx odin-harness
```

Starts an interactive REPL with filesystem tools pre-loaded.

## License

[MIT](LICENSE)
