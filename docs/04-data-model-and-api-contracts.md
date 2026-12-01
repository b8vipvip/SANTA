# 04 — 核心数据模型与接口契约

- 项目：SANTA
- 文档类型：领域模型与 API 契约草案
- 状态：现代平行世界基线，字段和协议待实现时细化
- 版本：3.1（首发城市广府）

本文档定义多人服务器与单机运行时共享的领域概念。它不是最终数据库 DDL/OpenAPI；实现时必须补充字段类型、索引、权限、分区、错误码和迁移策略。

## 1. ID 与命名空间

- account_id：永久账户。
- character_id：玩家角色。
- world_id：多人世界或单机世界实例。
- save_id：单机存档。
- world_tick：世界模拟序号。
- season_event_id：运营活动/排行榜周期，不是玩家数据重置标识。
- country_id / region_id / city_id：虚构国家、地区和城市。
- city_profile_id：城市地理参考、虚构化配置和可玩范围版本。
- source_dataset_ref：仅内部授权溯源，不得返回客户端。
- map_feature_id：地图几何/POI 实体。
- fictional_name_id：虚构名称注册表。
- npc_id：虚构 NPC/公众人物。
- organization_id：政府、企业、媒体、学校、医院和社会组织。
- event_id：世界事件。
- appearance_profile_id / asset_id：角色外观档案和 3D 资产。
- financial_account_id / transaction_id / entry_id：金融账户与账本。
- request_id / idempotency_key：请求追踪和幂等。

所有客户端传入 ID 都必须由服务端验证归属、模式、世界和权限。

## 2. 核心不变量

1. 一个 account_id 最多拥有 5 个有效角色槽位，数据库唯一约束和事务保证并发安全。
2. Character.age_at_creation 在角色创建时写入，之后不可更新；不得提供年龄修改 API。
3. 玩家和世界数据永久保存；赛季结束时赛季内金币、存款、物品、房产、企业、技能、关系和事件状态进入只读归档，默认不自动带入新赛季。
4. 多人角色绑定有效 world_id；进入世界使用服务端当前 world_tick。
5. 单机角色绑定 save_id/world_id，不能写入多人命名空间。
6. 玩家角色死亡不是数据删除；离线和重连不重置角色。
7. 角色删除必须有明确用户确认和数据删除/匿名化策略；不通过常规游戏事件删除玩家数据。
8. 账户永久权益与角色级资产分离；角色之间不默认共享金融资产。
9. 地图玩家可见名称必须来自虚构名称注册表。
10. NPC、公众人物、组织和品牌必须是虚构世界实体，不直接复制现实身份。
11. 金融交易复式平衡、幂等、原子提交；历史账本不可直接修改。
12. AI 不能绕过规则直接修改权威世界、年龄、金融、产权或事件结果。

## 3. 核心数据模型

### 3.1 Account

- account_id
- account_status
- security_profile_ref
- character_slot_limit（最大 5）
- permanent_achievement_refs
- permanent_collection_refs
- purchase_history_ref
- privacy_preferences
- created_at
- data_version

账户级数据不作为角色之间共享的钱包或资产池。

### 3.2 Character

- character_id
- account_id
- slot_index（1–5）
- current_season_id（多人角色当前所属赛季）
- mode（multiplayer / singleplayer）
- world_id
- save_id（单机适用）
- display_name
- gender_presentation
- age_at_creation（不可变整数）
- appearance_profile_id
- asset_id
- character_state
- created_at
- last_played_at
- data_version
- archived_at（如适用）

年龄约束：
- 创建事务写入 age_at_creation。
- 普通更新 API 的可写字段列表不得包含 age_at_creation。
- 数据库可使用权限/触发器/约束保护年龄字段。
- 迁移脚本必须验证旧值不变。
- 不使用当前年份减出生年份动态计算玩家角色年龄。
- 年龄变更请求返回 CHARACTER_AGE_IMMUTABLE。

### 3.3 PlayerPersistentData

用于将玩家长期数据按领域拆分存储，可通过 character_id 关联：
- inventory_snapshot_ref / inventory_ledger_cursor
- wallet_account_id / bank_account_refs
- season_archive_refs
- property_refs / vehicle_refs
- business_refs / contract_refs
- skill_profile_ref / education_history_ref / employment_history_ref
- social_graph_ref / reputation_profile_ref
- achievement_refs / collection_refs
- event_history_cursor
- personal_settings_ref
- last_durable_checkpoint
- data_version

关键资产变化必须有领域事件或账本，不可仅靠可覆盖快照保存。

### 3.4 World 与时钟

**World**
- world_id
- mode
- world_status
- season_id
- content_version
- world_time
- world_tick
- last_committed_tick
- world_config_version
- created_at

**WorldClockCheckpoint**
- world_id
- world_tick
- world_time
- simulation_batch_id
- committed_at

多人 world_tick 单调递增；单机时间按 save_id 本地控制。

### 3.5 地图与虚构名称

**MapFeature**
- map_feature_id
- world_id
- feature_type（country/region/city/road/street/river/mountain/bridge/poi/building 等）
- geometry_ref
- fictional_name_id
- parent_feature_id
- source_dataset_ref（仅内部授权溯源）
- license_id
- content_version
- approval_status

**FictionalName**
- fictional_name_id
- entity_id
- locale
- display_name
- pronunciation
- naming_rule_version
- collision_check_status
- approval_status

**CityPrototypeProfile**
- city_profile_id
- world_id
- city_id
- fictional_name_id（引用虚构名称注册表）
- display_name（从虚构名称注册表解析；首发城市固定为“广府”）
- name_lock_status（首发城市为 locked）
- source_area_ref（内部受限地理来源引用，不返回客户端）
- source_dataset_refs（内部授权数据集引用）
- city_boundary_geometry_ref（SANTA 虚构城市边界）
- playable_coverage_ref（连续可玩区域版本）
- fictionalization_profile_version
- district_and_function_zone_refs
- map_content_version
- approval_status

约束：广府城市显示名必须由已批准的 FictionalName 记录锁定；其他显示名称也必须通过虚构名称注册表。城市原型来源字段只供授权审计和地图生产服务读取。玩家端 API 不返回 source_dataset_ref、source_area_ref 或现实地名映射。

首发城市地图和内容验收基线见 [07 — 首发城市「广府」垂直切片规范](07-guangfu-city-vertical-slice.md)。

### 3.6 虚构组织与公众人物

**FictionalEntity**
- entity_id
- world_id
- entity_type（country/government/party/company/brand/media/school/hospital/association/public_figure 等）
- fictional_name_id
- profile_ref
- relationship_graph_ref
- status
- content_version
- similarity_review_status

**NPC**
- npc_id
- world_id
- fictional_entity_id（公众人物可关联）
- age_profile
- appearance_asset_ref
- occupation_profile
- household_ref
- social_graph_ref
- goals_ref
- economic_profile_ref
- schedule_ref
- simulation_lod
- state_version

NPC 年龄可按独立 NPC 规则模拟；不得与玩家角色固定年龄逻辑混淆。

### 3.7 世界事件

**WorldEvent**
- event_id
- world_id
- event_type
- domain（daily/economy/finance/politics/culture/community/transport/law/health/environment/technology/international 等）
- region_id
- trigger_rule_id
- participant_refs
- causal_parent_event_ids
- stage
- started_at_world_tick
- ended_at_world_tick
- impact_payload_ref
- narrative_ref
- ruleset_version
- status

**EventAudit**
- event_id
- transition_id
- previous_stage
- next_stage
- cause_refs
- affected_entity_refs
- world_tick
- request_id

### 3.8 赛季归档

**SeasonArchiveManifest**
- season_id
- world_id
- archive_id
- archive_schema_version
- snapshot_refs（角色、金融、资产、企业、关系、事件和世界状态）
- ledger_archive_ref
- settlement_policy_version
- permanent_carryover_manifest_ref
- checksum
- archive_status（preparing / committed / read_only / failed）
- committed_at

**CharacterSeasonSnapshot**
- character_id
- account_id
- season_id
- age_at_creation（仅用于校验，必须与角色永久档案一致）
- seasonal_wallet_snapshot_ref
- seasonal_asset_snapshot_ref
- business_and_contract_refs
- skill_progress_ref
- relationship_and_reputation_ref
- event_history_ref
- settlement_result_ref

约束：归档只读；不提供将历史多人赛季快照恢复成当前世界的 API。新赛季只通过明确的永久结转清单初始化可继承数据。

### 3.9 单机存档

**LocalSave**
- save_id
- account_id
- world_id
- content_version
- selected_modern_scenario
- selected_start_state
- random_seed（如使用）
- world_tick
- save_version
- created_at
- updated_at

不同 save_id 之间数据隔离；单机不能向多人写入。

## 4. 角色状态机

创建中 → 可进入 → 在线 → 离线

死亡分支：
在线 → 死亡/待复活 → 复活处理中 → 可进入/在线

删除分支：
可进入/离线 → 删除确认 → 删除/匿名化处理中 → 已归档/已删除

限制分支：
在线/离线 → 暂时受限 → 可进入/离线

年龄不属于状态机变量；任何状态转换都不能改变 age_at_creation。

## 5. API 契约草案

### 5.1 账户与角色

**GET /v1/account**
返回 account_id、account_status、character_slot_limit、occupied_slots、永久成就摘要和历史记录摘要。

**GET /v1/account/characters?mode=multiplayer**
返回角色 ID、槽位、姓名、age_at_creation、外观预览、世界、角色状态和最近活动。

**POST /v1/characters**
请求：
- idempotency_key
- mode
- world_id 或单机 save context
- display_name
- age_at_creation
- gender_presentation
- appearance_profile_id 或创建参数

服务端：
1. 验证账户、模式和槽位。
2. 原子分配 1–5 号槽位。
3. 校验年龄范围和外观 schema。
4. 多人模式读取当前服务器 world_tick。
5. 初始化角色持久化数据和金融账户。
6. 按资格发放初始金币，写入唯一 StarterGrant。
7. 保存角色创建事件。
8. 返回角色摘要和当前世界上下文。

客户端不能指定多人历史时间或在创建后修改年龄。

**PATCH /v1/characters/{character_id}**
仅允许更新白名单内可编辑字段；age_at_creation 不在白名单中。任何包含年龄字段的更新均返回 CHARACTER_AGE_IMMUTABLE。

**DELETE /v1/characters/{character_id}**
要求账户归属验证、二次确认和明确数据处理说明。按政策归档/匿名化并释放槽位；不能通过删除角色重领初始金币。

### 5.2 进入世界与恢复

**POST /v1/worlds/{world_id}/sessions**
请求 character_id、client_build、last_seen_event_cursor。
服务端返回 server_world_tick、world_time、角色持久化快照、区域快照、event_cursor 和 session_token。
客户端游标仅用于增量同步，不能决定世界状态。

### 5.3 死亡与复活

**POST /v1/characters/{character_id}/respawn**
使用幂等键和服务端提供的合法复活选项。不能传入旧世界时间、旧角色快照或年龄修改值。

### 5.4 单机存档

**POST /v1/local-saves**
请求 save_id、content_version、selected_modern_scenario、selected_start_state、random_seed。
只写本地存档命名空间。

### 5.5 赛季归档查询

- GET /v1/account/season-archives：列出当前账户可查看的历史赛季档案。
- GET /v1/seasons/{season_id}/characters/{character_id}/archive：读取该角色在指定赛季的只读历史快照。
- POST /v1/seasons/{season_id}/settlement/claim：如赛季规则存在可领取的结算权益，按幂等键领取；不得恢复旧赛季世界状态。
- POST /v1/seasons/{season_id}/start-grants/claim：按账户资格领取本赛季起始资金；同一账户同一赛季只能成功一次。

### 5.6 地图和世界目录

- GET /v1/worlds/{world_id}/map/features：只返回虚构地名、游戏几何和玩家可见属性。
- GET /v1/worlds/{world_id}/directory：返回虚构国家、地区、城市和组织目录。
- GET /v1/worlds/{world_id}/cities/{city_id}/profile：返回城市显示名、批准后的城市简介、功能片区和当前可玩范围；首发城市显示名为“广府”。
- 内部授权服务可读取 source_dataset_ref、source_area_ref；玩家 API 不暴露真实来源映射。

### 5.7 AI 角色生成

- POST /v1/character-generation-jobs
- GET /v1/character-generation-jobs/{job_id}
- POST /v1/character-generation-jobs/{job_id}/approve
- DELETE /v1/character-generation-jobs/{job_id}/source

必须验证账户归属、照片授权、内容审核、现实人物相似性检查和资产发布门禁。

## 6. 金融领域模型

金融账户、复式账本、市场托管、银行、贷款和财政规则见 [05 — 游戏内金融体系](05-in-game-financial-system.md)。所有多人金融账户和账本交易必须绑定 owner、world_id、season_id、currency_id；玩家角色账户不可跨角色共享。

**StarterGrant（首次新手金币）**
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

首次新手金币按账户资格发放，不能通过创建额外角色、删角重建或重连重复领取。

**SeasonStartGrant（新赛季起始资金）**
- season_grant_id
- account_id
- recipient_character_id
- world_id
- season_id
- currency_id
- amount_minor
- settlement_policy_version
- idempotency_key
- granted_at

唯一资格键建议为 account_id + season_id + settlement_policy_version；同一账户每个赛季最多领取一次，发放给玩家指定/选定的一个角色。新赛季起始资金与首次 StarterGrant 分开记账，必须写入复式账本并纳入赛季归档。

## 7. 事件与审计

重要事件包括：
- AccountCreated
- CharacterCreated
- CharacterAgeLocked
- CharacterEnteredWorld
- CharacterDisconnected
- CharacterDied
- CharacterRespawned
- PlayerDataCheckpointed
- PlayerDataRestored
- WorldClockAdvanced
- SeasonTransitionStarted
- SeasonArchiveCommitted
- SeasonWorldInitialized
- SeasonSettlementPosted
- MapDatasetApproved
- FictionalNamePublished
- FictionalEntityCreated
- WorldEventTriggered
- WorldEventTransitioned
- StarterGrantIssued
- LedgerTransactionPosted
- LedgerTransactionReversed

事件至少包含 event_id、event_type、schema_version、occurred_at、world_tick（适用时）、account_id/character_id/world_id（适用时）、request_id 和 source。不得在审计事件中记录认证令牌、原始照片或不必要的个人敏感信息。

## 8. 统一错误码

- ACCOUNT_NOT_ACTIVE
- CHARACTER_SLOT_LIMIT_REACHED
- CHARACTER_SLOT_CONFLICT
- CHARACTER_NOT_FOUND
- CHARACTER_NOT_OWNED
- CHARACTER_INVALID_STATE
- CHARACTER_AGE_IMMUTABLE
- AGE_OUT_OF_ALLOWED_RANGE
- WORLD_NOT_AVAILABLE
- SERVER_TIME_AUTHORITATIVE
- SINGLEPLAYER_MULTIPLAYER_ISOLATION
- CROSS_WORLD_TRANSFER_FORBIDDEN
- IDEMPOTENCY_CONFLICT
- MAP_LICENSE_NOT_APPROVED
- FICTIONAL_NAME_COLLISION
- REAL_PERSON_SIMILARITY_REVIEW_REQUIRED
- GENERATION_CONSENT_REQUIRED
- GENERATION_CONTENT_REJECTED
- ASSET_VALIDATION_FAILED
- STARTER_GRANT_ALREADY_CLAIMED
- INSUFFICIENT_FUNDS
- LEDGER_IMBALANCE

错误响应包含稳定错误码、可展示消息、request_id 和是否可重试；不得泄露其他账户或内部数据源。

## 9. 幂等、并发与恢复

- 角色创建：同一幂等键返回同一结果，槽位不超过 5。
- 年龄：创建后不可更新；任何更新路径都必须拒绝年龄变更。
- 玩家数据：关键资产使用事件/账本和检查点，不能以旧快照覆盖新状态。
- 金融交易：借贷双方原子提交或完整回滚。
- 世界事件：同一 tick 批次不能重复结算。
- NPC 经济：同一模拟批次不能重复发工资或生成商品。
- 角色删除：重复请求不重复释放槽位或重复处理资产。
- 服务器恢复：从最后提交的 world_tick、领域事件和持久化检查点恢复。

## 10. 数据保留与隐私

- 玩家数据长期保存，支持备份、恢复、迁移和用户可访问的数据摘要。
- 用户明确请求删除账户或个人数据时，按适用隐私法律处理删除/匿名化；法定保留的最小审计信息单独说明。
- 原始照片采用最小保留原则，支持删除原图和可删除中间产物。
- 地图来源和许可证信息按资产生命周期保留。
- 公开 NPC/虚构人物数据与真实玩家个人数据分开存储。
