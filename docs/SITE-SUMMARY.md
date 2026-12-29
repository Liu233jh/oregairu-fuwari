# 春物站（oregairu-fuwari）详细总结

> 更新日期：2026-12-29
> 线上地址：https://oregairu.top/
> 仓库：https://github.com/Liu233jh/oregairu-fuwari
> 正式域名：https://oregairu.top/（www 与 pages.dev 亦可访问，DNS 已托管 Cloudflare）

## 1. 这是什么

《我的青春恋爱物语果然有问题》（春物）主题粉丝站「春物语录」。
从纯静态博客升级为带账号体系的完整站点：游客可浏览，注册用户可评论 / 点赞 / 收藏，
管理员可在线写文章并查看后台数据。2026-12-29 完成全闭环并实测通过。

## 2. 线上入口

| 入口 | 地址 | 说明 |
|---|---|---|
| 首页 | https://oregairu.top/ | 壁纸开屏、语录、群像、文章 |
| 文章列表 | https://oregairu.top/articles/ | 管理员在线发布的新文章 |
| 角色页 | https://oregairu.top/character/ | Live2D 角色舞台（雪乃等） |
| 个人中心 | https://oregairu.top/me/ | 我的评论 / 点赞 / 收藏 |
| 管理员编辑器 | https://oregairu.top/admin/ | 仅管理员：写 / 改 / 删文章、草稿、预览 |
| 管理员面板 | https://oregairu.top/admin/panel/ | 仅管理员：用户、文章、评论、点赞排行等数据 |

旧 GitHub Pages 地址（liu233jh.github.io/oregairu-fuwari）为历史部署，
现生产环境为 Cloudflare Pages，根路径访问、无子路径问题、无需 ICP 备案。

## 3. 功能清单（已实测）

### 游客模式
- 不登录可浏览全部文章、语录、角色页。
- 导航显示「游客 · 登录」，弹窗说明游客可浏览、登录后可评论 / 点赞 / 收藏。
- 游客访问个人中心会看到说明 + 登录入口；相关 API 返回 401 并带 guest 标记。
- 游客调用管理员接口返回 403。

### 注册 / 登录
- 邮箱 + 6 位验证码登录，无密码。
- 验证码哈希存储、10 分钟过期、发送限流。
- 会话使用 HttpOnly + Secure + SameSite Cookie。
- 登录状态变化通过前端事件广播，导航与评论区自动刷新，不需手动刷新页面；
  页面重新可见时也会复查登录态。
- 发信走 Resend，自有域名 oregairu.top 已验证（见第 6 节），
  任意邮箱（QQ / 163 等）均可注册。2026-12-29 19:21 用 163 邮箱实测注册成功。

### 评论 / 点赞 / 收藏
- 每篇文章底部有大号点赞按钮（心跳动画、乐观更新、失败回滚），
  与评论区上方的小胶囊计数实时同步。
- 评论支持：头像气泡、本地时间格式化、长文本换行、删除自己的评论
  （管理员可删任意评论）、Ctrl+Enter 发送、发送中锁定防重复、空状态引导。
- 未登录点击评论 / 点赞会弹出登录框。
- 2026-12-29 19:25 用 163 测试账号在 season-1 文章评论并点赞成功（点赞 1 → 2）。

### 个人中心
- 头像 / 昵称 / 邮箱、管理员徽章。
- 「我的评论 / 我的点赞 / 我的收藏」三个页签带计数，可跳转回对应文章。
- 空状态有引导文案；自动刷新。

### 管理员
- 管理员角色持久化在数据库 users.role，普通用户看不到管理员入口。
- 在线编辑器：标题、slug、简介、标签、正文、草稿、预览、编辑、删除；
  非管理员访问编辑器接口返回 403。
- 管理员面板：用户 / 已发布 / 草稿 / 评论 / 点赞 / 收藏数据卡、点赞排行、
  最近评论（可删除）、文章列表、最近用户；30 秒自动刷新 + 手动刷新 + 显示刷新时间，
  退出登录后清空数据。非管理员看到「这里什么都没有」。

### 内容与视觉
- 语录库、角色分析、逐季导读等文章；Pagefind 全文搜索。
- 雪之下雪乃头像为 feel 社原作画风、背景干净清爽（在原图基础上调整）。
- 深色 / 浅色主题、Swup 软导航、响应式布局。
- 新增功能（登录、评论、编辑器、个人中心、面板）与全站统一风格：
  蓝色主色、卡片底、圆角、彩色阴影；粉色仅用于点赞；图标用 ❄ ♥ ★ ✎ 等符号。

## 4. 技术架构

| 层 | 选型 |
|---|---|
| 前端框架 | Astro 5 + Fuwari 主题，pnpm |
| 托管 | Cloudflare Pages（项目 oregairu-fuwari） |
| 后端 | Cloudflare Pages Functions（/api/*） |
| 数据库 | Cloudflare D1（oregairu-db，APAC；Production / Preview 均绑定 DB） |
| 邮件 | Resend API，发信地址「春物站 <noreply@oregairu.top>」 |
| 域名 / DNS | oregairu.top，阿里云注册，DNS 已转 Cloudflare（NS jacob/simone.ns.cloudflare.com），根域名与 www 均绑 Pages 且 SSL 启用 |
| 人机验证 | Turnstile 已启用（登录发验证码前无感验证，防机器人注册） |

主要 API：
- `POST /api/auth/request-code` 发送验证码
- `POST /api/auth/verify` 验证码登录 / 注册
- `POST /api/auth/logout` 退出
- `GET /api/me` 当前用户（未登录返回 user: null）
- `GET/POST/DELETE /api/comments?slug=...` 评论列表 / 发表 / 删除
- `POST /api/react` 点赞 / 收藏切换，返回最新计数
- `GET /api/articles` 在线发布文章列表
- `GET /api/my-activity` 本人评论 / 点赞 / 收藏
- `GET /api/admin/overview` 管理员数据总览（仅管理员）

安全措施：验证码哈希 + 过期 + 限流、HttpOnly Cookie、评论内容转义防 XSS、
评论审核状态字段、CSRF Origin 检查、管理员接口服务端鉴权。
密钥（Resend API Key、验证码 pepper 等）只存在 Cloudflare 环境变量中，不进仓库。

## 5. 性能优化（2026-12-29）

- 生产构建移除 Keystatic / React / Markdoc，首页不再加载其 CSS。
- 图片多尺寸 WebP：hero 640/960/1280/1920、群像图、头像 384px 懒加载。
  hero 约 278KB → 76KB（移动端约 26KB），群像约 184KB → 29KB，头像约 130KB → 11KB。
- KaTeX 仅公式页加载，PhotoSwipe 动态加载；Roboto 拉丁子集（400/500/700）。
- 缓存头：`/_astro/*` immutable 1 年、favicon 30 天、Pagefind 1 天、`/api/*` 不缓存、
  Live2D 资源 30 天。
- Live2D 流畅化：悬停 / 触摸预热、runtime 与模型并行加载、骨架屏 + 进度、
  canvas 淡入、移动端 DPR 上限 1.5；模型约 0.9MB。
- 实测（2026-12-29 晚）：首页 / 文章 / 归档 / 关于 / 角色页均 200，
  约 0.5–0.6 秒；各 API 正常。

## 6. 发信域名 oregairu.top 配置记录

背景：Resend 拒绝免费公共域名（mooo.com、eu.org 等），
FreeDNS 共享子域名又不允许添加下划线 / SPF 记录，
最终在阿里云购买 oregairu.top 并完成实名（域名为站长本人所有），
在阿里云云解析添加以下 4 条记录（TTL 600，NS 保持阿里云默认）：

| 类型 | 主机记录 | 记录值 |
|---|---|---|
| TXT | resend._domainkey | DKIM 公钥（Resend 后台生成，p= 开头） |
| CNAME | rsend | rsend.forge.rmta.net |
| CNAME | send | send.forge.rmta.net |
| TXT | _dmarc | v=DMARC1; p=none; |

- 2026-12-29 19:16 Resend 域名状态 Verified，DKIM / 两条 SPF CNAME 均 Verified。
- Cloudflare Pages 环境变量 MAIL_FROM 已切为「春物站 <noreply@oregairu.top>」
  （Production + Preview）并重新部署成功。
- DMARC 先保持 p=none 观察，确认各收件服务商正常后再考虑 quarantine / reject。
- 备选：Mailjet 免费账号已注册、业务验证审核中，oregairu.mooo.com 已添加保留；
  oregairu.eu.org 等待 EU.org 人工审核。当前主发信通道为 Resend。

## 7. 部署与维护

- 代码推送 main 后由 Cloudflare Pages 构建部署（构建含 Pagefind 索引）。
- 环境变量（Cloudflare Pages Settings）：RESEND_API_KEY、MAIL_FROM、CODE_PEPPER，
  Production 与 Preview 分别配置；改变量后需重新部署才生效。
- 数据库迁移 / 表结构：users、sessions、comments、likes、favorites、articles、
  login_codes 等表在 D1 中；改表结构前先核对线上实际 schema。
- 域名续费：oregairu.top 在阿里云，注意续费与实名状态；
  DNS 记录不要删除 Resend 的 4 条，否则验证码邮件会失效。

## 8. 已知事项 / 后续可选

- 自定义域名已绑定：oregairu.top 与 www.oregairu.top 均指向 Pages，
  DNS 托管已转 Cloudflare，pages.dev 地址保留可用。
- Turnstile 人机验证已启用，登录发验证码前无感验证防机器人注册。
- DMARC 策略后续可逐步收紧。
- Mailjet / eu.org 为备选通道，暂不启用。

## 9. 验收记录（2026-12-29）

- 19:11 全站逐项检查：首页 / 文章 / 归档 / 关于 / 角色页 / 编辑器 / 面板 /
  个人中心 / 文章列表页面均 200；登录、评论接口正常；
  游客拦截与管理员 403 正确。
- 19:16 Resend 域名 Verified。
- 19:20 MAIL_FROM 切换并部署成功。
- 19:21 163 邮箱收到验证码并注册成功（普通用户）。
- 19:25 163 账号在 season-1 评论 + 点赞成功，计数同步正确。
- 19:47 Turnstile 启用并部署，未过验证的发码请求被拦截。
- 19:54 DNS 转 Cloudflare 激活，根域名与 www 绑 Pages 成功，
  https://oregairu.top/ 实测 200，Resend 发信不受影响。

结论：游客浏览 → 注册登录 → 评论 / 点赞 / 收藏 → 个人中心 →
管理员发布与数据面板，全链路闭环，网站正式可用。

- 20:08 安全加固：验证码 5 次上限+原子消费、Turnstile 缺密钥拒绝发码/
  评论区接入/组件重置、迁移脚本对齐线上 schema、API no-store、
  个人中心文章链接修正（commit d301737）。维护交接见 docs/HANDOVER.md。
