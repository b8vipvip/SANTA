# SANTA — 现代平行世界开放式生活模拟游戏

> 原创虚构国家、全球政治经济模拟、五座首发可玩城市、成年角色自由生活；首期仅 Android。

## 首发五城

| 城市 | 世界区域 | 产业方向 |
|---|---|---|
| 广府 | 东陆 | 金融、制造、科技、商业、物流 |
| 岚港 | 北岬洲 | 金融、科技、传媒、专业服务 |
| 维斯塔 | 西陆 | 工程、设计、教育、医药、文化 |
| 新棕榈 | 群岛洲 | 港口、贸易、旅游、酒店、服务业 |
| 南星城 | 南陆 | 农业、矿业、能源、食品加工、贸易 |

五城属于同一个全球世界。玩家可从 18–75 岁成年角色开始，选择出生城市，通过学习、技能、证书、工作、工资或创业发展。

## 当前已提交的开发基础

- 全球初始目录：24 个虚构国家、72 个一级地区、24 个城市节点、24 种货币。
- 政治经济：24 个中央银行、24 个财政账户、72 个政党、48 个政治联盟、24 位国家领导人和 24 个选举周期。
- 全球模拟：商品供需、8 条贸易流、关税、运输、汇率、货币政策、财政债务和政府信心的确定性更新。
- 全球地图：126 个示意地图要素，使用 GeoJSON-compatible Feature 几何结构；坐标是虚构世界抽象网格，不是现实地理边界。
- 五城灰盒：每城 36 个道路节点、60 条道路段、16 个建筑地块和 8 个功能 POI。
- 成年生活：课程报名/学习、考试评分、证书、岗位资格、招聘名额、有限工资储备和工资结算。
- 创业：经营许可、启动资金、库存、销售、补货和现金流。
- Android 客户端：Unity 6.3 LTS + URP 项目骨架、出生地 API 客户端、五城灰盒场景生成器和 Android AAB 构建配置。
- GIS：已实现授权门槛、WGS84→UTM、本地米制 GeoJSON 导入工具。
- API/数据库：已实现账户注册、登录、session 轮换、角色/企业账户隔离；配置 DATABASE_URL 后 HTTP API 使用 PostgreSQL repository，内存模式仅限 loopback。
- 世界调度：独立 PostgreSQL world worker 已接入；支持快照恢复、SHA-256 校验、fenced lease、确定性事件和 tick compare-and-swap。

**重要边界：** 当前五城地图是程序化灰盒，不是最终美术或真实 GIS；广府真实数据尚未导入。Unity 场景生成工具尚未在真实 Unity Editor/Android 设备上执行。配置 PostgreSQL 后账户/角色/企业和全球 world tick 可持久化；但实时多人同步、备份恢复演练、监控压测和安全审计未完成，不可作为正式多人服务公开运营。

## 技术路线

- Android 客户端：Unity 6.3 LTS、URP、C#、IL2CPP、ARM64、Vulkan 优先并保留 OpenGL ES 回退。
- 服务端：Node.js 26 LTS ESM 模块化单体。
- 持久化目标：PostgreSQL；缓存/队列目标：Redis；地图资源：对象存储 + CDN。
- 世界核心：确定性、可重放、可审计的规则模拟。

## 仓库结构

```
apps/world-api/                 # 开发阶段 HTTP API 原型
packages/world-core/            # 全球世界、角色、教育、就业、金融和商业规则
data/world/v1/                  # 全球国家、货币、市场、地图和五城灰盒数据
client-unity/                   # Android Unity 客户端项目
tools/gis/                      # 授权 GeoJSON 导入和坐标转换
storage/postgres/                # PostgreSQL schema 和 repository
docs/                            # 产品、技术、验收与 ADR
```

## 本地运行

需要 Node.js 26 LTS。

```bash
npm test
npm run validate:seed
npm run start:api
# in a second terminal, with DATABASE_URL configured:
npm run start:world-worker
npm run import:city-geojson -- --input ./source.geojson --manifest ./source-manifest.json --output ./build/city-local.geojson
```

PostgreSQL 本地环境：

```bash
docker compose -f deploy/docker-compose.dev.yml up -d
npm install
npm run db:migrate
```

开发 API 默认监听 127.0.0.1:8080。未设置 DATABASE_URL 时仅启用 loopback 内存模式；配置 DATABASE_URL 后自动执行迁移，使用 PostgreSQL 保存账户、session、角色、钱包、企业和全球 world snapshot。独立 world worker 负责推进 world_tick；请在第二个终端运行 `npm run start:world-worker`。

## 规范文档

| 文档 | 内容 |
|---|---|
| [00 核心产品总纲](docs/00-core-product-charter.md) | 最高层规则和永久数据 |
| [01 产品需求](docs/01-product-requirements.md) | 玩家流程、世界和社会生活 |
| [02 技术架构](docs/02-technical-architecture.md) | 服务边界、模拟和持久化 |
| [03 路线图](docs/03-roadmap-and-acceptance.md) | 阶段交付和验收 |
| [04 数据模型](docs/04-data-model-and-api-contracts.md) | 实体、状态和 API |
| [05 金融体系](docs/05-in-game-financial-system.md) | 钱包、账本、市场、银行和财政 |
| [06 世界设定](docs/06-modern-parallel-world-setting.md) | 虚构身份和事件 |
| [07 广府垂直切片](docs/07-guangfu-city-vertical-slice.md) | 广府地图授权和旗舰城市切片 |
| [08 全球世界模拟](docs/08-global-world-simulation.md) | 国家、宏观经济、政治和贸易 |
| [09 Android 客户端与运维](docs/09-android-client-and-operations.md) | Android 设备、包体、内存和服务器预算 |
| [10 五城与成年生活系统](docs/10-five-city-and-adult-life.md) | 出生地、教育、就业和创业 |
| [11 地理数据导入](docs/11-geospatial-import-pipeline.md) | 真实 GIS 授权、GeoJSON 导入和 UTM |
| [12 PostgreSQL 持久化](docs/12-postgres-persistence.md) | 数据库 schema、账本和 repository |
| [ADR 目录](docs/adr/) | 技术和产品决策记录 |

## 永久规则

1. 原创现代平行世界，不复刻其他游戏受保护内容。
2. 全球基础状态从第一天存在，五城共享同一世界经济和政治状态。
3. 多人世界由服务端权威推进；单机存档与多人隔离。
4. 账户最多 5 个角色；角色年龄创建后永久固定。
5. 首期仅开发 Android 客户端。
6. AI 不直接写入权威资金、考试、证书、就业资格、政策或世界状态。
7. 地图和素材必须有商业使用许可；无许可的真实地图数据不得进入发行包。
