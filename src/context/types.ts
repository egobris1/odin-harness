export interface ContextProviderResult {
  label: string
  content: string
}

export interface ContextProviderRegistration {
  name: string
  handler: (input: string, scope: string) => Promise<ContextProviderResult>
}

export interface ContextBudget {
  totalTokens: number
  reservedResponseTokens: number
  contextProviderBudget: number
  memoryBudget: number
}
