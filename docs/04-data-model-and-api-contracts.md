# 04 — 核心数据模型与接口契约

- 项目：SANTA
- 文档类型：领域模型与 API 契约草案
- 状态：现代平行世界基线，字段和协议待实现时细化
- 版本：3.3（全球世界模拟；首发五城；成年角色）

本文档定义多人服务器与单机运行时共享的领域概念。它不是最终数据库 DDL/OpenAPI；实现时必须补充字段类型、索引、权限、分区、错误码和迁移策略。

## 1. ID 与命名空间

- account_id：永久账户。
- character_id：玩家角色。
- world_id：多人世界或单机世界实例。
- save_id：单机存档。
- world_tick：世界模拟序号。
- season_event_id：运营活动/排行榜周期，不是玩家数据重置标识。
- country_id / region_id / city_id：虚构国家、地区和城市。
- global_snapshot_id / macro_snapshot_id：全球和国家/地区宏观状态快照。
- currency_id / fx_rate_id：虚构国家货币和汇率。
- trade_flow_id / supply_chain_id：跨国贸易流和产业链。
- diplomatic_relation_id / policy_decision_id：外交关系和政策决策。
- market_snapshot_id：全球商品、能源、运输和金融市场快照。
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
13. 世界初始化必须建立完整虚构国家目录和全部一级地区基础档案；全球国家/地区不能仅作为静态名称或地图标签。
14. 每个国家都必须有货币、政府、人口、产业、资源、宏观经济和国际关系基础状态；每个一级地区都必须有区域人口和经济状态。
15. 全球模拟和广府城市模拟共享同一 world_id、world_tick、事件日志和快照；单机全球状态绑定 save_id。
16. 汇率、商品市场、贸易流、政策和外交变化必须由可追溯规则计算，并能形成影响广府的因果链。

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
- age_at_creation（不可变整数；首期 18–75 岁）
- birthplace_city_id、birthplace_country_id、citizenship_country_id、current_city_id、current_country_id
- work_authorization_country_ids、native_language_ids、education_level、education_records
- skills、certificates、course_enrollments、business_licenses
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

### 3.4.1 全球国家与地区

**CountryProfile**
- country_id
- world_id
- fictional_name_id
- flag_asset_ref
- government_profile_ref
- constitution_profile_ref
- capital_city_id
- currency_id
- monetary_authority_id
- population_profile_ref
- industry_profile_ref
- resource_profile_ref
- public_service_profile_ref
- foreign_policy_profile_ref
- content_version
- approval_status

**RegionProfile**
- region_id
- world_id
- country_id
- parent_region_id
- fictional_name_id
- administrative_level
- boundary_geometry_ref
- population_profile_ref
- regional_economy_profile_ref
- industry_profile_ref
- resource_profile_ref
- infrastructure_profile_ref
- regional_fiscal_profile_ref
- environmental_risk_profile_ref
- content_version

**CountryMacroSnapshot**
- macro_snapshot_id
- world_id
- country_id
- world_tick
- period_type（daily/weekly/monthly/quarterly/yearly）
- gdp_nominal
- gdp_real
- gdp_growth
- cpi_index
- inflation_rate
- unemployment_rate
- wage_index
- productivity_index
- fiscal_revenue
- fiscal_expenditure
- fiscal_balance
- public_debt
- policy_rate
- money_supply
- credit_growth
- trade_balance
- current_account_balance
- foreign_reserves
- confidence_index
- ruleset_version

**RegionMacroSnapshot**
- region_snapshot_id
- world_id
- region_id
- world_tick
- period_type
- population
- regional_gdp
- employment_rate
- wage_index
- housing_cost_index
- industrial_output_index
- infrastructure_capacity_index
- fiscal_balance
- ruleset_version

**Currency**
- currency_id
- world_id
- country_id
- fictional_name_id
- currency_code
- minor_unit
- monetary_authority_id
- issuance_ruleset_version
- status

**ExchangeRateSnapshot**
- fx_rate_id
- world_id
- base_currency_id
- quote_currency_id
- rate
- observed_world_tick
- effective_world_tick
- period_type
- driver_snapshot_ref
- ruleset_version

**TradeFlow**
- trade_flow_id
- world_id
- exporter_country_id
- importer_country_id
- origin_region_id
- destination_region_id
- commodity_id
- quantity
- unit
- price
- settlement_currency_id
- tariff_amount
- freight_cost
- insurance_cost
- delivery_status
- world_tick

**SupplyChainNode / SupplyChainEdge**
- node_id / edge_id
- world_id
- entity_or_region_ref
- commodity_id
- capacity
- inventory
- dependency_ratio
- substitute_node_refs
- transport_route_ref
- lead_time
- disruption_status
- content_version

**DiplomaticRelation**
- diplomatic_relation_id
- world_id
- country_a_id
- country_b_id
- relation_status
- cooperation_score
- trade_policy_ref
- treaty_refs
- sanction_refs
- dispute_refs
- last_transition_world_tick

**GovernmentProfile**
- government_profile_id
- world_id
- country_id
- government_type
- head_of_state_npc_id
- head_of_government_npc_id
- ruling_party_or_coalition_refs
- cabinet_entity_refs
- legislature_profile_ref
- judiciary_profile_ref
- term_start_world_tick
- term_end_world_tick
- confidence_index
- status

**Election**
- election_id
- world_id
- country_id
- election_type
- eligible_population_ref
- candidate_refs
- party_refs
- election_ruleset_version
- campaign_start_world_tick
- voting_world_tick
- result_ref
- certification_status
- status

**PoliticalStateSnapshot**
- political_snapshot_id
- world_id
- country_id
- region_id
- world_tick
- government_support_index
- political_stability_index
- protest_intensity_index
- public_trust_index
- policy_approval_refs
- social_issue_snapshot_ref
- ruleset_version

**InternationalAgreement**
- agreement_id
- world_id
- agreement_type
- signatory_country_ids
- scope
- obligations_ref
- effective_world_tick
- expiry_world_tick
- compliance_state
- status

**SanctionMeasure**
- sanction_id
- world_id
- issuing_country_id
- target_country_ids
- target_entity_refs
- affected_commodity_ids
- restriction_type
- effective_world_tick
- expiry_world_tick
- exception_rules_ref
- status

**PolicyDecision**
- policy_decision_id
- world_id
- country_id
- issuing_entity_id
- policy_type
- target_metrics
- affected_regions
- effective_world_tick
- expiry_world_tick
- budget_ref
- ruleset_version
- status

**GlobalMarketSnapshot**
- market_snapshot_id
- world_id
- market_type（energy/food/raw_materials/industrial_goods/freight/fx/bonds/equities）
- commodity_or_instrument_id
- supply
- demand
- inventory
- traded_volume
- reference_price
- settlement_currency_id
- world_tick
- ruleset_version

所有全球实体和快照均按 world_id 隔离；单机实例必须同时校验 save_id。历史宏观快照只追加、不覆盖，修订通过新版本记录并保留原始值。

国家、地区、宏观变量、市场、贸易和外交实体的完整业务规则见 [08 — 全球国家、地区与宏观世界模拟规范](08-global-world-simulation.md)。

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

首期 Android 客户端本地存档实现约束：
- 存档按 account_id 分目录，单机世界使用独立 world_id，不能写入多人 API/多人 presence。
- 每份存档保存角色外观、年龄、出生地、当前位置、钱包基线、现代情景、世界时间和 world_tick。
- 使用版本化 JSON、SHA-256 完整性校验、临时文件原子替换和上一版本备份；主文件损坏时尝试从备份恢复。
- 存档删除只删除本地该 save_id 的文件和备份，不触碰账户的多人角色或其他单机存档。
- 本地文件位于 Android 应用私有 persistentDataPath；设备级加密和云端备份/同步仍是后续安全与同步专项。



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
- GET /v1/worlds/{world_id}/global/directory：返回虚构国家、一级地区、主要城市和国际组织目录。
- GET /v1/worlds/{world_id}/countries/{country_id}/profile：返回经批准的国家概况、政府、货币、产业、资源和公开外交信息。
- GET /v1/worlds/{world_id}/countries/{country_id}/macro-series：返回带统计周期和口径的国家宏观经济历史序列。
- GET /v1/worlds/{world_id}/regions/{region_id}/profile：返回地区人口、产业、资源、基础设施和区域经济概况。
- GET /v1/worlds/{world_id}/markets/global：返回玩家可见的全球能源、粮食、原材料、运输和金融市场指标。
- GET /v1/worlds/{world_id}/markets/fx：返回虚构国家货币汇率及历史走势。
- GET /v1/worlds/{world_id}/trade-flows：返回玩家可见的国家/地区贸易流和供应链摘要。
- GET /v1/worlds/{world_id}/diplomacy/relations：返回公开外交关系、协定、制裁和争端状态。
- GET /v1/worlds/{world_id}/diplomacy/agreements：返回公开国际协定、签署方和执行状态。
- GET /v1/worlds/{world_id}/diplomacy/sanctions：返回公开制裁措施及适用范围。
- GET /v1/worlds/{world_id}/politics/elections：返回公开选举周期、候选人和已认证结果。
- GET /v1/worlds/{world_id}/politics/policies：返回已生效的公开政策及影响摘要。
- GET /v1/worlds/{world_id}/events/global：返回全球事件及其已公开的影响摘要。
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
