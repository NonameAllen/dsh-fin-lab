# fin-lab（金融实验室）

一个 DeepSeek Harness（DSH）插件：A 股 / ETF / 场外基金 / 港股 行情、多因子选股、双均线回测、模拟持仓与委托清单。

- 零 npm 依赖：Host 侧手写 HTTP 客户端（含企业代理 CONNECT 隧道），Client 侧单文件 React。
- 侧边栏面板 + 8 个 Agent 工具，两边共用同一套业务代码。
- 真实下单**默认关闭**，只做模拟盘与委托清单。

## 功能

- **行情**：现价、涨跌幅、成交额、换手率、PE/PB、市值、主力净流入。
- **技术面**：250 日 K 线，MA5/20/60、RSI14、ATR、年化波动率、20/60 日动量、距 60 日高点回撤、量能倍数。
- **1 周评分模型（自研）**：先判形态（突破跟随 / 超跌反弹），再给「质量分」（趋势、动量质量、量能、区间位置、波动、流动性、估值、消息面，按形态加权）+「择时分」，并用该股历史上同类信号之后的 5 日收益给出胜率与分布。没有形态的票只进观察池。
- **筛选**：动量强势 / 低估值 / 交投活跃 / 主力流入 / 60 日强势 / ETF / 港股；门槛支持最小成交额、PE 上限、换手率。
- **回测**：双均线，输出累计/年化收益、最大回撤、夏普、交易次数、胜率。
- **模拟盘**：按最新价撮合，计佣金（万 2.5，最低 5 元）、印花税（卖出千 0.5）、过户费；持仓盯市、盈亏统计、委托清单导出。

## 在一台新机器上安装

前置：那台机器已装好 DSH（Desktop 或 `dsh web`），并且能打开「插件」页面。

```powershell
git clone https://github.com/NonameAllen/dsh-fin-lab.git
```

然后二选一：

1. **图形界面**：DSH → 插件 → 添加插件 → 选择克隆下来的目录（含 `package.json` 的那一层）。装完会自动启用，侧边栏出现蜡烛图图标。
2. **命令行**：`dsh plugin install <克隆目录的绝对路径>`。
3. **让 DSH 里的 agent 装**：直接说「把 `<路径>` 这个本地插件装进 DSH」，它有 `plugin_manager` 的 `install_bundle`。

装完如果侧边栏没出现图标，重启一次 DSH；已打开的窗口按 `Ctrl+R` 重载。

### 迁移已有自选与模拟盘

数据落在 `<DSH_PROFILE_DIR>/state/fin-lab/`（没有 profile 时是 `~/.dsh-fin-lab/`），里面是 `watchlist.json`、`portfolio.json`。把这几个文件复制到新机器同一位置即可。

## 配置

| 环境变量 | 作用 |
| --- | --- |
| `FINLAB_PROXY` | 强制指定代理，如 `http://proxysg.huawei.com:8080`；设为 `off` 表示直连。不设时 Windows 自动读系统代理，macOS/Linux 读 `HTTPS_PROXY`/`HTTP_PROXY` |
| `FINLAB_TLS_PIN` | 设为 `strict` 才启用 TLS 签发者指纹固定（企业代理会动态签发证书，默认关闭） |
| `FUTU_OPEND_HOST` | 富途 OpenD 地址，仅用于通道可用性探测 |
| `FINLAB_EASYTRADER_CLIENT` | 同花顺下单程序 `xiadan.exe` 路径，仅用于探测 |
| `FINLAB_ENABLE_TRADING` | 置为 `1` 才允许真实下单（当前版本未实现下单调用） |

> 环境变量要在**启动 DSH 的那个进程**里可见：先设变量再启动 DSH，而不是在插件里设。

## 使用

- 侧边栏点蜡烛图图标 →「金融实验室」面板：大盘 / 自选 / 选股 / 模拟持仓。
- 对话里直接用工具，例如「看看茅台最近的技术面」「找三只成交额过亿的低估值票」「用 20 日线回测 510300」。

| 工具 | 用途 |
| --- | --- |
| `fin_quote` | 批量实时行情 |
| `fin_history` | K 线明细 + 技术快照 |
| `fin_screen` | 预设筛选 + 同页快评 |
| `fin_analyze` | 单标的深度分析（评分 + 相对大盘） |
| `fin_recommend` | 风险分档候选 + 仓位建议 |
| `fin_portfolio` | 模拟盘：查看/买卖/重置/入金/委托清单 |
| `fin_watchlist` | 自选池增删查 |
| `fin_backtest` | 双均线回测 |

## Agent 技能：fin-lab-operator

`skills/fin-lab-operator/SKILL.md` 是给模型的操作手册，规定每次收盘要做五件事：取数 → 报盈亏 → 定下一步 → 写今天学到的东西 → 提一条新规则。

**规则门槛**：新规则只能先写进 `docs/RULES-PROPOSALS.md` 并标 `pending`，在回复里请你确认；你明确同意后才写进 `docs/ACCOUNT.md` 生效。模型不能自己批准，也不能"先按新规则试一下"。

安装到 DSH（技能目录按 profile 隔离，默认在 `<DSH_HOME>/skills/`）：

```powershell
# 开发时用联接，改仓库里的文件即时生效
New-Item -ItemType Junction -Path "$env:DSH_HOME\skills\fin-lab-operator" -Target "D:\金融小工具\skills\fin-lab-operator"
```

新机器上也可以直接复制目录。装完在会话里能看到 `fin-lab-operator` 这个技能，定时任务和手动复盘都会引用它。

## 数据源与降级

东方财富 → 腾讯 → 新浪 三级降级；单源连续失败 2 次熔断 60 秒。行情缓存 5 秒、K 线 60 秒、列表 20 秒，并做并发去重。

东财 `clist` 对部分 `fid` 排序不生效，因此筛选是「稳定字段取池 + 本地按口径重排」，保证「低估值」真的按 PE 升序。

## 目录结构

```
index.js            Host 入口：注册工具与 HTTP 路由
client.js           Client 入口：侧边栏图标与面板
lib/
  symbols.js        代码归一化（沪/深/北/港/场外基金）
  net.js            HTTP 客户端：代理隧道、缓存、超时重试
  eastmoney.js      东财行情 / K 线 / 列表 / 场外基金
  tencent.js        腾讯行情 / 前复权 K 线
  sina.js           新浪行情 / 全市场列表（分页）
  market.js         门面：降级链 + 熔断
  indicators.js     纯函数指标
  quant.js          技术快照、评分、筛选、组合权重、回测
  portfolio.js      模拟盘撮合与盯市
  broker.js         交易通道适配器（真实下单默认关闭）
  watchlist.js      自选池
  store.js          本地 JSON 存储
  api.js            面板 HTTP 接口
  tools.js          Agent 工具定义
docs/               DETAIL（插件详情页）、DESIGN（设计取舍）、ACCOUNT（账户规则）、RULES-PROPOSALS（规则提案）
scripts/            本地验证脚本与盘中触发器
skills/             Agent 技能 fin-lab-operator（收盘复盘与规则提案）
test/               单元测试
```

## 开发与验证

```powershell
node --test                        # 指标单元测试
node scripts/api-harness.mjs       # 用假 req/res 直跑 HTTP 接口
node scripts/client-smoke.mjs      # 桩 React 验证客户端注册与渲染
```

## 限制

- 真实下单未启用。A 股散户没有公开通用下单 API，可行路径是券商量化终端（miniQMT/Ptrade/XTP）、港美股 OpenAPI（富途 OpenD、老虎、IBKR）或客户端 GUI 自动化（easytrader），都需要本人授权并承担资金与合规风险。
- 数据来自公开接口，可能延迟、缺失或变更；节假日与停牌时显示上一交易日。
- 评分是规则化指标组合，不含财报、公告、舆情的语义判断，不构成投资建议。
- 场外基金只有净值序列，没有盘中估值。
