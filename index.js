// 百炼花费：Host 侧账本与只读查询接口。
import { createMeter } from './lib/meter.js'

const ROUTE = '/api/bailian-meter/stats'

export const name = 'dsh-bailian-meter'

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

export function apply(ctx) {
  const meter = createMeter()

  ctx.effect(
    () =>
      ctx.on('session/event', (session, event) => {
        try {
          meter.observe(session, event)
        } catch {
          // 单条事件异常不能让整个会话的事件流中断。
        }
      }),
    'bailian-meter: live usage',
  )

  ctx.inject(['webServer'], (sub) => {
    const webServer = sub.webServer
    if (!webServer) return

    sub.effect(
      () =>
        webServer.register({
          kind: 'exact',
          path: ROUTE,
          handler(req, res) {
            if (req.method !== 'GET') {
              res.setHeader('allow', 'GET')
              sendJson(res, 405, { error: 'method not allowed' })
              return
            }

            let force = false
            try {
              const url = new URL(req.url || ROUTE, 'http://localhost')
              force = url.searchParams.get('refresh') === '1'
            } catch {
              // 查询参数解析失败时按普通读取处理。
            }

            try {
              sendJson(res, 200, meter.stats({ force }))
            } catch (err) {
              sendJson(res, 500, { error: String((err && err.message) || err) })
            }
          },
        }),
      'bailian-meter: stats route',
    )
  })
}