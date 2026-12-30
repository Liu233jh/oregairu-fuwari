# 朝朝听雨第二轮定向学习

## 茶室：不等于留言簿
[Aemeath 茶室接入指南](https://github.com/Jarvis0227/Aemeath/blob/main/docs/tea-room.md)、[ChatRoom.svelte](https://github.com/Jarvis0227/Aemeath/blob/main/src/components/chat/ChatRoom.svelte)、[本地示例](https://github.com/Jarvis0227/Aemeath/blob/main/examples/tea-room/server.mjs) 显示：它使用实时公共聊天室 UI 和 Socket.IO 示例，示例服务设置内存最多 100 条消息、重启清空、每秒 1 条限流、32 访客，作者明确不可公网直接暴露。线上账户、持久化数据库、媒体、管理审核、Matrix 跨站互联后台没有开源。
本站 Cloudflare D1 已有异步公开留言（回复、点赞、举报、审核、置顶/精选）与私密委托（仅本人/站长、状态、续信、已读）。二者没有实时在线聊天室的持久连接，不能将茶室当作后台替换，更不能同步委托箱。先保留现有功能并完善新回复提醒、引用、站内内容分享。若以后活跃度确实需要同步交流，独立开发奉仕部茶会，复用本站登录和封禁权限，另行验收负载、隐私、持久化和成本；暂时不移植跨站 Matrix、点歌、媒体上传和在线名单。

## 贴纸：少量且服务于内容
[HomeWallpaperDecor](https://github.com/Jarvis0227/Aemeath/blob/main/src/components/features/HomeWallpaperDecor.astro) 是围绕手账首页的专门装饰组件，使用移动/桌面不同锚点和 Astro 图片变体。春物首页本身是大海报，加大量浮动贴纸会遮挡人物、音乐和文字，保留海报的呼吸感。不复用贴纸素材；如需装饰，选展签、书签、茶杯等少量 SVG 在非首屏使用。

## 视觉档案
借鉴 [gallery](https://github.com/Jarvis0227/Aemeath/blob/main/src/pages/gallery/index.astro) 的分区浏览而非搬运图片/代码。本站单路由视觉档案有壁纸、三季主视觉、群像/站点 AI 插画三组，并可查看大图与来源，首页展馆后有视觉入口，不增加顶部导航密度。不提供源始壁纸包下载、不引入 CDN 外链图片。任何公开传播仍需权利人许可，预览不是授权。 
