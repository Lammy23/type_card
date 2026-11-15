import { describe, expect, it } from 'vitest'
import { ERROR, LEGACY_VERSIONS, MODERN_VERSIONS, ToolError, handle, handleLine, type ServerInfo } from './protocol.ts'

/**
 * The protocol on its own, with two toy tools. MCP has clients that open with
 * a handshake and clients that do not, and each has to be answered in kind.
 */
const server: ServerInfo = {
  name: 'test',
  version: '1.2.3',
  instructions: 'How to use it.',
  tools: [
    {
      name: 'echo',
      title: 'Echo',
      description: 'Says it back.',
      inputSchema: { type: 'object', properties: { say: { type: 'string' } }, required: ['say'] },
      readOnly: true,
      run: (args) => {
        if (typeof args.say !== 'string') throw new ToolError('Give "say".')
        return { text: args.say, data: { said: args.say } }
      },
    },
    {
      name: 'broken',
      title: 'Broken',
      description: 'Falls over.',
      inputSchema: { type: 'object' },
      readOnly: false,
      run: () => {
        throw new Error('a bug')
      },
    },
  ],
}

const MODERN = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} }
const ask = (method: string, params?: Record<string, unknown>, id: string | number = 1) => handle(server, { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })
const modern = (method: string, params: Record<string, unknown> = {}) => ask(method, { ...params, _meta: MODERN })

describe('a client that opens with a handshake', () => {
  it('is told the revision it asked for, what the server can do and how to use it', async () => {
    const reply = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '0' } })
    expect(reply).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'test', version: '1.2.3' }, instructions: 'How to use it.' },
    })
  })

  it('is offered the newest handshake revision when it asks for one the server does not know', async () => {
    const reply = await ask('initialize', { protocolVersion: '1999-01-01' })
    expect(reply?.result).toMatchObject({ protocolVersion: LEGACY_VERSIONS[0] })
  })

  it('gets bare results, as its revision has them', async () => {
    const list = await ask('tools/list')
    const tools = (list?.result as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] }).tools
    expect(tools.map((tool) => [tool.name, tool.annotations.readOnlyHint])).toEqual([['echo', true], ['broken', false]])
    expect(list?.result).not.toHaveProperty('resultType')

    const call = await ask('tools/call', { name: 'echo', arguments: { say: 'hello' } })
    expect(call?.result).toEqual({ content: [{ type: 'text', text: 'hello' }], structuredContent: { said: 'hello' }, isError: false })
    expect(await ask('ping')).toEqual({ jsonrpc: '2.0', id: 1, result: {} })
  })

  it('is not answered when it only notifies', async () => {
    expect(await handle(server, { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    expect(await handle(server, { jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } })).toBeNull()
  })
})

describe('a client that sends no handshake', () => {
  it('can ask what the server supports', async () => {
    const reply = await modern('server/discover')
    expect(reply?.result).toEqual({
      resultType: 'complete',
      supportedVersions: [...MODERN_VERSIONS],
      capabilities: { tools: {} },
      instructions: 'How to use it.',
      _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'test', version: '1.2.3' } },
    })
  })

  it('gets results marked complete, with who they are from', async () => {
    const call = await modern('tools/call', { name: 'echo', arguments: { say: 'hi' } })
    expect(call?.result).toMatchObject({ resultType: 'complete', content: [{ type: 'text', text: 'hi' }], isError: false })
    expect((call?.result as { _meta: object })._meta).toEqual({ 'io.modelcontextprotocol/serverInfo': { name: 'test', version: '1.2.3' } })
    expect((await modern('tools/list'))?.result).toMatchObject({ resultType: 'complete' })
  })

  it('is told which revisions there are when it asks in one the server does not speak', async () => {
    const reply = await ask('tools/list', { _meta: { ...MODERN, 'io.modelcontextprotocol/protocolVersion': '2030-01-01' } })
    expect(reply?.error).toEqual({ code: ERROR.unsupportedVersion, message: 'Unsupported protocol version', data: { supported: [...MODERN_VERSIONS], requested: '2030-01-01' } })
  })

  it('is refused a request that leaves out what every request must carry', async () => {
    const reply = await ask('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } })
    expect(reply?.error).toMatchObject({ code: ERROR.invalidParams })
  })

  it('probing a handshake-only server would get an error, and here gets one too if it forgets its revision', async () => {
    expect((await ask('server/discover'))?.error).toMatchObject({ code: ERROR.invalidParams })
  })
})

describe('what goes wrong', () => {
  it('a tool\'s refusal is a result the model can read, not a protocol error', async () => {
    const reply = await ask('tools/call', { name: 'echo', arguments: {} })
    expect(reply?.result).toEqual({ content: [{ type: 'text', text: 'Give "say".' }], isError: true })
  })

  it('a bug in a tool is the server\'s error', async () => {
    expect((await ask('tools/call', { name: 'broken' }))?.error).toEqual({ code: ERROR.internal, message: 'a bug' })
  })

  it('an unknown tool and arguments that are not an object are the caller\'s', async () => {
    expect((await ask('tools/call', { name: 'nope' }))?.error).toEqual({ code: ERROR.invalidParams, message: 'Unknown tool: nope' })
    expect((await ask('tools/call', { name: 'echo', arguments: 'hello' }))?.error).toMatchObject({ code: ERROR.invalidParams })
  })

  it('an unknown method says so, with the id it was asked under', async () => {
    expect(await ask('resources/list', undefined, 'abc')).toEqual({ jsonrpc: '2.0', id: 'abc', error: { code: ERROR.methodNotFound, message: 'Method not found: resources/list' } })
  })

  it('a line that is not JSON, or not a request, is answered as JSON-RPC says', async () => {
    expect(JSON.parse((await handleLine(server, '{nope'))!)).toEqual({ jsonrpc: '2.0', error: { code: ERROR.parse, message: 'Parse error' } })
    expect(JSON.parse((await handleLine(server, '{"id":4,"jsonrpc":"2.0"}'))!)).toMatchObject({ id: 4, error: { code: ERROR.invalidRequest } })
    expect(await handleLine(server, '   ')).toBeNull()
  })

  it('every reply is one line', async () => {
    const reply = await handleLine(server, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo', arguments: { say: 'two\nlines' } } }))
    expect(reply).not.toContain('\n')
  })
})
