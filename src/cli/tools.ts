import { z } from 'zod'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'fs'
import { execSync } from 'child_process'
import { join, resolve } from 'path'
import { defineTool } from '../tools/define-tool.js'
import type { ToolRegistration } from '../tools/types.js'

export function createCliTools(): ToolRegistration[] {
  const readFile = defineTool({
    name: 'read_file',
    description: 'Read the contents of a file at the given path',
    schema: z.object({
      path: z.string().describe('Absolute or relative file path'),
    }),
    handler: async (args) => {
      const filePath = resolve(args.path as string)
      return readFileSync(filePath, 'utf-8')
    },
  })

  const writeFile = defineTool({
    name: 'write_file',
    description: 'Write content to a file at the given path',
    schema: z.object({
      path: z.string().describe('Absolute or relative file path'),
      content: z.string().describe('Content to write'),
    }),
    handler: async (args) => {
      const filePath = resolve(args.path as string)
      writeFileSync(filePath, args.content as string, 'utf-8')
      return { success: true, path: filePath }
    },
  })

  const glob = defineTool({
    name: 'glob',
    description: 'List files matching a glob pattern in a directory',
    schema: z.object({
      dir: z.string().describe('Directory to search').default('.'),
      pattern: z.string().describe('Pattern to match (e.g., "*.ts")').optional(),
    }),
    handler: async (args) => {
      const dir = resolve(args.dir as string)
      const entries = listDir(dir, args.pattern as string | undefined)
      return entries
    },
  })

  const grep = defineTool({
    name: 'grep',
    description: 'Search for a pattern in files',
    schema: z.object({
      pattern: z.string().describe('Regular expression pattern to search for'),
      path: z.string().describe('File or directory to search in').default('.'),
    }),
    handler: async (args) => {
      const searchPath = resolve(args.path as string)
      try {
        const result = execSync(
          `grep -rn "${(args.pattern as string).replace(/"/g, '\\"')}" "${searchPath}"`,
          { encoding: 'utf-8', maxBuffer: 1024 * 1024 }
        )
        return result.trim()
      } catch {
        return 'No matches found'
      }
    },
  })

  const bash = defineTool({
    name: 'bash',
    description: 'Execute a shell command and return its output',
    schema: z.object({
      command: z.string().describe('Shell command to execute'),
      cwd: z.string().describe('Working directory').optional(),
    }),
    handler: async (args) => {
      try {
        const result = execSync(args.command as string, {
          encoding: 'utf-8',
          cwd: args.cwd as string | undefined,
          maxBuffer: 1024 * 1024 * 10,
          timeout: 120000,
        })
        return result
      } catch (err: any) {
        return { error: err.message, stderr: err.stderr ?? '', stdout: err.stdout ?? '' }
      }
    },
  })

  return [readFile, writeFile, glob, grep, bash]
}

function listDir(dir: string, pattern?: string): string[] {
  const results: string[] = []
  try {
    const entries = readdirSync(dir)
    for (const entry of entries) {
      const fullPath = join(dir, entry)
      try {
        const stat = statSync(fullPath)
        if (stat.isDirectory()) {
          results.push(entry + '/')
        } else {
          if (!pattern || new RegExp(pattern.replace(/\*/g, '.*')).test(entry)) {
            results.push(entry)
          }
        }
      } catch {
        // Skip inaccessible entries
      }
    }
  } catch {
    // Skip inaccessible directories
  }
  return results
}
