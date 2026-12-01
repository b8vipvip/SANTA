# ADR-0001 — 首期 Android 客户端采用 Unity 6.3 LTS + URP

- 状态：Accepted
- 日期：2026-12-01

## 背景
SANTA 首期仅面向 Android 手机/平板。客户端需要 3D 开放城市、角色、车辆、室内场景、动画、地图流式加载和广泛 Android 机型兼容性。

## 决策
- 采用 Unity 6.3 LTS。
- 使用 Universal Render Pipeline（URP），建立低/中/高三档移动端画质。
- 客户端使用 C#。
- Vulkan 优先，并保留 OpenGL ES 3.1 兼容性回退；通过真实设备过滤名单管理驱动问题。
- Addressables 按城市和街区下载资源；不把五城全部打进首个安装包。
- Google Play 当前 target API 采用 Android 16 / API 36。

## 原因
Unity 官方提供 Android Player、URP 和移动端资源优化工具；项目可把主要风险集中在开放城市资产、内存、热设计、流式加载和网络同步。

## 约束
- 不将 Unity 引擎标称最低 RAM 当成游戏最低设备配置。
- 不使用 HDRP。
- 不以高端设备效果作为所有 Android 机型的默认设置。
- 必须建立 8GB RAM 目标设备性能门槛和真实设备兼容矩阵。

## 风险
五座开放城市对移动设备内存、下载容量、发热和 GPU 带宽要求高。若 8GB 设备无法达到稳定 30 FPS，应缩小首期街区范围、降低材质和 NPC 密度，而不是隐藏性能问题。

## 回滚
若 Unity 6.3 LTS 的 Android 兼容性或商业条件发生重大变化，需提交新的 ADR 比较替代引擎；不得在没有垂直切片基准的情况下直接迁移引擎。
