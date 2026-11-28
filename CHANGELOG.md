# Changelog

## 0.2.0 — 2026-11-28

- 提升电脑端兼容性：移除对 `@deepseek-ai/dsh-client-ui-workspace` 的硬注入；没有该客户端服务时仍能加载面板。
- 没有 `useSessions` 的旧版 Harness 会回退到最近计费会话，不再把「本对话」显示成 0。
- 会话日志同时识别 `session.v4` / `session.v5`，迁移期重复记录按 key 去重。
- zlib 改为命名空间导入；Node 22.15+ 可加载，缺少 zstd 时面板给出明确错误。
- 面板会显示宿主 401/404/Node 兼容错误的具体原因。
- README 增加电脑端三种安装方式与排障表。

## 0.1.0 — 2026-11-27

- 首个版本：DSH Web 左侧栏「百炼花费」面板。
- 扫描本地 zstd 会话日志，统计 `qwen-token-plan` / `bailian` / `dashscope` 渠道用量。
- 按百炼北京刊例价估算花费，支持 22:00–08:00 闲时价。
- 显示本对话、今日、近 7 天、按模型、最近计费对话。
- 支持手动校准真实余额（浏览器 localStorage）。
