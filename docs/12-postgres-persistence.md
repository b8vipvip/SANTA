# 12 — PostgreSQL 持久化与账户数据边界

- 状态：数据库 schema 与 repository 基础已实现；HTTP API 接入和部署验收待完成
- 版本：1.0

## 1. 当前边界

开发 API 当前仍把角色、企业和幂等响应保存在 Node 进程内存中；服务重启会丢失状态，且尚未接入正式账户认证。因此当前 API 不能作为正式多人服务公开部署。

本阶段新增 PostgreSQL schema 与 repository，定义账户、会话、角色、钱包、不可变账本、课程、证书、雇佣合同、企业、世界快照、世界事件、资源 manifest 和幂等记录的持久化边界。

## 2. 本地启动

```bash
docker compose -f deploy/docker-compose.dev.yml up -d
npm install
npm run db:migrate
npm test
```

PostgreSQL 用于权威状态、账户和账本；Redis 当前只预留给会话缓存、热点状态和任务队列，尚未接入业务路径。

## 3. Schema

- accounts / account_sessions：账户密码哈希和仅存 hash 的会话 token。
- characters：角色槽位 1–5、年龄 18–75、出生地、当前所在地和 JSONB 权威状态。
- wallet_accounts / wallet_ledger：本地货币余额和只追加账本。
- course_enrollments / certificate_credentials：学习和证书记录。
- employment_contracts：工作合同。
- businesses / business_ledger：企业状态和经营账本。
- world_snapshots / world_events：全球模拟检查点与不可变事件。
- idempotency_records：经济命令的请求哈希和响应。
- city_resource_manifests：地图资源版本、哈希和来源许可证凭证。

角色槽位由数据库唯一约束限制为每账户最多五个。钱包、企业和世界事件账本禁止 UPDATE/DELETE；纠错必须追加冲正记录。

## 4. Repository

`storage/postgres/repository.js` 已提供连接、迁移、账户/会话基础读写、世界快照、不可变事件、账户隔离角色查询/创建、事务命令、钱包余额变动和企业状态持久化。

角色命令使用 `SELECT ... FOR UPDATE`、请求哈希和幂等记录。钱包余额变动和对应 ledger insert 在同一事务中提交。世界快照拒绝旧 tick 覆盖新 tick。

## 5. 尚待完成

- 将 HTTP API 从当前内存 Map 完整切换到 PostgreSQL repository。
- 完成注册、登录、密码重置、短期 access token、refresh session 轮换和撤销。
- 每个请求必须由认证会话确定 account_id；禁止客户端自行传 account_id。
- 企业创建必须把角色钱包扣款、企业记录和幂等记录放在同一数据库事务。
- 全球世界快照与事件必须有单写者租约或乐观并发控制，防止多实例重复推进 tick。
- 配置备份、PITR、迁移回滚、监控、密钥管理和压力测试。

已进一步加入 fenced world lease、world tick compare-and-swap 提交、企业创建与钱包扣款同事务、企业账本追加和幂等重放。当前 repository 仍未接入 HTTP API；没有完成认证和账户隔离前，不能公开部署。
