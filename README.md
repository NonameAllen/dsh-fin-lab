# fin-lab

DSH 插件：A 股 / ETF / 场外基金 / 港股行情、多因子选股、双均线回测、模拟持仓与委托清单。

- 侧边栏面板：`sidebar.panellist` 注册 `fin-lab`，页面注册在 `main` 槽。
- Agent 工具：`fin_quote` / `fin_history` / `fin_screen` / `fin_analyze` / `fin_recommend` / `fin_portfolio` / `fin_watchlist` / `fin_backtest`。
- 面板数据：Host 注册 `/fin-lab/api` 前缀路由，Client 侧 `fetch` 取数。

## 目录

```
index.js            Host 入口：注册工具与 HTTP 路由
client.js           Client 入口：侧边栏图标与面板
lib/
  symbols.js        代码归一化（沪/深/北/港/场外基金）
  net.js            HTTP 客户端：代理隧道、缓存、TLS 指纹
  eastmoney.js      东财行情 / K 线 / 列表 / 场外基金
  tencent.js        腾讯行情 / 前复权 K 线
  sina.js           新浪行情 / 全市场列表
  market.js         门面：降级链 + 熔断
  indicators.js     纯函数指标
  quant.js          技术快照、评分、筛选、组合权重、回测
  portfolio.js      模拟盘撮合与盯市
  broker.js         交易通道适配器（真实下单默认关闭）
  watchlist.js      自选池
  store.js          本地 JSON 存储
  api.js            面板 HTTP 接口
  tools.js          Agent 工具定义
```

## 配置

| 环境变量 | 作用 |
| --- | --- |
| `FINLAB_PROXY` | 强制指定代理，如 `http://proxysg.huawei.com:8080`；设为 `off` 表示直连 |
| `FINLAB_TLS_PIN` | 设为 `strict` 才启用 TLS 签发者指纹固定（企业代理会动态签发证书，默认关闭） |
| `FUTU_OPEND_HOST` | 富途 OpenD 地址，用于通道可用性探测 |
| `FINLAB_EASYTRADER_CLIENT` | 同花顺下单程序 `xiadan.exe` 路径 |
| `FINLAB_ENABLE_TRADING` | 置为 `1` 才允许真实下单（v1 未实现下单调用） |

数据落盘在 `<DSH_PROFILE_DIR>/state/fin-lab/`，没有 profile 时用 `~/.dsh-fin-lab/`。

## 开发

```powershell
npm test          # 指标单元测试（node --test）
```

本地安装：DSH → 插件 → 添加插件 → 选择本目录；或 `plugin_manager` 的 `install_bundle`。
