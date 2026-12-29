# Loon Plugins

个人维护的 iOS Loon 插件仓库（含去广告、图床修复等实用插件）。

## 插件列表

### Antigravity 5G

- **功能**：
  - 顶部内置 `PROTOCOL, QUIC, REJECT`，避免信令撞上订阅 `block-quic` 超时，强制 0ms 走高速 TCP 443；
  - 精准放行 Antigravity 专属域名（含 `aicode.googleapis.com`、`oauthaccountmanager.googleapis.com`、`notifications-pa.googleapis.com`、`people-pa.googleapis.com` 与 WebRTC TLS 中继 `turns.goog`）及 Google/GCP 官方 STUN/TURN 自治域（`AS15169` / `AS396982`，`no-resolve` 不干扰 YouTube 等原有域名分流，共 18 条精准规则，完整涵盖 UDP 与 TCP/TLS 中继），统一锁定走指定策略（推荐独立 `Antigravity` 策略组，默认高质量亚太优选）；
  - 末尾内置 `DOMAIN-SUFFIX, stun.l.google.com, REJECT` 与 `PROTOCOL, STUN, REJECT`，0ms 跳过上游普遍屏蔽的 19302 黑洞（加速冷启动 ICE 收集）并将非 Google App 的 STUN 探测全部拦死防国内真实 IP 泄露（电脑端免开 Clash TUN；建议排在置顶去广告插件之后，并在 Loon 通用设置关闭 `disable-stun`）。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Antigravity_Remote_5G.plugin
  ```

### 抖音汽水音乐去广告

- **功能**：专属零报错纯规则版——彻底避开新版汽水音乐 `api5-lq.qishui.com` SSL Pinning 证书固定（清零 100% MitM 失败报错），不碰 `*.douyin.com` 与抖音正常影音/搜索/图文域名，在规则层 0ms 拦截汽水音乐广告接口、穿山甲广告联盟与字节系遥测埋点，与 `Douyin.list` 100% 共存。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/QishuiMusic_AdBlock.plugin
  ```

### 微信小程序去广告（专属轻量版）

- **功能**：替代原 93 域名第三方大杂烩插件，大幅释放 Loon 内存；第 1 层通过零 MitM 纯规则拦截微信小程序通用腾讯广点通/优量汇/视频广告与遥测，第 2 层根据 Loon 实际使用监控记录持续增量补充个人真正常用的高频小程序精准净化规则。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/WeChatMiniProgram_AdBlock.plugin
  ```

### 航旅纵横去广告V7（Protobuf 精准净化版）

- **功能**：
  - **防绕过 MitM**：拦截 QUIC 与 `DNSBackupIP`，并在全局配置（`rpid=1000028`）中关闭航旅纵横自研 HTTPDNS（`UmeDNS`），确保所有核心接口稳定走标准 HTTPS。
  - **全场景去广告与弹窗**：字节级精准解析并重组 `/gateway/api/umetrip/native` 的 Protobuf 响应，清空开屏页广告池与 `fantasy.umetrip.com/bidding` 竞价配置，移除全站运营弹窗（`1420002`）、行程页会员条幅（`1370126`）与 30 天试用推广（`1370279`），并拦截开屏广告素材图与埋点上报。
  - **全 Tab 深度精简**：
    - **首页**：移除右上角里程积分入口、机上闭门购、周年庆与营销瀑布流卡片（保留顶部搜索、消息、主/子金刚位与机场概览卡片）；
    - **经验**：通过 `rpid=1430002` 直接隐藏底部导航栏「经验」Tab，并同步清空社区广场、帖子流与点评榜接口；
    - **动态**：移除底部榜单卡片（热门 / 风景榜 / 盘旋榜 / 延误榜 / 准点榜 / 到达榜），保留实时动态与机场特情；
    - **我的**：保留用户信息、订单状态栏、客服、发票与钱包，移除腰部 Banner、会员卡片 V3、航旅会卡片、礼金中心（优酷/芒果推广）、票券权益（满减券推广）与底部一元惊喜运营位。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Umetrip_AdBlock.plugin
  ```

### 闲鱼去广告V3（深度精简版）

- **功能**：
  - **修复去广告失效**：拦截阿里 AMDC 纯 IP 调度（`mobileDispatch`）与 QUIC，强制闲鱼 MTOP 请求回落标准 HTTPS（同时覆盖 `acs` / `g-acs` / `h5api` 多网关）。
  - **全场景去广告**：清空开屏广告池与预取缓存（防止本地缓存复发），移除首页信息流广告、搜索框填充词、搜索结果广告、关注/同城/圈子推广、悬浮弹窗并禁用首页摇一摇（保留底部「卖闲置」按钮）。
  - **界面深度精简与瞬时遮蔽**：采用阿里 CDN 长效缓存纯透明 PNG + Loon 请求阶段毫秒级缓存回放，极速遮蔽首页右上角「签到」原生图标并移除顶栏「补贴中」动图；「我的」页面仅保留个人信息/会员/收藏栏与「我的交易」，彻底移除「闲鱼回收」、中部工具栏、活动磁贴区（闲鱼币/神奇鱼塘/闲鱼游戏/签到）及底部「猜你喜欢」推荐商品流。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Xianyu_AdBlock.plugin
  ```

### 腾讯动漫去广告（增强版）

- **功能**：拦截腾讯动漫 iOS 开屏接口、腾讯广点通（优量汇）及国内主流聚合广告 SDK（穿山甲、快手、百度、Sigmob、TopOn、京东、阿里），并屏蔽 QUIC 防止绕过 MitM。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/TencentComic_AdBlock.plugin
  ```

### cnBeta 图片修复V2（Folo）

- **作用**：解决在 Folo 中 RSS 订阅 cnBeta 新闻时，文章图片经常无法显示（裂图）或加载较慢的问题。
- **原理**：仅对目标主机为 cnBeta 图床的 Folo 图片代理请求解码并 301 长效缓存转直链（排除 `icons.folo.is` 等无关请求），使用 Loon 原生 `[Rewrite]` 修复防盗链（零 JS 开销），屏蔽 QUIC 防止绕过 MitM，图床默认跟随 Loon 代理分流以避免直连香港机房限速。
- **插件订阅链接（Raw）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/cnBeta_Folo_Image_Fix.plugin
  ```

## 使用方法

1. 打开 iOS 上的 **Loon** → 底部 **配置** → **插件** → 右上角 `+`。
2. 粘贴上面的插件订阅链接并安装。
3. 确保 Loon 首页已开启 **分流**、**复写（Rewrite）** 和 **MitM**（且 CA 证书已在 iOS 设置中完全信任）。
4. 将对应 App 从后台划掉后重启 1~2 次即可生效。
