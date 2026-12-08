// 用最小桩验证 client.js：factory/apply 注册正确，且组件能无异常渲染一次。
const registrations = []
const reactStub = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Fragment: 'Fragment',
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
}
globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      console.log('module id:', id)
      const mod = factory(() => reactStub)
      const ctx = {
        slots: {
          inject(key, cb) {
            cb()
            return () => {}
          },
          register(options, component) {
            registrations.push({ options, component })
            console.log('register:', JSON.stringify({ name: options.name, key: options.key ?? options.id, order: options.order, label: options.label }))
            return {}
          },
        },
      }
      mod.apply(ctx)
    },
  },
}

await import('../client.js')
console.log('total registrations:', registrations.length)

const originalError = console.error
let renderErrors = 0
for (const { options, component } of registrations) {
  try {
    component({ size: 20, active: true })
    console.log('render ok:', options.key ?? options.id)
  } catch (error) {
    renderErrors += 1
    console.error = originalError
    console.error('render failed:', options.key ?? options.id, '->', error.message)
  }
}
process.exitCode = renderErrors === 0 && registrations.length === 2 ? 0 : 1
