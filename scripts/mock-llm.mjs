import http from 'node:http'

function sse(res, payload) {
  const event = typeof payload === 'string' ? '' : `event: ${payload.type}\n`
  res.write(`${event}data: ${typeof payload === 'string' ? payload : JSON.stringify(payload)}\n\n`)
}

function startMessage(res) {
  sse(res, {
    type: 'message_start',
    message: {
      id: 'mock-message',
      type: 'message',
      role: 'assistant',
      model: 'mock-model',
      content: [],
      usage: { input_tokens: 3, output_tokens: 0 },
    },
  })
}

function finishText(res, text) {
  startMessage(res)
  sse(res, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
  sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })
  sse(res, { type: 'content_block_stop', index: 0 })
  sse(res, { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: text.length } })
  sse(res, { type: 'message_stop' })
  res.end()
}

function finishTool(res, name, args, id) {
  const raw = JSON.stringify(args)
  startMessage(res)
  sse(res, {
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'tool_use', id, name, input: {} },
  })
  sse(res, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: raw } })
  sse(res, { type: 'content_block_stop', index: 0 })
  sse(res, { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 8 } })
  sse(res, { type: 'message_stop' })
  res.end()
}

function bodyText(body) {
  return JSON.stringify(body)
}

export function startScriptedMock(options) {
  const requests = []
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url?.endsWith('/v1/messages')) {
      res.writeHead(404)
      res.end()
      return
    }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    requests.push(body)
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    })
    const action = await options.next(body, requests.length)
    if (action.type === 'tool') finishTool(res, action.name, action.arguments, action.id ?? `mock-call-${requests.length}`)
    else finishText(res, action.text ?? 'done')
  })
  return new Promise((resolve) => {
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      const address = server.address()
      resolve({
        port: address.port,
        baseURL: `http://127.0.0.1:${address.port}`,
        requests,
        bodyText,
        close: () => new Promise((done, fail) => server.close(err => err ? fail(err) : done())),
      })
    })
  })
}

if (import.meta.url === `file://${process.argv[1].replaceAll('\\', '/')}` || process.argv[1]?.endsWith('mock-llm.mjs')) {
  const port = Number(process.env.MOCK_LLM_PORT ?? 8000)
  const mock = await startScriptedMock({
    port,
    next() {
      return { type: 'text', text: 'mock ready' }
    },
  })
  console.log(JSON.stringify({ ready: true, baseURL: `${mock.baseURL}/v1` }))
}
