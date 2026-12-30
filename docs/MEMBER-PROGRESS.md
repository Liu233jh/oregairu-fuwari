# 追番与阅读足迹同步

适用体验服。数据库隔离由现有 Cloudflare Pages 环境绑定保证：只在 `oregairu-db-preview` 应用 `0009_member_progress.sql`，确认 `member_progress` 和 `member_progress_delete`、`member_progress_guard` 两个触发器存在，确认正式库绑定未改动。迁移只新增空表/触发器。上线前完成合成测试；用户未主动开启时不会产生云端记录。

- 游客延用 `oregairu:watch-progress:v1`；文章足迹独立 `oregairu:reading-footprints:v1`，最多 30 篇。设备本地记录与账户记录分开；登录不会自动上传。个人中心「我的春物旅程」显示并控制同步。共享电脑不要导入他人的本机数据。
- 开启同步后设备直接读取自己的进度；主动勾选合并时已看/已读采用并集，文章取较高百分比。逐项设定按最后成功的服务端操作，使用有界 CAS 重试，不接受整份陈旧快照覆盖。清除仅当前账户：关闭同步清空账户记录；移除单篇足迹；注销事务清除账户数据（触发器与显式保护，旧版未迁移仍可注销）。原本本机记录保留。
- 文章记录仅在正文滚动后创建，百分比每增加至少 5 点或到 100% 节流更新（1.6s 滚动停止），文章重新打开可按已读进度近似定位。网络失败不假称已同步；重新读取。草稿/未知文章不提供云端入口；服务器对在线文章发布状态校验。阅读轨迹仅保留最少字段，非精确滚动位置、无正文内容，不缓存跨用户数据。
- `GET /api/me/progress` 返回 `{userId,enabled,revision,checked,reading}`，未登录 401。POST 需要同源身份与严格当前 userId；`action=enable/disable/set/reading/remove-reading`。账号状态不存本地，退出、跨标签 auth 信号、可见性恢复时重新验证；本机存储只保留本机非账号取得的记录。API no-store/private；`/me/progress/` noindex、不进 sitemap、robots 与 route headers 覆盖。
- 无剧透只读 `src/scripts/progress-sync.ts:getWatchProgress()`，监听 `oregairu:progress-change`。身份待确认或网络错误时返回空，采取保守策略。无剧透功能具体门槛由独立模块负责。
