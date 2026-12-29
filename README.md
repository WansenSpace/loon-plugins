# Loon Plugins

个人维护的 iOS Loon 自研插件仓库（统一按 `V1 → V2 → V3 …` 顺序递增版本）。

## 插件列表

### 1. Antigravity 5G V2（`Antigravity_Remote_5G.plugin`）
- **功能**：
  - 精准 `AND` 拦截 Google / Antigravity 域名的 HTTP/3 QUIC（0ms 回落 TCP 443，不误伤国内 App QUIC）；
  - 放行 Antigravity 与 Google 配套信令/登录/推送域名（共 29 条域名）及 Google/GCP IPv4 STUN/TURN（`AS15169` / `AS396982`，`no-resolve`）至指定策略（`Antigravity`）；
  - 置顶秒拒 `2001:4860:4864::/48`（Google IPv6 TURN 黑洞），末尾秒拒 `stun.l.google.com` 与非 Google `PROTOCOL, STUN` 防真实 IP 泄露。
- **订阅链接（`policy=Antigravity`）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Antigravity_Remote_5G.plugin
  ```

### 2. Apple PassKey V2（`Apple_Passkey.plugin`）
- **功能**：`bypass-tun` 双栈绕过 Apple Passkey/APNs 网段（`17.252.0.0/16`、`17.57.144.0/22`、`2403:300:a42::/48`），`skip-proxy` / `real-ip`（统一使用 Loon 标准通配符 `*.`）与规则直连 `cable.auth.com`、`push.apple.com` 及 2 个 AASA 域名，与 `Apple Siri.list` 零冲突。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Apple_Passkey.plugin
  ```

### 3. 航旅纵横去广告V9（`Umetrip_AdBlock.plugin`）
- **功能**：精准拦截 `umetrip.com` QUIC 与 `DNSBackupIP`，Loon 3.5+ Script V2 引擎层按状态码 200 及 19 个目标 `rpid` 请求头前置过滤（砍掉 ~80%~90% 无关响应体缓冲与 JS 唤醒），ProtoBuf 字节级净化开屏/弹窗/首页推广/动态底部榜单/隐藏底部「经验」Tab/精简「我的」页，9 个干净 MitM。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Umetrip_AdBlock.plugin
  ```

### 4. 腾讯动漫去广告V6（`TencentComic_AdBlock.plugin`）
- **功能**：精准拦截 `ac.qq.com` / `img0.qidian.com` QUIC 与腾讯 HTTPDNS，纯 Rewrite + 规则净化开屏/弹窗/「我的」页推广（保留 V 会员页正常显示），精简至 3 个干净 MitM。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/TencentComic_AdBlock.plugin
  ```

### 5. 闲鱼去广告V4（`Xianyu_AdBlock.plugin`）
- **功能**：精准拦截闲鱼/淘宝网关 QUIC 与阿里 AMDC 调度，毫秒级本地缓存透明遮蔽首页签到图标，深度净化开屏/信息流/搜索/「我的」页及订单详情推荐流。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Xianyu_AdBlock.plugin
  ```

### 6. cnBeta 图片修复V9（`cnBeta_Folo_Image_Fix.plugin`）
- **功能**：彻底脱离 Loon MitM 上游单连接瓶颈的边缘网关架构——Loon 仅做本地 0ms 302 转发，全部 cnBeta/TechPowerUp/NASA CloudFront 巨图/NDTV/MichiganMedicine 外链图（直连与经 `img.folo.is` 代理均单跳直达）交由**不开 MitM** 的自有 Cloudflare Worker 边缘网关（`img.wansen.cc.cd`）由 iOS 原生并发 HTTP/3+H2 秒开；内置 `大图智能转WebP` 一键开关（`≤600KB` 普通图原画秒出，PNG 及 `>600KB` 大图瘦身 80%~96% 且超时/失败自动回吐原图）；Loon 3.5+ 原生引擎级响应过滤（200 零唤醒 JS、`403/415/429/5xx` 三级救活含 `assets.folo.is` 头像并透传 `avatar=1`、`404` 死头像含 `assets.folo.is/avatars/` 转 68B 透明 PNG 7 天缓存彻底消音）。
- **订阅链接（推荐在插件页选择日本/香港自动策略）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/cnBeta_Folo_Image_Fix.plugin
  ```

### 7. 抖音汽水音乐去广告（`QishuiMusic_AdBlock.plugin`，V1）
- **功能**：纯 `[Rule]` 零 MitM 拦截汽水音乐广告接口、穿山甲及字节遥测；避开 `api5-lq.qishui.com` SSL Pinning 失败，与 `Douyin.list` 100% 共存。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/QishuiMusic_AdBlock.plugin
  ```

### 8. 微信小程序去广告（`WeChatMiniProgram_AdBlock.plugin`，V1）
- **功能**：专属轻量零 MitM 版，拦截小程序通用广点通/优量汇/遥测底座，并结合 `微信小程序使用监控.md` 增量补录高频小程序规则。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/WeChatMiniProgram_AdBlock.plugin
  ```

### 9. 番茄小说去广告V1（`DragonRead_AdBlock.plugin`）
- **功能**：专属零误伤纯规则版（替代误杀抖音 1,284 次的第三方插件），仅拦截 `*.fqnovel.com`、字节纯广告子域及主流三方广告联盟，绝不触碰抖音正常业务域名。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/DragonRead_AdBlock.plugin
  ```

### 10. 微信外部链接解锁V1（`Weixin_ExternalLinks_Unlock.plugin`）
- **功能**：第三方插件自有化重建首个全流程试点（替代 `kelee.one` 84.4 KB 臃肿 BoxJs 版，纯可读零依赖脚本瘦身至 17.1 KB / -79.7%）；精准 `AND` 阻断 `weixin110.qq.com` / `security.wechat.com` QUIC，Loon 3.5+ Script V2 引擎层按 `status == 200` 前置过滤与强类型 `[Argument]` 对象开关（`普通外链自动直跳` / `封禁链接跳转快照` / `弹窗通知跳转` / 可选 `微信ExportKey`）；覆盖普通确认页（`gray`/`newgray`/`empty`）、支付宝唤起、Spotify 短链提取与封禁页（`block`）解析，修复原版 `forceRedirect === "ture"` 拼写错误与漏 `return` 等多处 bug，异常与危险伪协议安全透传绝不白屏。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Weixin_ExternalLinks_Unlock.plugin
  ```
