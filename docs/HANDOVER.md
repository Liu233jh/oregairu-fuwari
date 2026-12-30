# 春物站维护交接

基线：体验分支 `dot/preview`，本轮工程审核以提交 29738afa 为起点。新改动尚需体验服及站长验收，不意味着已经发布正式站。原 2026-12-29 交接记录可在 Git 历史查询；以下以现有代码与已留存的实测记录为准。

## 1. 环境与资产

- 代码库：Liu233jh/oregairu-fuwari；Cloudflare Pages 项目 oregairu-fuwari。Production 使用 main，固定体验域使用 dot/preview。GitHub Pages 只是固定的历史静态快照。
- 数据库：Production `DB` → `oregairu-db`；Preview `DB` → `oregairu-db-preview`，2026-12-30 已记录独立绑定实证。新部署仍需要在控制台逐项确认，不能依赖分支名称推断数据库。
- 域名：oregairu.top（正式）、preview.oregairu.top（体验）；DNS 托管 Cloudflare，原注册商阿里云。备用 www 和 Pages 域名需复核实际跳转、页面规范地址和 TLS。
- 邮件通过 Resend，发信地址为已验证域名的 noreply@oregairu.top。Turnstile 服务端核验 action、登记域名及当前请求来源；体验服邮件标题明确标注体验。历史 Mailjet/其他域名非当前依赖，不随意删除。
- 体验环境必须用独立签名密钥和独立数据库；独立发信密钥仅限发信及站点域。体验服是测试环境，但发信仍可能投递真实邮件。不得复制生产用户、会话、评论、收藏及私密委托。
- 域名 DNS：保留实际 Resend 后台所列 DKIM、SPF/返回路径及 DMARC 记录；历史文档记有 `resend._domainkey`、`rsend`、`send`、`_dmarc`。实际值由后台核对，不猜测或覆盖现配置。不要单独删除预览 DNS 记录而不核对关联 Pages 域名。

## 2. 环境参数表（变量名，不含任何值或密钥）

| 参数 | 用途 |
|---|---|
| DB | Cloudflare D1 binding，各环境独立 |
| CODE_PEPPER | 验证码哈希及相关签名；更换会影响在途验证码 |
| RESEND_API_KEY | Resend send-only 发信密钥 |
| MAIL_FROM | 已验证域名的发信地址 |
| TURNSTILE_SECRET | Turnstile 服务端私钥；缺失时新注册 fail-closed |
| TURNSTILE_HOSTS | 可选，允许的 hostname 逗号列表，仅配置受控站点 |
| PUBLIC_TURNSTILE_SITE_KEY | 前端公开站点键；构建期可按环境配置，不是私钥 |
| ADMIN_MFA_KEY | 管理员二次验证秘密加密专用密钥；实际生成及配置按安全实施说明，各环境不同，勿误设占位符或直接轮换已启用密钥 |
| ADMIN_EMAIL | 可选，服务端管理员邮箱名单；配置时名单权威，未设时使用已有 DB 角色，不含硬编码默认邮箱 |
| CF_PAGES、CF_PAGES_BRANCH | Cloudflare 注入的构建目标；用于体验服标识与渲染差异 |
| ASTRO_TELEMETRY_DISABLED | CI 禁用构建遥测 |

修改配置后检查正确的 Preview/Production 标签页再重建。不要在提交、聊天、测试日志、页面响应或文档中放入任何真实秘钥、验证码、会话 Cookie、完整用户邮箱列表。体验发信及验证仍必须可控。

## 3. 架构与代码

- `astro.config.mjs`：Cloudflare 根路径构建，Fuwari 展区布局、Swup、Tailwind/Svelte。产物 `dist/client` 与 Pages Functions 一起部署。
- `src/pages/`：四展区、角色页、作品编年、馆藏搜索、个人中心、后台、留言簿/委托箱及体验 QA 页面；静态文章存 `src/content/posts/`，在线文章存在 D1，通过 API 取得。保留现有 URL 及互动 target 命名空间。
- `src/data/`：语录出处/展柜、作品时间线、壁纸、曲库、书封等稳定清单；`src/scripts/` 管理跨导航生命周期、公共读取合并及 UI。
- `functions/api/_lib.js`：JSON、会话、身份、同源保护；`_rate.js`：原子限流；`auth/`：登录、注册、密码与验证；`react.js`、`comments.js`、`quote-favorites.js`、`me/`：互动和个人活动。
- `guestbook/`、`commissions/` 等接口是公共留言与私密委托的独立业务域；站长往来内容不得进入公开页面、搜索索引、统计导出或错误日志。
- `public/`：媒体及复制资产；所有音乐、图片、模型来源与权利待审见各专项文档。大壁纸分片由 `scripts/assemble-wallpaper-media.mjs` 组装。

## 4. 数据库维护

以 `migrations/0001_init.sql` 至 `0010_article_writing.sql` 为可复现的新库起点，以目标数据库真实 schema 为迁移依据。迁移依次增加：基础账号/互动/文章，限流与会话索引，公共留言墙，私密委托与消息、头像资料、互动查询索引，以及候选版本的账号注销验证和管理员安全表。0009 新增自愿账户进度与隐私清理；0010 新增站长恢复草稿和版本历史。体验库和正式库的迁移必须分别核实。

特别注意：
- `login_codes` 真实历史列顺序不同于旧业务假设；所有写入显式列名，不使用位置 INSERT。
- `users.name` 为昵称，API 常以 nickname 返回。
- `favorites` 对 (user_id,target_type,target_id) 唯一。文章和语录收藏必须按 target_type 隔离；语录排序依赖 created_at。体验旧库曾缺这一列，只在确认收藏为空后修正；此类结构漂移不会由 `CREATE TABLE IF NOT EXISTS` 自动修复。
- 旧库可能没有迁移记录：发布前比较每表字段与索引、约束；空库可跑全量 SQL，现有库需逐条核对并保留记录。禁止清空用户表或直接重建数据库。
- 新迁移须先本地合成/体验库验证，然后对目标正式库备份、获得明确授权后应用。任何迁移记录与实际 schema 不符均阻断发布。

## 5. 当前安全原则与限制

- OTP 六位，10 分钟有效，最多 20 次输入；实际发送和请求分层限流，验证码哈希，消费原子化。密码配置、验证码与同源写接口均由服务端验证，不相信前端按钮可见性。具体最新限流与隐私策略看代码及测试，不把旧邮件流程当成现状。
- 会话 Cookie HttpOnly、Secure、SameSite；API 私有响应 no-store。管理权限无默认硬编码邮箱。管理员权限仅服务端决定；隐藏管理员导航不等于鉴权。
- 登录、重置、注册不应泄露账号身份、密码及私密内容；对错误/邮件超时的降级必须明确，不伪造发送成功。
- 公开语录 183 条（历史 450 条）；4 条核至官方原典、53 条民间译本核验、126 条待核精选。退展 267 条。核验不等于版权许可，媒体分发授权仍需独立确认。
- 已记录既往体验真实注册/管理员操作；普通账号密码重置、跨设备、移动弱网、WebGL 实机及不同邮箱投递仍需要完整复验。参见 [体验验收](PREVIEW-ACCEPTANCE.md)，不要把历史实测或本地模拟标记成本轮正式站通过。

## 6. 维护与回滚

从 [发布手册](RELEASE-RUNBOOK.md) 开始。CI 同时构建两个 Cloudflare 目标，运行离线链接、资源、模拟 API、数据库、主题等检查。先体验服，记录部署 SHA、截图、实际验收与待验收项，站长决策后才合并 main。发布失败用 Cloudflare 上一个已知良好的部署回滚（与代码版本对应），不回滚或删除兼容的新表，数据库数据恢复另行评审。任何实库写入均不属于普通构建操作。
