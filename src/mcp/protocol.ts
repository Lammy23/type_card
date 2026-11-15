/**
 * The Model Context Protocol, as much of it as a server with tools needs.
 *
 * MCP has two eras and this speaks both. Clients written before the
 * 2026-07-28 revision open with an `initialize` handshake and then send bare
 * requests. Clients written for it send no handshake: every request says
 * which revision it speaks in its `_meta`, and `server/discover` tells them
 * what the server supports. A server that only knew one era would be deaf to
 * half the clients there are, so each request is answered in the era it was
 * asked in.
 *
 * Nothing here reads or writes a stream. `handle` takes one decoded JSON-RPC
 * message and gives back the reply, or null when none is owed.
 */

/** Revisions without a handshake, newest first. */
export const MODERN_VERSIONS = ['2026-07-28'] as const
/** Revisions that open with `initialize`, newest first. */
export const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const

const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion'
const CAPABILITIES_KEY = 'io.modelcontextprotocol/clientCapabilities'
const SERVER_KEY = 'io.modelcontextprotocol/serverInfo'

/** JSON-RPC's own error codes, and the one MCP adds for a revision the server does not speak. */
export const ERROR = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603, unsupportedVersion: -32022 } as const

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** What a tool hands back: words for the model, and the same as data where there is any. */
export interface ToolResult {
  text: string
  /** The result as data, for a client that wants more than words. */
  data?: Json
  /** The tool ran and has to say no: a set that does not check, a folder that is not there. The model can read why and try again. */
  failed?: boolean
}

export interface Tool {
  name: string
  title: string
  description: string
  /** JSON Schema for the arguments. */
  inputSchema: Json
  /** Whether it only reads. Clients use this to decide what to ask the person about. */
  readOnly: boolean
  run(args: Json): ToolResult | Promise<ToolResult>
}

export interface ServerInfo {
  name: string
  version: string
  /** What the server is for and how to use it, in words for the model. */
  instructions: string
  tools: readonly Tool[]
}

/** A tool's refusal that is the caller's doing: a missing argument, a name that is not a set. */
export class ToolError extends Error {}

/** Answer one message. Null means it was a notification, or not a message a reply can be addressed to. */
export async function handle(server: ServerInfo, message: unknown): Promise<Json | null> {
  if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return isObject(message) && isId(message.id) ? failure(message.id, ERROR.invalidRequest, 'Not a JSON-RPC 2.0 request') : failure(null, ERROR.invalidRequest, 'Not a JSON-RPC 2.0 request')
  }
  // A notification has no id and is never answered: `notifications/initialized`, `notifications/cancelled`.
  if (!isId(message.id)) return null
  const id = message.id
  const method = message.method
  const params = isObject(message.params) ? message.params : {}
  const meta = isObject(params._meta) ? params._meta : {}
  const identity = { name: server.name, version: server.version }

  if (method === 'initialize') {
    const asked = params.protocolVersion
    const version = (LEGACY_VERSIONS as readonly unknown[]).includes(asked) ? asked : LEGACY_VERSIONS[0]
    return success(id, { protocolVersion: version, capabilities: { tools: {} }, serverInfo: identity, instructions: server.instructions })
  }

  // A request that names its revision is a modern one, and is held to that revision's rules.
  const version = meta[VERSION_KEY]
  const modern = version !== undefined
  if (modern) {
    if (!(MODERN_VERSIONS as readonly unknown[]).includes(version)) {
      return failure(id, ERROR.unsupportedVersion, 'Unsupported protocol version', { supported: [...MODERN_VERSIONS], requested: version })
    }
    if (!isObject(meta[CAPABILITIES_KEY])) return failure(id, ERROR.invalidParams, `Every request needs _meta["${CAPABILITIES_KEY}"]`)
  }
  /** A modern result says it is complete and who it is from. A legacy one is the bare result. */
  const done = (result: Json) => success(id, modern ? { resultType: 'complete', ...result, _meta: { [SERVER_KEY]: identity } } : result)

  if (method === 'server/discover') {
    if (!modern) return failure(id, ERROR.invalidParams, `server/discover needs _meta["${VERSION_KEY}"]. Supported: ${MODERN_VERSIONS.join(', ')}`)
    return done({ supportedVersions: [...MODERN_VERSIONS], capabilities: { tools: {} }, instructions: server.instructions })
  }
  if (method === 'ping') return done({})
  if (method === 'tools/list') {
    return done({
      tools: server.tools.map((tool) => ({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: { title: tool.title, readOnlyHint: tool.readOnly, destructiveHint: false, openWorldHint: false },
      })),
    })
  }
  if (method === 'tools/call') {
    const tool = server.tools.find((candidate) => candidate.name === params.name)
    if (!tool) return failure(id, ERROR.invalidParams, `Unknown tool: ${String(params.name)}`)
    if (params.arguments !== undefined && !isObject(params.arguments)) return failure(id, ERROR.invalidParams, 'A tool\'s arguments must be an object')
    try {
      const result = await tool.run(params.arguments ?? {})
      return done({
        content: [{ type: 'text', text: result.text }],
        ...(result.data ? { structuredContent: result.data } : {}),
        isError: result.failed === true,
      })
    } catch (error) {
      // What the caller got wrong goes back as a result the model can read and act on. Anything else is the server's fault.
      if (error instanceof ToolError) return done({ content: [{ type: 'text', text: error.message }], isError: true })
      return failure(id, ERROR.internal, error instanceof Error ? error.message : String(error))
    }
  }
  return failure(id, ERROR.methodNotFound, `Method not found: ${method}`)
}

/** Answer one line of input. A line that is not JSON gets the error JSON-RPC has for that. */
export async function handleLine(server: ServerInfo, line: string): Promise<string | null> {
  if (line.trim() === '') return null
  let message: unknown
  try {
    message = JSON.parse(line)
  } catch {
    return JSON.stringify(failure(null, ERROR.parse, 'Parse error'))
  }
  const reply = await handle(server, message)
  return reply === null ? null : JSON.stringify(reply)
}

function isId(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value))
}

function success(id: string | number, result: Json): Json {
  return { jsonrpc: '2.0', id, result }
}

function failure(id: string | number | null, code: number, message: string, data?: unknown): Json {
  return { jsonrpc: '2.0', ...(id === null ? {} : { id }), error: { code, message, ...(data === undefined ? {} : { data }) } }
}
