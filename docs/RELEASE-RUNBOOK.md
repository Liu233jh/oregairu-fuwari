# 发布门禁与回滚手册

适用 Astro/Pages 生产与 dot/preview 体验环境。目标是避免一项修复破坏登录、暗色、移动端或历史用户数据，且不把本地模拟结果当线上实测。

## 一、离线自动门禁

使用 Node 24 / pnpm 9.14.4。命令不使用正式或体验 API 凭据：

```sh
pnpm install --frozen-lockfile
pnpm test
CF_PAGES=1 CF_PAGES_BRANCH=dot/preview pnpm build
CF_PAGES=1 CF_PAGES_BRANCH=dot/preview pnpm check:build
python3 scripts/check-local-links.py
node scripts/performance-budget.mjs --check
# 再运行 main 构建及检查；不得用上一次 dist 假装重新构建。
CF_PAGES=1 CF_PAGES_BRANCH=main pnpm build
CF_PAGES=1 CF_PAGES_BRANCH=main pnpm check:build
python3 scripts/check-local-links.py
node scripts/performance-budget.mjs --check
```

GitHub Actions CI 同时运行两个环境目标；它仅验证产物，不发布。保留 `pnpm test` 和完整产物检查，不能因新增功能屏蔽旧用例。

| 自动测试范围 | 证明与限制 |
|---|---|
| `tests/api.test.mjs` 等实际 Functions handler | 本地 SQLite 中的登录、OTP 消费、限流、邮件拒绝和不确定投递、权限、互动；Resend 和 Siteverify 全部模拟，禁止连真实服务 |
| `tests/release-gates.test.mjs` | 对新库全迁移、重复应用、模拟旧基线升级和保留数据；检查历史 favorites 漂移会失败；资源清单指向非空本地文件；共享读取断网重试 |
| `tests/theme.test.mjs` 与产物检查 | 关键配色对比度、暗色启动与 QA CSS 隔离；不证明所有实际像素/状态符合 WCAG |
| `tests/performance-regression.test.mjs` 与静态产物 | 请求合并、过期数据保护、首屏重资源懒加载及弱网相关回归；不替代真实弱网/低性能设备实测 |
| `scripts/check-local-links.py` | 扫描构建生成的 HTML href/src/poster/srcset 以及 CSS url() 中本地静态路径（忽略外部 URL、API、页内锚点、运行时生成链接）；不能证明外链、权限和 JS 动态功能正确 |
| `scripts/check-production-build.mjs` | 路由、语录清单、首帧、主题、资源、体验环境和索引约束 |
| `scripts/performance-budget.mjs --check` | 六个主要入口的 gzip HTML / CSS / 静态 JS 传输预算；CI 双环境超限即失败。仅构建估算，不含实际网络延迟、图像/媒体与动态模块，不替代真实 Web Vitals。 |

外部音乐/图片/书封/模型即使文件存在，也不能证明分发授权。授权未明确的资源保持待审或移除，不擅自新增传播。

## 二、目标 D1 预检（只读）

控制台分别确认项目、环境标签、部署分支、D1 binding 名及目标数据库；正式和体验库 ID 应不同，不能只看名称。保留当前已有部署 SHA、迁移列表、数据库备份与回滚记录。不得直接执行仓库 SQL 到未确认的数据库。

在**指定数据库**执行聚合/结构查询，不读取用户详情：

```sql
SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name;
PRAGMA table_info(users);
PRAGMA table_info(login_codes);
PRAGMA table_info(favorites);
PRAGMA table_info(comments);
PRAGMA table_info(articles);
PRAGMA table_info(sessions);
PRAGMA table_info(guestbook_entries);
PRAGMA table_info(commissions);
PRAGMA table_info(commission_messages);
PRAGMA table_info(member_profiles);
PRAGMA table_info(account_deletion_codes);
PRAGMA table_info(auth_session_devices);
PRAGMA table_info(admin_mfa);
PRAGMA table_info(admin_mfa_pending);
PRAGMA table_info(admin_security_audit);
PRAGMA table_info(member_progress);
PRAGMA table_info(article_versions);
PRAGMA table_info(article_workspaces);
PRAGMA index_list(favorites);
PRAGMA foreign_key_check;
```

对照完整迁移文件及测试中的必需字段。对于意外结构差异，先停止发布、评估无损迁移。仅运行 `CREATE TABLE IF NOT EXISTS` 不会为已存在的表增加字段。例如 favorites 缺 created_at，如旧表为空则已在体验库验证可补列；**有数据的旧库不要直接执行含 datetime('now') 非常量默认值的 ALTER**，SQLite 可能拒绝。应制定独立兼容迁移及历史记录时间处理策略，先备份、验证合成旧表和体验数据、获站长批准后再执行正式版本；不伪造历史收藏时间，不删旧表。

空库完整应用所有现有迁移（本候选 0001–0010）；0009 为选用同步的私有进度，0010 为私有恢复稿和文章版本；迁移以实际目标库核验为准。已有库从实际 schema 和迁移记录核对尚缺增量，优先新增表/索引。所有涉及真实 D1 写入的操作不属于离线门禁，需单独授权与确认环境。生产数据库不能作为 QA 测试库。

## 三、体验服上线后验收

记录候选 commit/部署 ID、验收时间、设备、正常或故障结果。未做项目写明“待验收”而非“已通过”。

1. 入口和隔离：首页、作品、语录、奉仕部、专栏、全部馆藏、搜索、留言与私密委托、/me、管理入口、实际不存在地址。验证体验标识、noindex、TLS、资源请求真实返回状态；正式站无体验标识，不受此部署影响。
2. 普通账户：用授权的独立测试邮箱注册（挑战成功、验证码、过期/重发、密码、登录、退出、密码重置及跨设备），验证真实投递或清楚说明投递未确认。严禁自动化批量发信；模拟测试覆盖错误路径。
3. 互动和权限：合成内容的文章评论、点赞、收藏、语录收藏、个人中心、公共留言、私密委托、站长管理。普通用户 API 管理访问应被拒绝，另一用户不得读取私密委托；管理员二次验证、恢复码、设备会话及账号注销仅使用合成/指定体验账号验证，真实管理员启用前须先确认密钥配置与恢复路径；清理仅自己创建的测试记录，不删除他人数据。
4. 交互：PC + 360/390/430px 手机，分别浅色/暗色、新打开、切换、刷新、软导航。打开登录和个人浮层，触控/键盘可操作，不遮挡正文。
5. 弱网：浏览器开发工具禁用缓存、Slow 3G/离线切换，检查首屏不闪白、错误反馈、恢复重试、不重复写入；确认音乐、搜索、Live2D 不抢首屏，无 WebGL 时静态退化。真实 WebGL 设备检查三角色、换装、姿态、切换销毁、连续播放；云浏览器无法启动 GPU 时明确记为未验。
6. 版权与内容：核验公开展柜数量和状态；缺出处不硬造；合法播放/分发授权未清不得视为许可完成。

既往体验服确有实际投递与管理员操作，不代表每次候选版本都已复验。上线前让站长确认该版本是否接受保留的风险及待验项。

## 四、正式发布及回滚

1. 确认验收范围和明确批准，记录当前线上已知良好部署的提交、部署 ID 及备份，检查实际环境变量无占位；生产迁移计划另获确认。
2. 合并经审查的体验服版本到 main；Pages 生产自动构建（不要手动运行历史 GitHub Pages 发布来替代）。待 Cloudflare 部署成功后使用**正式域名**做只读烟雾验证、游客权限、页面/静态链接、SSL、canonical/noindex 与错误页。写入测试需额外授权和指定账号。
3. 如果产物、鉴权、登录或数据一致性故障，停止继续推广；记录错误类型、部署 ID、脱敏日志。Cloudflare 回滚到前一已知良好的兼容部署，并在分支上修复/反向提交保持主分支一致。数据库是独立状态：不要为代码回滚自动删列、删表、覆盖快照、回滚用户近期活动。如果数据恢复确有必要，先保护现数据与备份，另行评审影响。
4. 回滚后重复正式站只读烟雾验收。通知站长哪些步骤真实通过、哪些仍待验，保持体验服可继续修复。

参考 Cloudflare 官方文档已列于 [体验服环境](PREVIEW-ENVIRONMENT.md)，控制台操作应以当时实际界面和绑定为准。

### 真实体验库兼容性补充
- 体验库旧版 `sessions` 实际只有 `id`、`user_id`、`expires_at`，不能依赖 `created_at`。安全中心从新会话元数据 `authenticated_at` 读取时间；历史会话显示未知，不推测创建时间。发布门禁包含旧版三字段会话表的真实结构回归。
- 语录初始 24 张卡片由构建时预渲染，筛选和收藏等功能随后接管；弱网失败保留可读的初始馆藏并提供重试入口。直接打开带筛选参数的链接时，客户端仍负责应用筛选。
