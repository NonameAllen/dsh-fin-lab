/**
 * 券商/交易通道适配器。
 *
 * 真实下单不在 v1 范围内：A 股散户没有公开通用下单 API，可行路径只有
 *   1) 券商客户端 GUI 自动化（easytrader / 同花顺下单程序）——InStock 采用的方式；
 *   2) 券商量化接口（miniQMT / Ptrade / XTP），需券商开通权限；
 *   3) 港美股 OpenAPI（富途 OpenD、老虎、IBKR、长桥）。
 * 三者都需要用户显式配置并承担真实资金风险，因此这里只定义接口与可用性探测，
 * 默认走 manual（只生成委托单）。
 */

class BrokerAdapter {
  constructor(id, label, description) {
    this.id = id
    this.label = label
    this.description = description
    this.trading = false
  }

  availability() {
    return { id: this.id, label: this.label, available: false, trading: false, reason: '未实现' }
  }

  async placeOrder() {
    throw new Error(`${this.label} 通道未启用，当前仅支持模拟盘与委托单生成`)
  }
}

const manual = new BrokerAdapter(
  'manual',
  '手工委托单',
  '生成可照抄的买卖清单，由你在券商 App 中手工下单，插件不接触资金。',
)
manual.availability = () => ({
  id: 'manual',
  label: '手工委托单',
  available: true,
  trading: false,
  reason: '只生成清单，不代下单',
})

const easytrader = new BrokerAdapter(
  'easytrader',
  'easytrader（同花顺客户端自动化）',
  '需要本机安装同花顺下单客户端 xiadan.exe 与 Python easytrader；属于 GUI 自动化，存在券商风控与合规风险。',
)
easytrader.availability = () => {
  const configured = Boolean(process.env.FINLAB_EASYTRADER_CLIENT)
  return {
    id: 'easytrader',
    label: easytrader.label,
    available: configured,
    trading: configured && process.env.FINLAB_ENABLE_TRADING === '1',
    reason: configured
      ? '已配置客户端路径；写入下单前需显式设置 FINLAB_ENABLE_TRADING=1'
      : '未配置 FINLAB_EASYTRADER_CLIENT（xiadan.exe 路径）',
  }
}

const futu = new BrokerAdapter(
  'futu',
  '富途 OpenD',
  '需要本机运行富途 OpenD 网关并有富途账户；支持港美股与 A 股通，有官方 OpenAPI。',
)
futu.availability = () => {
  const host = process.env.FUTU_OPEND_HOST
  return {
    id: 'futu',
    label: futu.label,
    available: Boolean(host),
    trading: Boolean(host) && process.env.FINLAB_ENABLE_TRADING === '1',
    reason: host ? 'OpenD 地址已配置' : '未配置 FUTU_OPEND_HOST（如 127.0.0.1:11111）',
  }
}

const qmt = new BrokerAdapter(
  'qmt',
  '券商量化终端（miniQMT/XtQuant）',
  '需要券商开通量化权限并提供 QMT 客户端环境，通常只在券商指定机器可用。',
)
qmt.availability = () => ({
  id: 'qmt',
  label: qmt.label,
  available: Boolean(process.env.FINLAB_QMT_PATH),
  trading: false,
  reason: process.env.FINLAB_QMT_PATH ? '已配置路径，但 v1 未实现下单调用' : '未配置 FINLAB_QMT_PATH',
})

export const brokers = { manual, easytrader, futu, qmt }

export function listBrokers() {
  return Object.values(brokers).map((b) => b.availability())
}

export function getBroker(id = 'manual') {
  return brokers[id] ?? manual
}
