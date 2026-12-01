# 04 — 核心数据模型与接口契约

- 项目：三国：天下（SANGTA）
- 文档类型：领域模型与 API 契约草案
- 状态：概念契约，具体字段/协议需随实现迭代
- 版本：1.0

本文档定义跨客户端、服务端和单机运行时必须保持一致的业务概念。它不是最终数据库 DDL 或 OpenAPI 文件；实际实现时需补充字段类型、索引、错误码、权限策略和版本迁移。

## 1. 领域 ID 与命名空间

建议所有 ID 使用不可预测的全局唯一标识。核心命名空间：
- account_id：永久账户。
- character_id：单个角色。
- world_id：多人世界或单机世界实例。
- season_id：赛季。
- region_id：世界区域。
- save_id：单机存档。
- appearance_profile_id：角色外观档案。
- asset_id：经过验证的角色资产。
- generation_job_id：AI 生成任务。
- event_id：世界事件或领域事件。
- request_id / idempotency_key：请求追踪与幂等。

客户端传来的 ID 只用于定位资源，服务端仍必须验证资源归属和权限。

## 2. 关键不变量

1. Account.character_slot_limit 不得超过 5，且服务端配置不得允许普通账户突破上限。
2. 一个账户的有效角色槽位唯一：account_id + slot_index 必须唯一。
3. 多人角色必须绑定有效 world_id 和当前有效 season_id。
4. 多人角色进入世界时使用服务器当前 world_tick，不接受客户端选择的 tick。
5. 单机角色必须绑定本地 save_id/world_id，不与多人角色共享资产命名空间。
6. 角色死亡不是删除；死亡/复活状态转换必须由服务端处理。
7. 角色删除必须有明确状态和审计；账户永久数据不级联删除。
8. 赛季资产与永久账户权益必须分离。
9. 角色间资产不默认共享；任何转移都必须走显式经济规则。
10. AI 生成任务必须有授权、审核和资产验证状态，未通过门禁的资产不能发布。

## 3. 状态机草案

### 3.1 角色生命周期

创建中 → 可进入 → 在线 → 离线

死亡分支：
在线 → 死亡 → 复活处理中 → 可进入/在线

删除分支：
可进入/离线 → 删除处理中 → 已删除

限制分支：
可进入/离线/在线 → 暂时受限 → 可进入/离线

约束：
- 非法状态转换由服务端拒绝。
- 重复请求使用幂等键。
- 已删除角色不可重新进入世界。
- 删除角色释放槽位的时间点必须在删除事务完成后。
- 角色死亡和删除是完全不同的领域事件。

### 3.2 AI 生成任务

排队 → 处理中 → 资产验证 → 内容审核 → 预览就绪 → 用户确认 → 已发布

异常状态：
- 失败：可重试或返回原因。
- 已取消：停止后续处理并清理临时资源。
- 已拒绝：审核拒绝，不得发布。
- 已过期：超出保留期限，临时资源清理。
- 需要用户操作：需要用户补充授权或调整输入。

任务状态更新必须有版本号或序列号，防止异步任务乱序覆盖较新状态。

## 4. API 契约草案

以下为逻辑 API 示例。实际 REST/gRPC/消息协议由工程阶段决定。

### 4.1 账户和角色

#### 获取账户摘要

GET /v1/account

返回：
- account_id
- account_status
- character_slot_limit（最大 5）
- occupied_slots
- permanent_achievements_summary
- historical_season_summary
- permanent_entitlements_summary

#### 获取角色列表

GET /v1/account/characters?mode=multiplayer

返回每个角色：
- character_id
- slot_index
- display_name
- appearance_preview_ref
- mode
- world_id
- season_id
- character_state
- last_played_at

必须只返回当前账户有权访问的角色。

#### 创建角色

POST /v1/characters

请求：
- idempotency_key
- mode
- world_id 或 singleplayer save context
- display_name
- gender_presentation
- appearance_profile_id 或创建参数

服务端必须：
1. 验证账户和模式权限。
2. 在事务中分配 1–5 号槽位。
3. 验证角色外观 schema 和资产引用。
4. 多人模式读取服务器当前时间和赛季。
5. 生成适配当前时代的新手起点。
6. 保存角色和创建事件。
7. 返回角色摘要和进入世界所需上下文。

不得接受客户端指定多人历史时间。

#### 删除角色

DELETE /v1/characters/{character_id}

要求：
- 验证账户归属。
- 二次确认令牌或确认字段。
- 明确说明角色资产处理规则。
- 进入删除状态并完成清理/资产处置。
- 不删除账户永久数据。
- 成功释放槽位。
- 操作可审计、可幂等。

#### 进入世界/恢复会话

POST /v1/worlds/{world_id}/sessions

请求：
- character_id
- reconnect_token（如适用）
- client_build
- last_seen_event_cursor（仅用于增量同步提示）

服务端返回：
- server_world_tick
- current_era_time
- season_id
- character_snapshot
- region_snapshot
- event_cursor
- session_token

last_seen_event_cursor 不能作为世界状态依据；服务端决定发送快照还是增量事件。

### 4.2 死亡与复活

#### 提交复活请求

POST /v1/characters/{character_id}/respawn

请求：
- idempotency_key
- respawn_option_id（仅限服务器提供的合法选项）

服务端验证角色确实处于可复活状态，按当前服务器 tick 执行结算。不能接收客户端传来的恢复时间或旧快照。

### 4.3 单机存档

#### 创建存档

POST /v1/local-saves

请求：
- save_id（客户端本地生成或由存档管理器分配）
- content_version
- selected_timeline
- selected_start_stage
- random_seed（如需要）

单机模式可以选择已支持的历史阶段。存档数据仅写入本地存档命名空间；若未来提供云同步，也只能同步该存档，不得导入多人世界。

### 4.4 AI 角色生成

#### 创建生成任务

POST /v1/character-generation-jobs

请求：
- idempotency_key
- source_type（photo/text）
- prompt 或 upload_reference
- consent_version
- target_character_style
- locale

响应：
- generation_job_id
- status
- estimated_queue_state（如可用）
- expires_at

#### 查询生成任务

GET /v1/character-generation-jobs/{generation_job_id}

返回：
- status
- progress_stage
- candidate_appearance_profiles
- preview_refs
- moderation_status
- validation_summary
- retryable
- user_action_required

必须验证任务属于当前账户。

#### 确认生成结果

POST /v1/character-generation-jobs/{generation_job_id}/approve

请求：
- candidate_id
- edited_appearance_profile
- user_confirmation
- idempotency_key

服务端再次验证审核、授权和资产发布门禁后，生成可用于角色创建的外观档案。

#### 删除照片及中间产物

DELETE /v1/character-generation-jobs/{generation_job_id}/source

要求：
- 验证用户权限。
- 按保留策略删除原始照片和可删除中间文件。
- 保留最小化、去敏的合规审计信息。
- 返回删除结果和无法删除的明确原因（如法定保留要求）。

## 5. 统一错误语义

建议错误分类：
- ACCOUNT_NOT_ACTIVE
- CHARACTER_SLOT_LIMIT_REACHED
- CHARACTER_SLOT_CONFLICT
- CHARACTER_NOT_FOUND
- CHARACTER_NOT_OWNED
- CHARACTER_INVALID_STATE
- WORLD_NOT_AVAILABLE
- SEASON_NOT_ACTIVE
- SERVER_TIME_AUTHORITATIVE
- SINGLEPLAYER_MULTIPLAYER_ISOLATION
- IDEMPOTENCY_CONFLICT
- APPEARANCE_SCHEMA_INVALID
- GENERATION_CONSENT_REQUIRED
- GENERATION_CONTENT_REJECTED
- ASSET_VALIDATION_FAILED
- ASSET_BUDGET_EXCEEDED
- SAVE_VERSION_UNSUPPORTED

错误响应应包含稳定错误码、可展示消息、request_id 和是否可重试；不得泄露其他账户或内部基础设施信息。

## 6. 事件与审计

重要事件建议：
- AccountCreated
- CharacterSlotReserved
- CharacterCreated
- CharacterDeletionRequested
- CharacterDeleted
- CharacterEnteredWorld
- CharacterDisconnected
- CharacterDied
- CharacterRespawned
- WorldClockAdvanced
- SeasonTransitioned
- GenerationJobCreated
- GenerationJobCancelled
- GenerationAssetValidated
- GenerationModerationRejected
- CharacterAppearanceApproved
- AssetPublished
- EconomicTransactionCommitted

事件至少包含：
- event_id
- event_type
- schema_version
- occurred_at
- world_tick（适用时）
- account_id/character_id/world_id/season_id（适用时）
- request_id
- idempotency_key（适用时）
- source
- payload

事件日志不能包含认证令牌、原始照片或不必要的个人敏感信息。

## 7. 幂等和并发要求

- 角色创建：同一幂等键重复请求返回同一创建结果。
- 角色删除：重复请求不重复清理或释放槽位。
- 死亡/复活：同一死亡/复活事件不重复扣除或发放资产。
- 经济交易：借贷双方必须原子提交或完整回滚。
- AI 生成：重复提交不能创建多个计费任务；取消后不允许后续阶段继续发布。
- 时间推进：同一 tick 批次不能重复结算。
- 事件奖励：唯一事件/角色/奖励键防止重复领取。

## 8. 数据保留与隐私

- 账户身份、安全信息、购买记录和永久成就按各自合规要求保留。
- 角色删除只删除或匿名化角色级数据，不级联删除账户永久记录。
- 原始照片采用最小保留原则；用户应可发起删除。
- AI 生成中间产物设定自动过期时间。
- 访问日志和审计日志脱敏。
- 用户删除请求应明确哪些数据可立即删除、哪些需依法保留以及保留期限。


## 9. 金融领域数据模型

以下为逻辑实体，字段类型、索引和分区策略在数据库选型后细化。

### 9.1 金融账户

**FinancialAccount**
- financial_account_id
- owner_type（character / npc / merchant / bank / city_treasury / faction_treasury / system）
- owner_id
- account_id（玩家账户关联，仅用于归属和风控，不作为共享资金账户）
- world_id
- season_id
- currency_id
- account_kind（wallet / deposit / escrow / business / treasury / loan_asset / tax / mint / sink）
- status
- created_at
- version

唯一约束建议：owner_type + owner_id + world_id + season_id + currency_id + account_kind。

### 9.2 复式账本

**LedgerTransaction**
- transaction_id
- idempotency_key
- world_id
- season_id
- currency_id
- transaction_type
- source_type / source_id
- status（pending / escrowed / posted / reversed / failed / expired）
- total_amount_minor
- world_tick
- created_at
- posted_at
- reversal_of_transaction_id
- metadata_schema_version

**LedgerEntry**
- entry_id
- transaction_id
- financial_account_id
- direction（debit / credit）
- amount_minor（正整数）
- balance_after_minor（可选审计快照）
- created_at

不变量：每笔 Posted 交易的借贷总额必须相等；历史分录 append-only；冲正通过新交易关联原交易；同一幂等键不能重复入账。

### 9.3 钱包、初始金币和存款

**WalletSnapshot**
- financial_account_id
- available_balance_minor
- held_balance_minor
- ledger_cursor
- updated_at

**StarterGrant**
- grant_id
- account_id
- recipient_character_id
- world_id
- season_id
- currency_id
- amount_minor
- grant_policy_version
- idempotency_key
- granted_at

唯一资格键建议为 account_id + world_id + grant_policy_version（具体是否包含 season_id 由世界赛季策略明确，默认不可因删角重领）。

**BankDeposit**
- deposit_id
- character_id
- financial_account_id
- principal_minor
- interest_policy_version
- status
- opened_at
- maturity_at（如适用）

### 9.4 市场和交易托管

**TradeOrder**
- order_id
- seller_character_id
- world_id
- season_id
- item_id / item_instance_id
- quantity
- unit_price_minor
- currency_id
- fee_policy_version
- status
- expires_at

**Escrow**
- escrow_id
- transaction_id
- asset_type（currency / item）
- asset_ref
- owner_character_id
- amount_or_quantity
- status
- released_at

**TradeSettlement**
- settlement_id
- order_id / trade_session_id
- buyer_character_id
- seller_character_id
- gross_amount_minor
- fee_amount_minor
- tax_amount_minor
- seller_net_amount_minor
- status
- transaction_id

### 9.5 商业、贷款和财政

**Business**
- business_id
- owner_character_id
- world_id
- season_id
- location_id
- business_type
- business_account_id
- status

**EmploymentContract**
- contract_id
- employer_owner_id
- employee_character_id_or_npc_id
- wage_minor
- payment_period
- escrow_account_id
- status

**Loan**
- loan_id
- borrower_character_id
- lender_financial_account_id
- principal_minor
- outstanding_principal_minor
- interest_rate_policy_version
- repayment_schedule
- collateral_refs
- status
- due_at

**Treasury**
- treasury_id
- owner_type（city / faction）
- owner_id
- financial_account_id
- budget_period
- policy_version

### 9.6 逻辑 API 草案

- GET /v1/characters/{character_id}/wallet：钱包余额与冻结金额。
- GET /v1/characters/{character_id}/ledger：分页查询金融流水。
- POST /v1/characters/{character_id}/wallet/transfers：角色转账，要求幂等键和服务端同账户角色校验。
- POST /v1/trades：创建双方确认的交易会话。
- POST /v1/trades/{trade_id}/confirm：确认交易；双方确认后原子结算。
- POST /v1/market/orders：创建挂单并托管物品。
- POST /v1/market/orders/{order_id}/cancel：取消未成交部分并释放托管。
- POST /v1/bank/deposits：存款。
- POST /v1/bank/withdrawals：取款。
- POST /v1/loans：申请贷款。
- POST /v1/loans/{loan_id}/repayments：还款。
- GET /v1/economy/market-index：查询公开市场指数和地区价格参考。

所有 API 都必须验证角色归属、world_id、season_id、交易状态、金额边界和幂等键。客户端不能提交最终余额、税额、手续费或结算结果作为权威值。

## 10. 金融事件与错误码补充

金融事件建议：
- StarterGrantIssued
- WalletCredited
- WalletDebited
- LedgerTransactionPosted
- LedgerTransactionReversed
- TradeSessionCreated
- TradeSessionConfirmed
- TradeSettled
- MarketOrderCreated
- MarketOrderCancelled
- EscrowFunded
- EscrowReleased
- BankDepositCreated
- BankWithdrawalPosted
- LoanIssued
- LoanRepaymentPosted
- LoanDefaulted
- BusinessOpened
- EmploymentWagePaid
- TaxCollected
- TreasuryExpensePosted
- EconomyTickSettled

错误码建议：
- STARTER_GRANT_ALREADY_CLAIMED
- FINANCIAL_ACCOUNT_NOT_FOUND
- FINANCIAL_ACCOUNT_FROZEN
- INSUFFICIENT_FUNDS
- CURRENCY_NOT_SUPPORTED
- CROSS_WORLD_TRANSFER_FORBIDDEN
- CROSS_MODE_TRANSFER_FORBIDDEN
- SAME_ACCOUNT_CHARACTER_TRADE_FORBIDDEN
- TRADE_CONFIRMATION_REQUIRED
- TRADE_CONTENT_CHANGED
- ESCROW_NOT_AVAILABLE
- MARKET_ORDER_EXPIRED
- MARKET_INSUFFICIENT_STOCK
- LEDGER_IMBALANCE
- IDEMPOTENCY_CONFLICT
- LOAN_LIMIT_EXCEEDED
- LOAN_COLLATERAL_ALREADY_PLEDGED
- TREASURY_BUDGET_EXCEEDED

