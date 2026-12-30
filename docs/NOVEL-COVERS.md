# 原著书架 · 封面资料（2026-12-30）

- 14 正卷及 6.5、7.5、10.5、14.5 四卷，共 18 卷。每卷仍使用原进度键 `v-卷号`，没有更改已保存进度。
- `src/data/novel-covers.json` 逐卷保存日文初版文库书目 ISBN、小学馆官方商品页、Open Library 对应版本与封面链接。ISBN 查自[小学馆书目](https://www.shogakukan.co.jp/books/09451262)，Open Library ISBN Books API 返回对应日文版及书影 ID。
- [Open Library Covers API](https://openlibrary.org/dev/docs/api/covers) 明确支持以其域名的图片 URL 用于公开网页；本项目直接链接该接口提供的中等大小缩略图，不将封面下载、复制、上传到仓库或重新分发。图片为该书影服务提供的版本匹配缩略图，并非本站自行扫描或制作的官方授权声明。
- [小学馆图片使用说明](https://www.shogakukan.co.jp/picture/)不向个人签发书影使用许可。作者渡航、插画ぽんかん⑧、出版小学馆 GAGAGA 文库，原封面版权归权利人所有。
- 所有封面保持原比例，不裁去书名；加载失败保留卷号卡面、阅读进度及独立的官方书目链接。移动端三列，大屏最多九列。图片与外部书目均不影响本地进度切换。
- `node --test tests/novel-covers.test.mjs` 验证 18 卷 ISBN 校验位、唯一性、书目和展示 URL；访问体验服作品档案→原著书架验证实际图片和键盘按钮交互。
