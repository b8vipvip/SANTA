# 12 — PostgreSQL 持久化与账户数据边界

- 状态：账户/角色/企业 API 已接入 PostgreSQL；全球模拟 Worker 持久化接线待完成
- 版本：1.1

## 1. 当前边界

API 已实现账户注册、登录、session token 刷新轮换、登出和账户身份校验。每个角色和企业请求都从认证 session 获取 account_id，不能由客户端自行指定。配置 `DATABASE_URL` 后 API 启动时自动执行迁移并使用 PostgreSQL repository；未配置数据库时仅允许绑定 loopback 的内存开发模式。

角色、钱包和企业在 PostgreSQL 模式下可跨进程重启持久化。但全球世界 seed/tick 当前仍由 API 进程内存初始化，尚未接入独立世界模拟 Worker 和 snapshot/lease 提交循环。因此 health endpoint 明确返回 `productionReady=false`，当前系统仍不可作为正式多人世界公开运营。

## 2. 本地启动

```bash
docker compose -f deploy/docker-compose.dev.yml up -d
npm install
npm run db:migrate
DATABASE_URL=postgres://santa:password@127.0.0.1:5432/santa npm run start:api
npm test
```

PostgreSQL 用于账户、session、角色、钱包、企业和账本；Redis 预留给会话缓存、热点状态和任务队列，尚未接入业务路径。

## 3. Schema

- accounts / account_sessions：账户密码哈希和仅存 hash 的 opaque session token。
- characters：角色槽位 1–5、年龄 18–75、出生地、当前所在地和 JSONB 权威状态。
- wallet_accounts / wallet_ledger：本地货币余额和只追加账本。
- course_enrollments / certificate_credentials：学习和证书记录。
- employment_contracts：工作合同。
- businesses / business_ledger：企业状态和经营账本。
- world_snapshots / world_events / world_leases：全球模拟检查点、不可变事件和带 fencing token 的单写者租约。
- idempotency_records：经济命令的请求哈希和响应。
- city_resource_manifests：地图资源版本、哈希和来源许可证凭证。

角色槽位由数据库唯一约束限制为每账户最多五个。钱包、企业和世界事件账本禁止 UPDATE/DELETE；纠错必须追加冲正记录。

## 4. API 与 Repository

`storage/postgres/repository.js` 提供连接/迁移、账户和 session、世界快照/事件、账户隔离角色读写、角色事务命令、钱包余额变动、企业原子创建和企业命令。

`apps/world-api/src/server.js` 已实现：
- `POST /v1/auth/register`、`/login`、`/refresh`、`/logout` 和 `GET /v1/auth/me`。
- 密码使用 Node scrypt 哈希；bearer session token 使用随机 opaque token，数据库只保存 SHA-256 hash。
- 角色创建、查询、课程学习、证书考试、工作合同和企业操作均要求认证并按 account_id 隔离。
- 角色/企业经济命令要求 Idempotency-Key 和请求 SHA-256；重复相同请求重放原响应，不同请求复用同 key 返回冲突。
- 企业创建将角色钱包扣款、企业状态、企业账本和幂等记录放在同一个数据库事务。
- 世界 tick repository 提供 fencing lease、tick compare-and-swap、事件追加和 snapshot 保存，防止旧 worker 覆盖新 tick。

## 5. 尚待完成

- 将全球模拟 Worker 接入 `acquireWorldLease`、`commitWorldTick` 和 snapshot 恢复流程；确保 API 重启后继续上次 world_tick。
- 将雇主 payroll、工作合同、课程/证书和企业经营记录全部同步到规范化表及复式账本；不能只依赖 JSONB state。
- 完成密码重置、邮箱验证、设备/会话管理、分布式登录限流和更细粒度风控。
- 配置 PostgreSQL 备份、PITR、恢复演练、迁移回滚、监控和密钥轮换。
- Redis 高可用、任务队列、实时多人状态同步和跨区域一致性。
- 压测账户创建、角色并发交易、企业日结、世界 tick 提交和数据库故障恢复。

在世界 Worker、备份恢复、实时同步和安全审计完成前，不能把 `productionReady=false` 改为 true，也不能公开开放正式多人世界。
