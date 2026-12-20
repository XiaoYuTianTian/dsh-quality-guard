import { startScriptedMock } from './mock-llm.mjs'

const BAD = 'def run(a, b, c, d, e, f):\n    return a\n'
const GOOD = 'def run(a, b, c, d, e):\n    return a\n'

let wroteBad = false
let repaired = false
const mock = await startScriptedMock({
  port: 8765,
  next(body) {
    const text = JSON.stringify(body)
    if (!wroteBad) {
      wroteBad = true
      return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: BAD } }
    }
    if (!repaired && text.includes('参数个数')) {
      repaired = true
      return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: GOOD } }
    }
    return { type: 'text', text: '质量护栏验收完成：违规函数已修复。' }
  },
})

console.log(JSON.stringify({ ready: true, baseURL: mock.baseURL, port: mock.port }))
