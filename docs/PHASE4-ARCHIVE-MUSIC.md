# 第四阶段 · 回忆胶片与部室唱片机

站长 2026-12-30 调整优先级：作品时间线与追番 → 音乐播放器 → 统一 Live2D 互动展厅；语录来源与收藏延后。不改当前首页三屏、一级导航及账号权限。此批仅时间线与音乐，其他工作另分批。

## 界面与数据

- /works/ 以胶片叙事时间线为主，三季封面由站长提供。三季各有颜色、独立逐集点亮，OVA 作为附录。动画 13+13+12 TV 话及三部单话 OVA，共 41 项。第一季 TV 数量含番外。
- 原著书架标记 18 卷（14 正卷＋6.5、7.5、10.5、14.5），另外有可靠出版里程碑；《结》平行路线不并入统计。两类进度独立、同浏览器 localStorage 持久化；不声称跨设备同步。重置需要再次确认。
- 三部 OVA 未核实存在独立无水印竖版正式海报。采用 TBS 第一季官方剧照（无附加水印）、MAGES 第二季官方剧照（原版权行保留）、第三季 MAGES 限定版发行图（完整宣传素材，非独立海报），链接并标注真实类型。
- B 站正式番剧：S1 ss1539、OVA1 ss3437、S2 ss1540、OVA2 ss5622、S3 md28228386；可能受地区/会员影响，第三季 OVA 只链接发行方。
- 资料：[TBS 第一季](https://www.tbs.co.jp/anime/oregairu/1st/story/)、[TBS OVA1](https://www.tbs.co.jp/anime/oregairu/1st/news/news1308.html)、[TBS 第二季](https://www.tbs.co.jp/anime/oregairu/2nd/onair/)、[TBS 第三季](https://www.tbs.co.jp/anime/oregairu/onair/)、[MAGES 第三季 OVA](https://oregairu.mages.co.jp/)、[小学馆原著 18 卷](https://e-comi.shogakukan.co.jp/books/09D180850000d0000000?page=2)。其他卷册来源链接随卡片展示。
- 形式参考 [TimelineJS3](https://github.com/NUKnightLab/TimelineJS3) 的叙事卡片与 [squarechip/timeline](https://github.com/squarechip/timeline) 的响应式时间轴，原生 Astro/Svelte 实现、未引入外部库或复制其代码。
- 全站部室唱片机仅一个 audio 元素，挂载于 Swup main/#toc 容器之外。默认安静，显式点击才播放；纯音乐/OP·ED 两类队列、切歌、音量、静音、进度和恢复设置。站长提供并确认可公开用于站内播放的四首曲目：3人でいる時間、結衣の決意、ユキトキ（雪融）、春擬き；四份重复上传以 SHA-256 确认为同一音频，未纳入曲库。原文件只用于转码为网页 MP3 并保留音轨时长。
- 用户可额外导入自己的本地音乐，浏览器 IndexedDB 保存、去重，不上传、不公开。播放状态只在同一页面会话的软导航中连续；硬刷新按浏览器规则需要重新按播放。

## 下一批：统一 Live2D（先做生命周期，不增加模型分发）

当前已有 3 角色×2 套服装，14 表情、27 项动作，以及三姿态配置。统一展厅目标是 /club/ 单舞台、三彩角色 Tab、一个 Pixi renderer/canvas，保留原角色独立 URL；移动端紧凑控制台与收起式功能组。加载切换时等待目标模型就绪，再替换旧模型，并做克制的 180–240ms 淡入。禁止白扫光/波纹等已被用户否决的效果。

现有风险：全局 app/model 异步换装请求可乱序；超时的迟到模型和 timer 未清；拆旧监听前切换全局 model；Swup 多次 dispatch 可能销毁实际 DOM canvas。引入页面 epoch 与请求 generation，检查每个 await，销毁迟到模型；保持旧模型直至新模型 ready；切换失败保留旧模型。只在 DOM 页面改变时 teardown，app.destroy(false) 保留 canvas，清理监听、计时器与 runtime 缓存失败项。ResizeObserver / IntersectionObserver、离屏 ticker、DPR 上限、加载状态和静态失败回退。测试快速换角色及换装、进出页面、前进后退、无 WebGL／超时、静态头像 fallback；授权待核，不扩大模型分发范围。

所有改动先在 preview 验收，不覆盖 main。
