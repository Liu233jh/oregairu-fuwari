# 正式服与先行体验服

- 正式服：`https://oregairu.top/`，`main` 分支；Pages Production 环境 `DB` 绑定 `oregairu-db`。
- 体验服：`https://preview.oregairu.top/`，`dot/preview` 分支；Pages Preview 环境 `DB` 绑定 `oregairu-db-preview`。2026-12-30 已在 Cloudflare 控制台分别复核绑定。
- 体验服只共享静态代码和内容资源，不复制正式站用户、会话、收藏、评论等业务数据。体验服登录、评论、收藏和编辑测试仅在体验库执行。
- Cloudflare Pages 自动注入 `CF_PAGES_BRANCH`。非 main 的 Pages 构建在 HTML 中添加 `noindex, nofollow` 与体验服标识；固定体验域名亦用 `_headers` 防止被搜索引擎索引。`noindex` 不是访问控制，体验服当前为公开可访问的网址，不应存储真实敏感数据。
- 发信参数及验证参数在 Pages 里按环境分别配置。已核对体验库为新库（2026-12-30 修复前用户数为 0）；此前发信与签名密钥误用占位符，当日已分别配置真实的独立随机签名密钥及专用 Resend 发信密钥（仅 Sending access，限制 oregairu.top）。正式密钥保持不变。体验服另配置服务端加密的 ADMIN_EMAIL 白名单（站长原有授权邮箱），必须在体验服独立完成邮箱验证后才能取得管理员权限；不复制正式账号。体验环境允许真实发信，邮件标题标注【体验服】，不能认为测试发信无副作用；测试用真实收件邮箱应由站长批准，自动测试采用本地模拟。不要把生产密钥或测试验证码提交到 Git。
- 发布：先在功能分支及 `dot/preview` 完成构建、测试、手动验收，再获站长同意合并 `main`。任何数据库迁移先应用于体验库并通过回归测试，生产迁移另行确认和备份。
- Cloudflare 参考文档：[Preview deployments](https://developers.cloudflare.com/pages/configuration/preview-deployments/)、[Build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)、[Headers](https://developers.cloudflare.com/pages/configuration/headers/)。
