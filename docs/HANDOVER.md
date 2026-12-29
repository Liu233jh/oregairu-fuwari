# 春物站维护交接文档（给 dot）

> 交接日期：2026-12-29
> 站长：刘嘉辉（GitHub Liu233jh）
> 本文档与 docs/SITE-SUMMARY.md 配套：总结讲现状，本文讲维护细节、坑和待办。
> 密钥一律不在仓库/本文中，只在 Cloudflare 环境变量与各服务后台。

## 1. 资产清单

| 资产 | 位置 | 备注 |
|---|---|---|
| 代码仓库 | github.com/Liu233jh/oregairu-fuwari，main 分支 | 推 main 自动部署 |
| 生产站 | https://oregairu.top/ | www 与 oregairu-fuwari.pages.dev 亦可访问 |
| 托管 | Cloudflare Pages 项目 oregairu-fuwari | GitHub 登录 Cloudflare |
| 数据库 | Cloudflare D1 oregairu-db（APAC） | Production/Preview 均绑定变量名 DB；注意两者目前是同一个库，预览测试会污染生产数据，待拆分 |
| 域名 | oregairu.top，阿里云注册+实名（站长本人） | DNS 托管已转 Cloudflare，NS jacob/simone.ns.cloudflare.com；续费约 ¥39/年，别过期 |
| 发信 | Resend，域名 oregairu.top 已 Verified | 发信地址「春物站 <noreply@oregairu.top>」；免费额度足够 |
| 人机验证 | Cloudflare Turnstile 小部件 oregairu（Managed） | 覆盖 oregairu.top/www/pages.dev；Site Key 在前端代码中（公开），Secret 在 Pages 环境变量 TURNSTILE_SECRET |
| 备选通道 | Mailjet 免费账号（业务验证审核中）、oregairu.mooo.com、oregairu.eu.org（等审核） | 当前不用，勿删 Resend 记录 |

## 2. 环境变量（Cloudflare Pages，Production+Preview 各一份，改后必须重新部署）

- RESEND_API_KEY（加密）：Resend 发信 key，只保留 send-only 的一把
- MAIL_FROM：春物站 <noreply@oregairu.top>
- CODE_PEPPER（加密）：验证码哈希盐，改了会让已发验证码失效（无大碍）
- TURNSTILE_SECRET（加密）：缺失时发码接口直接 503 拒绝（fail-closed，勿改回跳过）
- ADMIN_EMAIL（可选，未设）：管理员邮箱列表逗号分隔；未设时 _lib.js 有硬编码默认值，待办见第 7 节

## 3. 架构与代码地图

- Astro 5 + Fuwari 主题 + Svelte 组件，pnpm；构建含 Pagefind，输出 dist/client
- 后端 functions/api/*（Pages Functions），共享逻辑 functions/api/_lib.js
  （json 响应带 Cache-Control: no-store、sha256、cookie、currentUser、sameOrigin CSRF 检查）
- 前端关键组件：src/components/AuthButton.svelte（导航登录+Turnstile）、
  Comments.svelte（评论/点赞/收藏+评论区登录+Turnstile）、ProfileCenter.svelte（个人中心）
- 登录态广播事件 oregairu:auth / oregairu:react / oregairu:open-login，改登录流程勿破坏
- 管理员：users.role='admin' 持久化；站长 QQ 邮箱账号 id=1 为管理员；
  163 测试账号 id=3 为普通用户（season-1 有其测试评论+点赞，可保留或删）
- 风格约定：蓝色主色 --primary（hue 247）、card-base、圆角 --r-sm/--r-lg/--r-xl、
  粉色 --c-pink 仅点赞、图标用 ❄ ♥ ★ ✎ 符号不用 emoji；新功能保持统一风格、精致不对付

## 4. 数据库 schema（线上实际，migrations/0001_init.sql 已与之对齐）

- users(id, email UNIQUE, password_hash 默认'', name, email_verified, role 默认'user', created_at)
  注意昵称列是 name 不是 nickname，API 里 AS nickname
- sessions(id=会话token的sha256, user_id, expires_at TEXT datetime)
- login_codes(email PK, code_hash, expires_at INTEGER unix秒, created_at, attempts, last_sent)
  INSERT 用位置参数 VALUES(?,?,?,?,0,?)，改列序必须同步改 request-code.js
- comments(id, user_id, target_type='post', target_id=slug, body, status visible/deleted, created_at)
- likes(post_slug, user_id)；favorites(user_id, target_type, target_id)
- articles(id, slug UNIQUE, title, description, content, tags, status, created_at)
- 改表结构前：先备份 D1，再核对线上实际 schema，不要凭迁移文件猜

## 5. 安全现状（2026-12-29 加固后）

- 验证码：哈希存储、10 分钟过期、同邮箱 60 秒发码限流、错误满 5 次作废、
  成功原子化一次性消费（DELETE ... AND code_hash=? 校验 changes=1）
- Turnstile：发码前 Siteverify，校验 hostname 白名单与 action='login'，
  导航与评论区两个登录入口都接入，发码后 reset 组件
- 会话：HttpOnly+Secure+SameSite=Lax Cookie，30 天
- CSRF：写接口 sameOrigin 检查（Origin 缺失时放行，待收紧评估）
- 评论：禁链接、1-500 字、内容转义、软删除、管理员可删任意
- API 响应 Cache-Control: no-store（_headers 不作用于 Functions，勿只改 _headers）

## 6. DNS 记录（Cloudflare zone oregairu.top，勿删）

- TXT resend._domainkey = DKIM 公钥（Resend 后台可查原值）
- CNAME rsend → rsend.forge.rmta.net；CNAME send → send.forge.rmta.net（SPF 经此）
- TXT _dmarc = v=DMARC1; p=none;（观察期，后续可收紧 quarantine/reject）
- CNAME www → oregairu-fuwari.pages.dev（DNS only）；根域名为 Pages 自动建的代理 CNAME
- 删任何 Resend 记录都会导致验证码邮件失效

## 7. 待办（按优先级，来自 2026-12-29 外部审查）

1. 管理员邮箱硬编码：设 ADMIN_EMAIL 环境变量后删除 _lib.js 默认值；
   支持后台撤销角色；CSRF 检查统一所有写接口
2. 依赖升级：扫描曾报 289 项公告（多为构建/开发期），升级并清理无用依赖，升级后全站回归
3. 主域名统一：RSS、robots、sitemap 仍指向 pages.dev，README 仍写旧 GitHub Pages，
   统一为 oregairu.top 并做规范跳转
4. 内容核对：450 条语录去重 444 条、427 条卷号为 0，未逐条核原著出处；
   Live2D 模型原版权声明称不应公开分发，仓库直接提供模型文件，需确认授权或下架
5. D1 预览/生产拆分；补可自动重跑的测试（发码/验证/评论/权限）
6. 性能：外部网络实测 1.8-3.6s（本地约 0.5s），可继续压缩与缓存优化

## 8. 运维要点

- 部署：推 main → Cloudflare Pages 自动构建；改环境变量后手动 Retry deployment
- 回归检查清单：三入口 200；/api/me 未登录 user:null；游客 my-activity 401、
  admin/overview 403；无 Turnstile token 发码返回人机验证失败；评论/点赞计数同步
- 邮件收不到先查 Resend 后台日志（Delivered/Bounced），再查 DNS 四条记录
- 登录进不去先分清：Turnstile 组件是否加载、验证码是否过期/尝试过多、MAIL_FROM 是否被改
- 不要 ICP 备案路线；不要把密钥写进仓库、聊天或文档
