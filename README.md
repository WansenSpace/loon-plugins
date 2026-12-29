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

### 3. 航旅纵横去广告V8（`Umetrip_AdBlock.plugin`）
- **功能**：精准拦截 `umetrip.com` QUIC 与 `DNSBackupIP`，ProtoBuf 字节级净化开屏/弹窗/首页推广/动态底部榜单/隐藏底部「经验」Tab/精简「我的」页，9 个干净 MitM。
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

### 6. cnBeta 图片修复V6（`cnBeta_Folo_Image_Fix.plugin`）
- **功能**：内置 `PNG巨图转WebP` 一键开关（`images.weserv.nl` `w=1400, q=85`，瘦身 90%+ 根治 15s 超时雪崩）；补齐 TechPowerUp `Sec-Fetch-*` 绕过 Kestrel 403；解绑网页 MitM 并放行 `api/icons/assets.folo.is` 高速 QUIC；全系图床/Folo/GitHub 头像统一走插件可调策略；`img.folo.is` `403/429/5xx` 自动 DDG 兜底救活、`404` 死链 7 天缓存防刷屏。
- **订阅链接（推荐在插件页选择香港/日本低延迟策略组）**：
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
