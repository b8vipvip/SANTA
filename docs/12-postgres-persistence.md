# 12 — PostgreSQL 持久化与账户数据边界

- 状态：账户/角色/企业 API 与全球模拟 Worker 已接入 PostgreSQL 基础；生产运营验收待完成
- 版本：1.2

## 1. 当前边界

API 已实现账户注册、登录、session token 刷新轮换、登出和账户身份校验。每个角色和企业请求都从认证 session 获取 account_id，不能由客户端自行指定。配置 `DATABASE_URL` 后 API 启动时自动执行迁移并使用 PostgreSQL repository；未配置数据库时仅允许绑定 loopback 的内存开发模式。

角色、钱包和企业在 PostgreSQL 模式下可跨进程重启持久化。玩家在线位置使用短租约，不作为永久角色资产；位置心跳只更新当前状态，进入/离开记录单独追加。独立 world worker 现在通过带 fencing token 的租约推进全球模拟：tick 0 初始化、从最近快照恢复、确定性推进 tick、同事务追加事件并 compare-and-swap 保存下一快照。API 启动时加载最近快照，并定期刷新世界读模型。

这已经完成基础持久化执行闭环，但不代表生产多人世界已准备就绪。实时玩家状态同步、数据库备份恢复演练、监控告警、横向扩容压测和安全审计仍未完成，health endpoint 继续返回 `productionReady=false`。

## 2. 本地启动

```bash
docker compose -f deploy/docker-compose.dev.yml up -d
npm install
npm run db:migrate
DATABASE_URL=postgres://santa:password@127.0.0.1:5432/santa npm run start:api
# 第二个终端启动独立世界模拟 Worker
DATABASE_URL=postgres://santa:password@127.0.0.1:5432/santa npm run start:world-worker
npm test
```

PostgreSQL 用于账户、session、角色、钱包、企业、账本和世界快照；Redis 预留给会话缓存、热点状态和任务队列，尚未接入业务路径。

## 3. Schema

- accounts / account_sessions：账户密码哈希和仅存 hash 的 opaque session token。
- characters：角色槽位 1–5、年龄 18–75、出生地、当前所在地和 JSONB 权威状态。
- wallet_accounts / wallet_ledger：本地货币余额和只追加账本。
- course_enrollments / certificate_credentials：学习和证书记录；课程可保留多次报名历史，每次报名使用独立 enrollment_id。
- employment_contracts：工作合同。
- businesses / business_ledger：企业状态和经营账本。
- world_snapshots / world_events / world_leases：全球模拟检查点、不可变事件和带 fencing token 的单写者租约。
- idempotency_records：经济命令的请求哈希和响应。
- city_resource_manifests：地图资源版本、哈希和来源许可证凭证。

角色槽位由数据库唯一约束限制为每账户最多五个。钱包、企业和世界事件账本禁止 UPDATE/DELETE；纠错必须追加冲正记录。

## 4. API 与 Repository

`storage/postgres/repository.js` 提供连接/迁移、账户和 session、世界快照/事件、tick-zero 快照初始化、账户隔离角色读写、角色事务命令、钱包余额变动、企业原子创建和企业命令。规范化职业投影在角色命令事务内同步；每次角色命令会清理已从权威角色状态删除的孤立投影，并提供投影审计和重建接口。课程报名历史、证书重新签发和劳动合同重签使用独立 ID。绕过租约的直接快照写入、独立事件写入已禁用。

`apps/world-api/src/server.js` 已实现：
- `POST /v1/auth/register`、`/login`、`/refresh`、`/logout` 和 `GET /v1/auth/me`。
- 密码使用 Node scrypt 哈希；bearer session token 使用随机 opaque token，数据库只保存 SHA-256 hash。
- Refresh session 轮换在一个数据库事务中先撤销旧 token、再插入新 token；若插入失败，事务回滚，旧 session 不会被提前注销。
- 角色创建、查询、课程学习/取消、证书考试、工作合同接受/结束和企业操作均要求认证并按 account_id 隔离。
- 角色/企业经济命令要求 Idempotency-Key 和请求 SHA-256；重复相同请求重放原响应，不同请求复用同 key 返回冲突。
- 企业创建、营业执照、销售和补货使用数据库中的当前 world snapshot；业务命令对快照加共享锁，阻止 tick 在计价/销售限额计算期间前进，并将业务账本与世界事件原子提交。
- 雇佣合同接受与工资结算通过角色 + world snapshot 联合事务提交：招聘名额、雇主 payroll reserve、角色钱包、wallet ledger、世界事件和幂等响应一起提交；worker 使用前一快照哈希 CAS，不能覆盖同一 world_tick 内的玩家经济变更。
- API 启动时恢复最新 world snapshot，并在持久化模式下定期刷新世界读模型；未配置 PostgreSQL 时只允许 loopback 内存模式。

`apps/world-worker/src/worker.js` 已实现：
- 通过 PostgreSQL 租约和 fencing token 确保同一 world_id 只有一个有效 tick 写入者。
- 第一次运行时在租约保护的事务中初始化 tick 0；重启时读取最后已提交快照，不重新初始化世界。
- 计算快照 SHA-256（递归排序键，避免 JSONB 对象键顺序影响校验）。
- 每个 tick 生成确定性事件 ID；市场/世界事件与 tick commit 一起提交。
- 使用租约续期、tick compare-and-swap 和原子事务，阻止旧 worker 覆盖新 worker 的状态。
- 进程收到 SIGINT/SIGTERM 后停止循环，释放当前 tick 租约并关闭数据库连接。

## 5. 尚待完成

- 职业投影已与角色 JSONB 权威状态同事务同步，支持投影审计、重建、孤立记录清理及多次报名/重新签发历史；仍需补齐独立 payroll 子账和月结对账。
- 将企业会计和个人钱包完整接入复式账本；雇主工资储备已纳入世界快照与不可变世界事件，但仍需独立规范化 payroll 子账和月结对账。
- 完成密码重置、邮箱验证、设备/会话管理、分布式登录限流和更细粒度风控。
- 配置 PostgreSQL 备份、PITR、恢复演练、迁移回滚、监控和密钥轮换。
- Redis 高可用、任务队列、实时多人状态同步和跨区域一致性。
- 压测账户创建、角色并发交易、企业日结、世界 tick 提交和数据库故障恢复。CI PostgreSQL 集成测试现已验证多 Worker 租约竞争、租约过期接管和旧 fencing token 隔离；真实部署故障演练仍需单独执行。

在实时同步、备份恢复、生产监控和安全审计完成前，不能把 `productionReady=false` 改为 true，也不能公开开放正式多人世界。
