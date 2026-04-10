import {
  GoogleGenerativeAI,
  type Content,
  type Part,
  type FunctionDeclaration,
  type FunctionCallingMode,
  type GenerateContentResult,
  SchemaType,
} from '@google/generative-ai'
import type { LLMProvider, StreamChunk } from './types.js'
import type { Message, ContentPart } from '../core/types.js'
import type { ToolDef } from '../tools/types.js'

export interface GeminiProviderConfig {
  apiKey: string
  model: string
}

export class GeminiProvider implements LLMProvider {
  private client: GoogleGenerativeAI
  private modelName: string

  constructor(config: GeminiProviderConfig) {
    this.client = new GoogleGenerativeAI(config.apiKey)
    this.modelName = config.model
  }

  async chat(messages: Message[], tools?: ToolDef[]): Promise<Message> {
    const model = this.client.getGenerativeModel({
      model: this.modelName,
      ...(tools?.length ? { tools: [{ functionDeclarations: tools.map(toFunctionDeclaration) }] } : {}),
    })

    const { systemInstruction, contents } = toGeminiMessages(messages)
    const result = await model.generateContent({
      contents,
      ...(systemInstruction ? { systemInstruction } : {}),
    })

    return fromGeminiResponse(result)
  }

  async *stream(messages: Message[], tools?: ToolDef[]): AsyncIterable<StreamChunk> {
    const model = this.client.getGenerativeModel({
      model: this.modelName,
      ...(tools?.length ? { tools: [{ functionDeclarations: tools.map(toFunctionDeclaration) }] } : {}),
    })

    const { systemInstruction, contents } = toGeminiMessages(messages)
    const result = await model.generateContentStream({
      contents,
      ...(systemInstruction ? { systemInstruction } : {}),
    })

    let fullText = ''
    let tokensIn = 0
    let tokensOut = 0

    for await (const chunk of result.stream) {
      const candidate = chunk.candidates?.[0]
      if (!candidate?.content?.parts) continue

      for (const part of candidate.content.parts) {
        if (part.text) {
          fullText += part.text
          yield { type: 'text', text: part.text }
        }
        if (part.functionCall) {
          yield {
            type: 'tool_call',
            id: `call_${Date.now()}_${part.functionCall.name}`,
            name: part.functionCall.name,
            args: (part.functionCall.args as Record<string, unknown>) ?? {},
          }
        }
      }

      if (chunk.usageMetadata) {
        tokensIn = chunk.usageMetadata.promptTokenCount ?? 0
        tokensOut = chunk.usageMetadata.candidatesTokenCount ?? 0
      }
    }

    yield { type: 'done', usage: { tokensIn, tokensOut } }
  }

  async countTokens(messages: Message[]): Promise<number> {
    if (messages.length === 0) return 0
    const model = this.client.getGenerativeModel({ model: this.modelName })
    const { systemInstruction, contents } = toGeminiMessages(messages)
    // If all messages are system messages, contents will be empty — estimate from text length
    if (contents.length === 0) {
      const text = messages.map(m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join('\n')
      return Math.ceil(text.length / 4)
    }
    const result = await model.countTokens({ contents })
    return result.totalTokens
  }
}

function toGeminiMessages(messages: Message[]): { systemInstruction?: string; contents: Content[] } {
  let systemInstruction: string | undefined
  const contents: Content[] = []

  for (const msg of messages) {
    if (msg.role === 'system') {
      systemInstruction = typeof msg.content === 'string'
        ? msg.content
        : msg.content.filter((p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text')
          .map((p) => p.text).join('\n')
      continue
    }

    const role = msg.role === 'assistant' ? 'model' : msg.role === 'tool' ? 'function' : 'user'

    if (msg.role === 'tool' && msg.toolCallId) {
      contents.push({
        role: 'function',
        parts: [{
          functionResponse: {
            name: msg.name ?? 'unknown',
            response: { result: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content) },
          },
        }],
      })
      continue
    }

    if (msg.toolCalls?.length) {
      contents.push({
        role: 'model',
        parts: msg.toolCalls.map((tc) => ({
          functionCall: { name: tc.name, args: tc.args },
        })),
      })
      continue
    }

    const parts: Part[] = []
    if (typeof msg.content === 'string') {
      parts.push({ text: msg.content })
    } else {
      for (const part of msg.content) {
        if (part.type === 'text') {
          parts.push({ text: part.text })
        } else if (part.type === 'image') {
          parts.push({
            inlineData: { mimeType: part.mimeType, data: part.data },
          })
        }
      }
    }

    contents.push({ role, parts })
  }

  return { systemInstruction, contents }
}

function stripUnsupportedKeys(obj: any): any {
  if (Array.isArray(obj)) return obj.map(stripUnsupportedKeys)
  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, any> = {}
    for (const [key, value] of Object.entries(obj)) {
      if (key === 'additionalProperties' || key === '$schema') continue
      result[key] = stripUnsupportedKeys(value)
    }
    return result
  }
  return obj
}

function toFunctionDeclaration(tool: ToolDef): FunctionDeclaration {
  const cleaned = stripUnsupportedKeys(tool.parameters)
  return {
    name: tool.name,
    description: tool.description,
    parameters: cleaned as any,
  }
}

function fromGeminiResponse(result: GenerateContentResult): Message {
  const candidate = result.response.candidates?.[0]
  if (!candidate?.content?.parts) {
    return { role: 'assistant', content: '' }
  }

  const toolCalls = candidate.content.parts
    .filter((p: any) => p.functionCall)
    .map((p: any) => ({
      id: `call_${Date.now()}_${p.functionCall.name}`,
      name: p.functionCall.name,
      args: p.functionCall.args ?? {},
    }))

  if (toolCalls.length > 0) {
    return { role: 'assistant', content: '', toolCalls }
  }

  const text = candidate.content.parts
    .filter((p: any) => p.text)
    .map((p: any) => p.text)
    .join('')

  return { role: 'assistant', content: text }
}
