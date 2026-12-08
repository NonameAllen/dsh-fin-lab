/**
 * Host 半边：注册 Agent 工具与面板 HTTP 接口。
 * 渲染在 client.js，数据经由 /fin-lab/api 提供。
 */
import { createApiHandler } from './lib/api.js'
import { writeRuntimeProbe } from './lib/store.js'
import { registerTools } from './lib/tools.js'

export function apply(ctx) {
  // 记录实际使用的数据目录，便于排查「面板与脚本数据不一致」的问题
  writeRuntimeProbe()

  const tools = ctx.get('tools')
  if (tools) {
    ctx.effect(() => {
      const disposers = registerTools(tools)
      return () => {
        for (const dispose of disposers) {
          try {
            dispose()
          } catch {
            /* 已被上层清理 */
          }
        }
      }
    })
  }

  const webServer = ctx.get('webServer')
  if (webServer) {
    ctx.effect(() =>
      webServer.register({
        kind: 'prefix',
        path: '/fin-lab/api',
        handler: createApiHandler(),
        auth: 'anonymous',
      }),
    )
  }
}
