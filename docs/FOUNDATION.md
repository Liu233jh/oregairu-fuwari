# 春物语录｜工程基线 V1.3（待部署验收）

> 历史基线记录（2026-12-29）。本页保留当时的故障根因和验证结果；后续体验库已分离，账号、内容及页面状态已变化。当前发布/迁移/回滚请以 [维护交接](HANDOVER.md) 与 [发布手册](RELEASE-RUNBOOK.md) 为准，并勿将下文测试数字视为当前结果。

目标：保留原有 Astro/Fuwari、角色页面、语录资产以及站长的生产用户数据；把已有产品变成可长期维护的网站。此分支只改代码和本地测试，没有操作生产数据库或 Cloudflare 配置。

## 1. 当前修复
- **生产实证根因（2026-12-29 20:45 CST）**：实际 login_codes 物理列序为 email, code_hash, expires_at, attempts, last_sent, created_at；旧 INSERT OR REPLACE INTO login_codes VALUES(?,?,?,?,0,?) 将 UNIX 时间戳写入 attempts，last_sent 写成 0。生产聚合查询发现 3 条记录均 attempts>20、last_sent=0，因此不是 Turnstile 失败导致邮件验证码失效。修复采用显式列名，0001 已按实际生产 DDL 更新，新增回归测试。现有异常记录不需改动，用户上线后重新取码即可覆盖。
- 正确区分静态文章 bare slug 与在线文章 article:<slug>，两者同名也不会串；已下架在线文章显示不可用并不生成假链接。旧 /api/me/activity 直接复用同一实现。下架文章对游客和互动写入拒绝访问；用户历史收藏及后台历史统计保留，后续统一当前与历史统计口径。
- 动态文章新建与编辑明确区分；同 slug 新建返回 409，不覆盖已有内容；编辑不能直接改变已有链接。删除明确校验权限与状态。
- 统一写接口 Origin 检查（缺失时仅接受同源 Referer 或 Fetch Metadata），管理权限无硬编码默认邮箱、无 GET 自动提权。配置 ADMIN_EMAIL 时该列表是有效权限的权威，删除邮箱即撤权；未配置时沿用数据库已持久化管理员。不要在生产中随意删掉已设置的列表。
- Turnstile 服务端缺配置拒绝，严格核对 action 与当前允许 hostname；验证码发送和消费原子化，成功或累计 20 次失败后保留冷却记录（按站长要求，允许更多正常输入重试；仍保留 10 分钟有效期、60 秒重发间隔和独立发码/验证限流）。新增加密哈希的每邮箱/每 IP 发码、验证限流。有效验证码仍通过原有 CODE_PEPPER 校验，不重置用户。
- 导航和评论区共享 Turnstile 组件，支持错误码提示、重新验证、销毁及 300px 以下紧凑模式。验证码发送成功后立即卸载人机验证组件并锁定邮箱，仅主动重发时才重新加载验证，避免发码后再次挑战或误换邮箱。不会尝试绕过验证。
- 使用 D1 batch 事务将注册、创建会话、验证码一次性消费绑定在一起；数据库操作失败时验证码不会被提前销毁。明确区分验证码错误（显示剩余次数）、过期、已使用/找不到、次数用尽及登录态未保存。新旧版本的真实生产问题仍需通过 Pages 日志与正常浏览器验证。
- CF_PAGES=1 的生产构建直接使用 oregairu.top 根路径，历史 GitHub Pages 仍保留子路径。RSS、robots、sitemap、canonical、私有页面 noindex 统一。
- 移除请求处理时自动建表；schema 只由受控迁移管理，读请求不执行 DDL。
- CI：仅用内存 SQLite 与模拟邮件/Turnstile，任何测试都不读生产库、不发真实邮件。

## 2. 先隔离环境，再部署
1. Cloudflare Pages 原 Production 与 Preview **同一 D1**。2026-12-29 已创建 oregairu-db-preview 并保存新的 Preview DB 绑定，下次预览部署生效；Production 仍为 oregairu-db。旧预览部署可能仍保留原绑定，不要用旧预览 URL 测试。不要将生产数据复制到公开预览；用空库及合成测试数据。
2. 为 staging 配置单独邮件服务测试策略（不发送给真实游客）、独立 CODE_PEPPER、独立 Turnstile widget 及对应 PUBLIC_TURNSTILE_SITE_KEY、TURNSTILE_SECRET、TURNSTILE_HOSTS（仅测试域名）。本分支支持明确环境允许的 hostname，必须与实际请求 host 和服务返回一致；禁止使用生产环境跳过验证。
3. 本地/空 staging 按序运行 migrations/0001_init.sql 与 migrations/0002_auth_rate_limits.sql。生产数据库已经存在，**不要重跑历史初始化，更不要删除表**。
4. 生产上线前检查 Cloudflare 当前实际 schema 与 0001 中定义一致；执行 D1 备份并记录恢复点；检查 `SELECT count(*) FROM (SELECT lower(email) FROM users GROUP BY lower(email) HAVING count(*)>1)` 若非零，人工核对重复账号，不能批量合并；确认已有站长角色或显式设置 ADMIN_EMAIL。
5. 先对生产 D1 应用**新增、幂等**的 0002（auth_rate_limits + 索引），验证数据库可读，再部署应用。0002 对旧站代码无影响；应用必须在迁移后部署。不要发表测试文章到生产。
6. Cloudflare Pages 构建命令应为 `pnpm install --frozen-lockfile && pnpm build`（已由 Pages 提供 CF_PAGES=1，若需要显式设定），输出 dist/client，Functions 目录根路径。删除此前临时 sed 修改配置的命令（如果有）。实际 Dashboard 尚需核对；本文件不是已配置证明。
7. 检查 GitHub CI 通过、生产3个域名及 API、真实正常浏览器管理员登录、生产验证码发送/收信、现场确认后台只读、用户行为正确。Cloudflare Access 或其他独立的站长身份验证属于另一期经授权的运维配置，不在本阶段擅自开放。
8. 若部署有错：回滚前一 Pages 部署/源提交，保留新增迁移；不要先删表。保存错误日志，不暴露邮箱、Token、API Key。

## 3. 可复现的本地验收（不需要服务密钥）
```sh
pnpm install --frozen-lockfile
pnpm test
CF_PAGES=1 pnpm build
pnpm check:build
```
Node 24（内置 SQLite），pnpm 9.14.4。tests/api.test.mjs 验证真实 Functions 代码，包括 fresh migration、验证码、重放/并发消费、限流、权限、草稿、文章回链与评论权限。生产浏览器邮件/验证码服务需要独立验收，不可用 mock 冒充。

## 4. 后续产品路线
- 0 基础：先完成隔离 D1、发布与回滚；依赖清理和 Astro/Vite 安全升级单独分支回归，避免跨大版本和产品改版叠在一起。
- 1 内容模型：作品档案、人物、逐季导读、语录出处；将静态文章和在线文章归并到相同导航、搜索、文章样式与统一资源 ID，保留原 URL 和数据。
- 2 展馆界面：首页保留开屏与群像，奉仕部统一三角色舞台，角色档案、知识库与春学专栏；WebGL 不可用时提供静态展板，而非空错误页。
- 3 账号体验：语录收藏、阅读记录、统一互动数据；仅收必要的账号信息，后台管理草稿、文章与评论。未经许可的 Live2D/图片不新增分发，先确认授权。

## 5. 本阶段验证结果

- API 自动回归 9/9 测试组通过，包含多项断言与 4 路并发验证码消费。
- Cloudflare 目标构建成功，26 个 HTML、14 篇原文、450 条语录、15 页 Pagefind 索引；canonical、私有页 noindex、产物检查通过。
- 本地隔离浏览器实际操作：管理员查看、预览、草稿、发布、评论、点赞、收藏、三类个人中心回链、编辑、删除、统计与退出登录；全部仅使用内存数据库和合成账号。真实站长登录仍需在正常浏览器验证，不代表线上登录通过。
- 当前尚未运行生产迁移，也未启用独立 staging，未合并 main。
