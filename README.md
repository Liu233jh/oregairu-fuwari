# 春物语录 · OREGAIRU / FAN ARCHIVE

《我的青春恋爱物语果然有问题》非官方粉丝档案馆。基于 Astro 5 + Fuwari，Cloudflare Pages 与 D1 提供账号、互动和管理功能。

## 环境与发布状态

| 环境 | 地址 | 分支 / 数据 |
|---|---|---|
| 正式服 | [oregairu.top](https://oregairu.top/) | `main`，Production D1 `oregairu-db` |
| 先行体验服 | [preview.oregairu.top](https://preview.oregairu.top/) | `dot/preview`，Preview D1 `oregairu-db-preview` |
| 历史静态镜像 | [GitHub Pages](https://liu233jh.github.io/oregairu-fuwari/) | 固定旧版，只读历史入口，不是当前部署 |

本分支是体验服的候选版本，功能及代码不能据此认定已发布正式服。独立数据库绑定在 2026-12-30 已经复核；每次上线前仍须检查。体验服不复制生产用户及活动数据，`noindex` 不是访问控制。

## 主要入口与功能

| 展区 | 内容 |
|---|---|
| 首页 `/` | 壁纸开屏、全员群像、四展区与阅读导航 |
| `/works/` | 动画编年 41 话（含电视番外及 3 部 OVA）、原著 18 册，游客本机进度，登录后可选同步账号；无剧透模式 |
| `/quotes/` | 450 条历史语录保留稳定编号；当前公开展柜 183 条，不等于全量原文校勘；来源分级、检索、登录收藏、独立分享链接、已核实出处关联、历史重复链接映射 |
| `/club/` | 三角色档案及统一的 Live2D 舞台，独立角色深链保留；部室留言簿、私密委托箱、官方日期小日历 |
| `/articles/` | 14 篇静态馆藏与在线发布文章入口；统一全文搜索、阅读足迹、评论、点赞及收藏 |
| `/gallery/` | 壁纸选览 |
| `/me/` | 账号、个人资料、头像、活动、收藏、私密通信、账号安全、跨设备进度 |
| `/admin/`、`/admin/panel/`、`/admin/commissions/` | 服务端角色和二次验证保护；编辑器草稿自动恢复与版本历史、站长管理及通信管理 |
| 全站 | 深浅色、响应式、Swup 导航、音乐播放器（站长提供的 4 首音轨，播放需用户主动启用） |

展柜数字由 `src/data/quote-curation.json` 计算，450 条历史记录中 183 条公开、267 条退展；历史编号或遗留收藏不代表仍可展示该内容。详见[出处核验说明](docs/QUOTE-PROVENANCE.md)。其他在线数据量不是固定数字，除授权验收外不应查询生产用户数据来更新 README。

## 本地运行与发布门禁

需 Node.js 24、pnpm 9.14.4、Python 3.9+（离线链接检查）。

```sh
pnpm install --frozen-lockfile
pnpm test
CF_PAGES=1 CF_PAGES_BRANCH=dot/preview pnpm build
CF_PAGES=1 CF_PAGES_BRANCH=dot/preview pnpm check:build
python3 scripts/check-local-links.py
node scripts/performance-budget.mjs --check
# 正式构建另跑同样检查，将 CF_PAGES_BRANCH 设为 main。
```

构建产物为 `dist/client`，业务 API 是仓库 `functions/api/` 下的 Pages Functions，不是 Node SSR 生产服务。自动测试仅使用内存 SQLite、合成账号及模拟邮件/验证服务，不依赖真实 D1 或 Resend 凭据；CI 验证两个 Pages 环境目标，不自动发布。线上完整验收还须使用独立体验账号及实际设备。

正式发布、迁移及回滚流程见 [维护交接](docs/HANDOVER.md)、[运维发布手册](docs/RELEASE-RUNBOOK.md)、[体验环境说明](docs/PREVIEW-ENVIRONMENT.md)。GitHub Pages 的手动工作流固定历史提交，不承担 Cloudflare 的正式部署。

## 声明和致谢

非官方同人档案；作品版权归原作者、出版社、动画制作委员会等权利人。站内模型、插画、音乐等版权不因代码 MIT 许可证而转移。Live2D 模型公开分发授权未完成最终核验，存在收回/替换风险；不得将本站资产用于再分发或商业目的。曲库为站长提供的素材，发布前仍需确认实际公开授权，不下载或新增未经授权的音乐。历史素材与技术灵感来源包括 [Fuwari](https://github.com/saicaca/fuwari)、[yukinoDigital](https://github.com/Sjkhx/yukinoDigital)、伊緒直道、嘘暖liu、Steam Wallpaper Engine 创作者等，感谢其贡献。
