# 13 — 全球世界模拟 Worker 与快照恢复

- 状态：独立 Worker 与 PostgreSQL 快照提交代码已实现；多实例数据库故障演练待完成
- 版本：1.0

## 1. 进程边界

API 进程处理账户、角色和玩家命令；世界 Worker 独立推进共享全球世界。Worker 不是 API 内部定时器，API 重启不会重置 world_tick，也不会产生多个 API 实例各自推进世界的竞态。

## 2. 启动

```bash
DATABASE_URL=postgres://santa:password@127.0.0.1:5432/santa npm run start:world-worker
```

环境变量：
- `SANTA_WORLD_TICK_HOURS`：每次模拟推进的世界小时数，默认 24，世界核心限制为 0–744 之间的正数。
- `SANTA_WORLD_TICK_INTERVAL_MS`：现实时间 tick 间隔，默认 60000ms。
- `SANTA_WORLD_LEASE_SECONDS`：数据库写入租约，默认 30 秒，允许范围 5–120 秒。

可运行多个 Worker 实例；同一 world_id 只有持有有效 fencing token 的实例可以提交 tick。遇到租约冲突时实例等待下一轮，不会强行覆盖当前 owner。遇到可识别的 PostgreSQL 瞬时断连、死锁、序列化冲突和连接超时，会采用有上限的指数退避自动重试；配置错误、约束错误等永久故障仍会退出并报告。

## 3. Tick 提交协议

1. 获取 `world_leases` 行锁租约，递增 fencing token。
2. 若不存在快照，在租约保护的事务中初始化 tick 0；否则恢复最后提交的 JSONB 快照。
3. 对快照递归排序对象键后计算 SHA-256，避免 JSONB 返回对象键顺序变化造成误报。
4. 使用确定性世界规则计算恰好下一个 tick。
5. 构造确定性 event_id（例如 `world_tick:42`）和本 tick 新增的领域事件。
6. 续期租约。
7. 在一个数据库事务内验证 owner/fencing token、验证 expected previous tick 和 expected previous snapshot hash、写入事件并提交快照。绕过租约的 `saveWorldSnapshot` 与绕过快照事务的 `appendWorldEvent` 被显式禁用。
8. 释放租约。若进程崩溃，租约过期后新实例可恢复最后一个已提交快照。

事件与快照在同一事务提交：不会出现快照已推进但事件日志未写入，或事件重复提交后快照未推进的半提交状态。角色就业/工资命令也会在同一 world_tick 内更新快照哈希；Worker 以旧哈希提交时会收到 CAS 冲突并在下一轮重新读取，不会覆盖工资或招聘名额变更。

## 4. API 读模型

配置 PostgreSQL 的 API 启动时加载最后已提交快照；持久化模式下每秒最多刷新一次世界读模型，市场、城市经济影响和玩家规则读取同一权威 tick。内存开发模式不启动 Worker，且只绑定 loopback。

## 5. 验收与限制

CI 覆盖首次初始化、连续 tick、重启恢复、快照哈希校验、瞬时数据库断连重试、永久错误不重试和异常释放租约；PostgreSQL 集成测试现已覆盖双 Worker 争抢、模拟 Worker 崩溃后的租约过期接管、旧 fencing token 拒绝、旧 Worker 无法释放新租约及接管后的快照恢复。仍需在真实部署环境执行数据库短暂不可用、进程强杀和长时间多实例压力演练。

生产上线前仍需完成数据库备份/PITR、监控告警、实时多人玩家状态同步、压测和安全审计；health 的 `productionReady` 保持 false。
