# Loon Plugins

个人维护的 iOS Loon 自研插件仓库（统一按 V1.0 → V1.1 → V1.2 → V1.3 … 顺序递增版本（逢 .9 进 V2.0，大架构重构直接升 V2.0））。

## 插件列表

### 1. Antigravity 5G V1.0（`Antigravity_Remote_5G.plugin`）
- **功能**：
  - 精准 `AND` 拦截 Google / Antigravity 域名的 HTTP/3 QUIC（0ms 回落 TCP 443，不误伤国内 App QUIC）；
  - 放行 Antigravity 与 Google 配套信令/登录/推送域名（共 29 条域名）及 Google/GCP IPv4 STUN/TURN（`AS15169` / `AS396982`，`no-resolve`）至指定策略（`Antigravity`）；
  - 置顶秒拒 `2001:4860:4864::/48`（Google IPv6 TURN 黑洞），末尾秒拒 `stun.l.google.com` 与非 Google `PROTOCOL, STUN` 防真实 IP 泄露。
- **订阅链接（`policy=Antigravity`）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Antigravity_Remote_5G.plugin
  ```

### 2. Apple PassKey V1.0（`Apple_Passkey.plugin`）
- **功能**：`bypass-tun` 双栈绕过 Apple Passkey/APNs 网段（`17.252.0.0/16`、`17.57.144.0/22`、`2403:300:a42::/48`），`skip-proxy` / `real-ip`（统一使用 Loon 标准通配符 `*.`）与规则直连 `cable.auth.com`、`push.apple.com` 及 2 个 AASA 域名，与 `Apple Siri.list` 零冲突。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Apple_Passkey.plugin
  ```

### 3. 航旅纵横去广告V1.1（`Umetrip_AdBlock.plugin`）
- **功能**：精准拦截 `umetrip.com` QUIC 与 `DNSBackupIP`，最后 1 条广告素材图规则升级 Loon 3.5+ 原生 Rewrite V2 `reject_img(200)`；Script V2 引擎层按状态码 200 及 19 个目标 `rpid` 请求头前置过滤（砍掉 ~80%~90% 无关响应体缓冲与 JS 唤醒），ProtoBuf 字节级净化开屏/弹窗/首页推广/动态底部榜单/隐藏底部「经验」Tab/深度精简「我的」页（修复小写 `advert` 标签漏判，支持多分区/多 item 扫描与「礼金待领取」整槽容器移除），9 个干净 MitM。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Umetrip_AdBlock.plugin
  ```

### 4. 腾讯动漫去广告V1.2（`TencentComic_AdBlock.plugin`）
- **功能**：0 JS 纯规则 + Loon 3.5+ 原生 Rewrite V2（27 条），精准收敛 5 个 MitM 域零误伤漫画图床；V1.1 精准截断「V会员」专区全部加载链清空 V 会员页；V1.2 新增 0-JS `reject(200)` 拦截 `iphone.ac.qq.com/.../Home/popup` 首页弹窗，首页推荐/书架/漫画阅读零误伤。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/TencentComic_AdBlock.plugin
  ```

### 5. 闲鱼去广告V1.1（`Xianyu_AdBlock.plugin`）
- **功能**：V1.1 将 `rule.config`（40%）/`item.buy.feeds`（20%）等 12 个高频接口下沉原生 0-JS `jq` 砍掉 **65%+** JS 唤醒，脚本全量升级 `{bodyChanged,stateChanged}` 双脏标记零回写、`trade.full.info` 免解析极速早退、签到缓存 12h 去重写盘与显式栈防爆栈；延续 Loon 3.5+ Script V2 `status==200` 引擎过滤、精准拦截闲鱼/淘宝网关 QUIC 与阿里 AMDC 调度，深度净化开屏/信息流/搜索/「我的」页及订单详情推荐流。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Xianyu_AdBlock.plugin
  ```

### 6. cnBeta 图片修复V1.1（`cnBeta_Folo_Image_Fix.plugin`）
- **功能**：已与 `Folo优化V1.0` 职责解耦（移除冗余的 `folo.is`/`follow.is` 分流规则，Folo 本体分流由独立插件接管），专注彻底脱离 Loon MitM 上游单连接瓶颈的边缘网关架构——Loon 仅做本地 0ms 302 转发，全部 cnBeta/TechPowerUp/NASA CloudFront 巨图/NDTV/MichiganMedicine 外链图（直连与经 `img.folo.is` 代理均单跳直达）交由**不开 MitM** 的自有 Cloudflare Worker 边缘网关（`img.wansen.cc.cd`）由 iOS 原生并发 HTTP/3+H2 秒开；内置 `大图智能转WebP` 一键开关；Loon 3.5+ 原生引擎级响应过滤（200 零唤醒 JS、`403/415/429/5xx` 三级救活、`404` 死头像含 `assets.folo.is/avatars/` 转 68B 透明 PNG 7 天缓存彻底消音）。
- **订阅链接（推荐在插件页选择 `亚太自动策略`）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/cnBeta_Folo_Image_Fix.plugin
  ```

### 7. 抖音汽水音乐去广告V1.0（`QishuiMusic_AdBlock.plugin`）
- **功能**：纯 `[Rule]` 零 MitM 拦截汽水音乐广告接口、穿山甲及字节遥测；避开 `api5-lq.qishui.com` SSL Pinning 失败，与 `Douyin.list` 100% 共存。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/QishuiMusic_AdBlock.plugin
  ```

### 8. 微信小程序去广告V1.0（`WeChatMiniProgram_AdBlock.plugin`）
- **功能**：专属轻量零 MitM 版，拦截小程序通用广点通/优量汇/遥测底座，并结合 `微信小程序使用监控.md` 增量补录高频小程序规则。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/WeChatMiniProgram_AdBlock.plugin
  ```

### 9. 番茄小说去广告V1.0（`DragonRead_AdBlock.plugin`）
- **功能**：专属零误伤纯规则版（替代误杀抖音 1,284 次的第三方插件），仅拦截 `*.fqnovel.com`、字节纯广告子域及主流三方广告联盟，绝不触碰抖音正常业务域名。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/DragonRead_AdBlock.plugin
  ```

### 10. 微信外部链接解锁V1.1（`Weixin_ExternalLinks_Unlock.plugin`）
- **功能**：第三方插件自有化重建试点与规范升级样板（纯可读零 BoxJs 外壳）；V1.1 彻底修复封禁页 `$httpClient.get({timeout:4})` 在 Loon 3.5 下的 4ms 毫秒超时暗坑，升级 JS `4500ms` 总超时熔断器 + 首次网络/`5xx` 延迟 `250ms` 退避重试 1 次；精准 `AND` 阻断 `weixin110.qq.com` / `security.wechat.com` QUIC，Script V2 引擎层 `status==200` 过滤与强类型 `[Argument]` 开关，覆盖普通确认页直跳、支付宝/Spotify 唤起与封禁页快照兜底，异常与危险伪协议安全透传绝不白屏。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Weixin_ExternalLinks_Unlock.plugin
  ```

### 11. 微信公众号去广告V1.0（`Weixin_OfficialAccounts_AdBlock.plugin`）
- **功能**：0 JS 纯规则与 Loon 3.5+ Rewrite，精准阻断 `mp.weixin.qq.com` QUIC、拦截 `wxs.qq.com` 与公众号文章商品推广/信息流广告/相关推荐/底栏「都在搜」，与微信小程序及外链解锁零重叠。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Weixin_OfficialAccounts_AdBlock.plugin
  ```

### 12. Telegram重定向V1.0（`Telegram_Redirect.plugin`）
- **功能**：0 JS 原生 Loon 3.5+ 307 重定向 + `[Argument]` 多客户端切换（`tg/sg/turrit/ime/ng/lingo`），精准阻断 `t.me` QUIC，不干扰 `Telegram.lsr`。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Telegram_Redirect.plugin
  ```

### 13. Google搜索重定向V1.0（`Google_Redirect.plugin`）
- **功能**：0 JS 本地 307 将全部 8 个 Google 中国域名（`google.cn / www.google.cn / g.cn / www.g.cn / ditu.google.cn / maps.google.cn / translate.google.cn / scholar.google.cn`）重定向至对应国际 `.com` 域名并完整保留原路径与查询参数；补齐全部 8 域 MitM 与精准 QUIC 阻断，不干预 `google.com` 分流。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Google_Redirect.plugin
  ```

### 14. 小米音箱去广告V1.0（`XiaomiSpeaker_AdBlock.plugin`）
- **功能**：0 JS 纯 Rewrite 精准拦截小米音箱开屏/首页横幅/音源弹窗/促销横幅，新增目标域精准 QUIC 阻断。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/XiaomiSpeaker_AdBlock.plugin
  ```

### 15. 无他相机去广告V1.0（`WutaCamera_AdBlock.plugin`）
- **功能**：0 JS 原生 `response.json.delete` + `jq` 移除开屏/大日子营销/角标/上传广告并精简底栏，前置 `status==200` 过滤与精准 QUIC 阻断。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/WutaCamera_AdBlock.plugin
  ```

### 16. 豆瓣去广告V1.2（`DouBan_AdBlock.plugin`）
- **功能**：0-MitM 拦截 `erebor.douban.com` 广告引擎 + 0-JS 原生 `jq` 净化 `feature_switch` 开屏 SDK 调度总控（清 `splash_sdk_info`/`feed_expose_location`、关 `enable_sdk_ad`/`enable_splash_client_bid`，**严禁改 `http_dns_enable_level`** 防触发 `frodo.douban.com` SSL Pinning 锁死）+ `home_ads` 1 年冷却 mock + 6 条路径级广告拦截（开屏/信息流/电影板块/首页横幅/搜索填充词）+ 3 域精准 QUIC 阻断。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/DouBan_AdBlock.plugin
  ```

### 17. 百度网盘去广告V1.0（`BaiduNetDisk_AdBlock.plugin`）
- **功能**：0 JS 原生 Rewrite 拦截配置/签到/活动弹窗/广告/热搜，前置 `status==200` 用 `jq` 净化工具栏（移除小说/短剧/打印/求职推广），新增精准 QUIC 阻断。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/BaiduNetDisk_AdBlock.plugin
  ```

### 18. 转转去广告V1.0（`ZhuanZhuan_AdBlock.plugin`）
- **功能**：0 JS 原生 `reject_dict` / `json.delete` / `json.jq` / `body.mock` 移除转转开屏/悬浮挂件/信息流推广/弹窗并精简「我的」页，前置 `status==200` 与精准 QUIC 阻断。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/ZhuanZhuan_AdBlock.plugin
  ```

### 19. 驾考宝典去广告V1.0（`JiaKaoBaoDian_AdBlock.plugin`）
- **功能**：0 JS 路径级精准拦截 11 个广告/悬浮窗/弹窗/横幅接口，补齐 8 域精准 QUIC 阻断，不误伤题库与刷题。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/JiaKaoBaoDian_AdBlock.plugin
  ```

### 20. 什么值得买去广告V1.0（`Smzdm_AdBlock.plugin`）
- **功能**：0 JS 纯规则 + 原生 Rewrite + 自有 `jq/smzdm_home.jq`（彻底消除 `kelee.one` 外部 JQ 依赖），修复 `util/update` 规则冲突，补齐 10 域精准 QUIC 阻断与全量 `status==200` 过滤。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Smzdm_AdBlock.plugin
  ```

### 21. 12306去广告V1.0（`12306_AdBlock.plugin`）
- **功能**：精准阻断 2 域 QUIC + `ad.12306.cn DIRECT`；V2 升级纯原生 0-JS `response.json.jq`（前置 `status==200`）置空 `materialsList` 并将 `advertParam` 全量 6 项倒计时/跳过字段归零，彻底消除无图开屏停留与手点「跳过」；自研 `scripts/12306_adblock.js` 精准拦截应用内 5 类推广 `operation-type`（严格放行购票/登录/候补）。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/12306_AdBlock.plugin
  ```

### 22. 摩托范去广告V1.0（`MotorFans_AdBlock.plugin`）
- **功能**：精准阻断 `api.58moto.com` QUIC + 8 条原生 Rewrite + 自研容错 `scripts/motorfans_adblock.js`（前置 `status==200`），移除开屏/弹窗/横幅/推荐并精简配置。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/MotorFans_AdBlock.plugin
  ```

### 23. 高德地图去广告V1.0（`Amap_AdBlock.plugin`）
- **功能**：0 JS 原生 Rewrite + 自有 `jq/amap_updatable.jq` & `jq/amap_search_poi_detail.jq`（彻底脱离 `kelee.one` 外部 JQ），修复 `scene/recommend` 矛盾规则保留搜索历史与快捷入口，新增 6 域精准 QUIC 阻断且绝不影响定位导航。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Amap_AdBlock.plugin
  ```

### 24. 京东去广告V1.1（`JD_AdBlock.plugin`）
- **功能**：精准阻断 `api.m.jd.com` 与 `pro.m.jd.com` QUIC 及诊断域、原生关闭 HTTPDNS 预解析；V1.1 新增 0-JS `reject_dict(200)` 拦截 `queryPagePopWindow`/`babelGetGuideTips`/`superRedBagHome`/`fingerDanceHeartbeat` 弹窗/引导/超级红包悬浮窗，新增 0-JS `response.body.mock` 将「逛」H5 页直接置纯白空页（零骨架屏转圈），并在 `scripts/jd_adblock.js` 补齐底栏/消息/购物车/我的页推荐流 HTTPS 兜底净化，仅 2 个 MitM 且绝不干扰「京东比价」（`in.m.jd.com`）。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/JD_AdBlock.plugin
  ```

### 25. 淘宝去广告V1.1（`Taobao_AdBlock.plugin`）
- **功能**：V1.1 新增 `DOMAIN, mtl.alibaba-inc.com, REJECT` 0ms 秒拒外网不可达阿里内网私有域（消除 12~30s 直连白卡）；彻底剔除原版跨 App 误拦闲鱼 `idle.home.welcome` 的冲突规则（与自研闲鱼 100% 共存），精准阻断 4 域 QUIC，自研容错 `scripts/taobao_adblock.js` 前置 `status==200` 净化开屏视频/图片及 Poplayer 弹窗。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Taobao_AdBlock.plugin
  ```

### 26. 拼多多去广告V1.2（`PinDuoDuo_AdBlock.plugin`）
- **功能**：彻底清除上游脚本硬编码的失效内网地址 Bug 与重复规则，2 域精准 QUIC 防护；V1.1 加固 IPv4/IPv6 无参数 HTTPDNS 拦截及 0-JS 拦截开屏/聊天/个人中心全局弹窗/H5 活动预取与首页增量刷新；V1.2 新增 `[Rule]` 精准 `DOMAIN, video-dsp.pddpic.com, REJECT`（在 MitM/TLS 握手前 0ms 秒拒带 SSL Pinning 的广告视频域，彻底消除 `mitm_failed` 噪音且零误伤正常商品视频/图床）。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/PinDuoDuo_AdBlock.plugin
  ```

### 27. 小红书去广告V1.1（`RedPaper_AdBlock.plugin`）
- **功能**：V1.1 全部 12 路脚本接口升级严格布尔 `changed` 零拷贝透传（纯净响应零 `JSON.stringify` 回写）与 `writeStoreJson` 内容比对防重复写盘；延续精准拦截纯广告图床/视频 CDN（`ads-i*`/`ads-img*`/`ads-video*.xhscdn.com`，零误伤正常笔记图片与视频 CDN）、仅对 5 个 MitM 域精准阻断 QUIC（放行其余图床/视频 CDN 原生 QUIC 提速）+ 9 条原生 Rewrite + 12 条 Script V2（全部前置 `status==200`），自研 `scripts/redpaper_adblock.js` 零崩溃保障去广告与无水印保存。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/RedPaper_AdBlock.plugin
  ```

### 28. Rex影视分流V1.4（`Rex_Emby_Routing.plugin`）
- **功能**：纯 `[Rule]` 零 MitM 专属 Rex / Emby 媒体服全链路分流（36 条规则，“能直连绝不走代理”，海外主力通过原生 `PROXY` 策略槽支持插件页一键手切任意策略组或单节点，推荐绑定 `新加坡自动策略`，绝不走香港、不烧主力美线）：
  - **精准阻断 QUIC + 秒拒死链（2 条）**：仅对海外代理域精准 `AND` 阻断 QUIC（完整释放全部直连域高速 QUIC），并 `0ms REJECT` 失效死链 `rex.openharbor.dpdns.org`；
  - **实测直连最快 / 拒代理（`DIRECT` · 11 组 / 12 条）**：`rexnow.tv`、`drivemby.com`、`eb.atrct.cn` + `cmecloud.cn`、`goemby.entertang.work`、`emby.bangumi.ca`、`ani.cappuccino.moe`、`cdn.aurx.top`（直连高速 CDN）、`rex.fwd.ccwu.cc`、`trakt.tv`、`media-imdb.com`、`lrclib.net`；
  - **海外主力原生 `PROXY` 策略槽（18 条，推荐 `新加坡自动策略`）**：`image.tmdb.org`、`emby.fool.im`、`feimu.tv`、`yuchu.tv`、`emby.aurx.top`、`orrin.20031104.xyz`、`rexnow.app`、`theotherdb.org`、`missav.fans` / `missav.mrst.one` / `mrstcdn.store` / `chinaevergreeen.com` / `kanav.ad` / `missav.ai` / `missav.media` / `surrit.com`（V1.4 补齐 MissAV 固定 HLS 主清单域 + QUIC 阻断）、`streambridge-studio-markers.vercel.app`、`theintrodb.org`；
  - **日本自动策略（3 组 / 4 条）**：`themoviedb.org` / `tmdb.org`、`rex.778477.xyz`、`introdb.app`。
- **订阅链接（插件页选择 `新加坡自动策略` 或任意单节点即可生效）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Rex_Emby_Routing.plugin
  ```

### 29. 通用广告与悬浮窗补充V1.2（`General_AdBlock_Supplement.plugin`）
- **功能**：0-MitM、0-JS、零耗电纯 `[Rule]` 补充底座（218 条精挑零误杀规则，与 #1 HTTPDNS、#2 广告平台拦截器互补）：精准拦截 TikTok 偷跑 52MB 小游戏、字节国内内置小游戏引擎偷跑包、Speedtest/Ookla 与海外聚合横幅 SSP、国内中小 App 互动悬浮小组件/摇一摇 SDK 及四大联盟厂商纯广告子域；V1.1 新增拦截 `wgo/log.mmstat.com`、`dualstack-logs.amap.com`、`api-os/tags.growingio.com`、`umeng.cdn.bcebos.com`；V1.2 新增拦截腾讯优量汇 QUIC 逃逸域 `sdkquic.e.qq.com` 与京东联盟/开普勒第三方广告导购 SDK 域（`dg.k.jd.com`、`knicks.jd.com`），严守金融/支付/微信/支付宝/京东购物主链零误杀红线。
- **订阅链接（安装后排在 #1 HTTPDNS 与 #2 广告平台拦截器之后）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/General_AdBlock_Supplement.plugin
  ```


### 30. 节点质量查询V1.1（`Node_IP_Quality.plugin`）
- **功能**：0 `[Rule]`、0 `[MitM]`、0 后台定时，1:1 复刻原版长按节点 IP 质量查询（归属地、ASN、原生/广播、IPPure / ipapi.is / Scamalytics / IP2Location / DB-IP / ipregistry / ipinfo.io 纯净度评分），V1.1 新增四源 IPv4 并发竞速彻底消灭机场共享 IP 在 `ip-api.com` 报 429 限流失败，支持 `MaskIP` 打码开关。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Node_IP_Quality.plugin
  ```

### 31. 节点TCPing连通性测试V1.1（`Node_TCP_Check.plugin`）
- **功能**：0 `[MitM]`、0 后台定时，1:1 复刻原版长按节点全球多地 TCPing 入口连通性测试（调用 `api.globalping.io`，仅含 1 条对应分流规则，推荐策略选 `MainProxy`），V1.1 新增节点出站三源并发竞速（`ippure`/`ip-api`/`ipinfo`）消除 `ip-api.com` 429 误报不可达，支持 `MaskIP` 打码开关。
- **订阅链接（推荐策略选 `MainProxy`）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Node_TCP_Check.plugin
  ```

### 32. 节点流媒体检测V1.2（`Node_Media_Check.plugin`）
- **功能**：0 `[Rule]`、0 `[MitM]`、0 后台定时，长按节点全并发 ~4 秒极速检测出口 GeoIP + 10 大主流流媒体与 AI 解锁（YouTube Premium、Netflix、Disney+、TikTok、ChatGPT、Google Gemini、Claude、Google 搜索防送中、Spotify、Bilibili 港澳台），全部接口经 Loon 3.5 真机实测验证，支持 `MaskIP` 打码开关。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Node_Media_Check.plugin
  ```

### 33. 自动加入TF V1.1（`Auto_Join_TF.plugin`）
- **功能**：防呆自研版 TestFlight 自动抢名额插件（平时保持关闭、抢满员名额时按需启停）：V1.1 将最后 1 条旧 `http-request` 升级为 Loon 3.5+ Script V2 + `with enable=${CaptureToken}` 零唤醒，内置 `8500ms` JS 安全超时熔断与 `429/5xx` 指数退避重试（`400ms→800ms`）；默认关闭令牌捕获与定时任务，空参静默退出绝不炸错；支持直接粘贴完整 `https://testflight.apple.com/join/xxx` 链接自动提取短码；仅精准阻断 `testflight.apple.com` QUIC，抢到后自动移出待抢列表。
- **订阅链接（默认关闭，抢名额时按需启用）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Auto_Join_TF.plugin
  ```

### 34. Folo优化V1.0（`Folo_Optimize.plugin`）
- **功能**：0 JS 极速架构 Folo (Follow) App 本体专属优化插件（与 `cnBeta 图片修复V1.1` 职责解耦、零冲突）：Folo 全系 8+ 本体子域（`api/icons/img/img-proxy/webp/ota/assets/tts` 等 `*.folo.is` 与 `*.follow.is`）独立分流至低延迟策略；精准拦截 Folo 启动与刷新时漏网的 PostHog 行为追踪遥测（`us/eu/app.posthog.com`，保留 `posthog.com` 官网可访问）；Loon 3.5+ 原生 0-JS `reject_img(200)` 根治 Folo 客户端拼接 `icons.folo.is/undefined` 或空 `url=` 导致的 `img.folo.is` 反复 HTTP 400 脏请求；仅对 5 个图片代理域精准阻断 QUIC 并最小化 MitM（绝不碰 `api/icons/ota/assets/tts.folo.is` 与 `img.wansen.cc.cd`）。
- **订阅链接（推荐策略选 `亚太自动策略`）**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Folo_Optimize.plugin
  ```

### 35. 宜家去广告V1.0（`Ikea_AdBlock.plugin`）
- **功能**：0-JS 原生 Rewrite V2（`reject_dict(200)`）精准拦截宜家家居 `srv.app.ikea.cn` 首页全屏活动弹窗（`/content/home/popup`）与冷启动开屏广告（`/content/splash-screen`），配单域 QUIC 阻断与最小 1 域 MitM，零误伤首页商品/搜索/灵感/购物车/登录。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Ikea_AdBlock.plugin
  ```

### 36. 易捷加油去广告V1.4（`Sinopec_AdBlock.plugin`）
- **功能**：仅 1 域 `a.sinopecsales.com` MitM + Script V2 二进制 GBK 无损净化脚本 `scripts/sinopec_adblock.js`（`binary_body_mode=true` 解决 `AppLayout` GBK 编码解析失败，击穿 `AppVersion` 缓存校验、关闭 `homeBall`、删除全分省 `center`/`goodsArea` 槽位、抹掉底栏「车生活」假红点并禁用「易捷商城/车生活」误触外跳）+ 0-JS 原生 Rewrite V2 全量接管 `wff*.json`、307 重定向 `csh_tab5+` 无红点原图、清空 `AppCmsPage.json_*` 并透明静音 `xfq_*` 浮球与 `(null)` 404 死图，100% 零触碰登录/加油卡/一键加油/充值/支付接口。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Sinopec_AdBlock.plugin
  ```

### 37. Colorby去广告V1.0（`Colorby_AdBlock.plugin`）
- **功能**：0-JS 原生 Rewrite V2（`reject_dict(200)`）拦截 `apipro.colorby.cn` 的活动弹窗配置（`/api/v2/app-activity/list`）与行为埋点（`/api/user-behavior/log`），1 域最小 MitM + 单域 QUIC 阻断，零触碰图库 CDN、云同步与 Apple StoreKit。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/Colorby_AdBlock.plugin
  ```

### 38. 米家去广告V1.3（`MiHome_AdBlock.plugin`）
- **功能**：0-JS 原生 Rewrite V2 + 12 条 0-MitM 独立商城/有品/追踪域纯 `[Rule]`，精准拦截 `home.mi.com` 开屏/轮播广告及 `shop-api.retail.mi.com` 年货节弹窗/悬浮挂件；V1.2 实现商城 `v1/index|feed` 纯白屏 + 0 报错 Toast；V1.3 新增 `home.mi.com/cgi-op/api/v1/recommendation/myTab` 非破坏性 `jq` 精准移除「我的」页中间红色年货节轮播横幅（完整保留设备耗材/共享/网关等功能菜单）；仅 2 域最小 MitM，严守 `*.mijia.tech` 智能设备控制零误伤。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/MiHome_AdBlock.plugin
  ```

### 39. 驾校一点通去广告V1.1（`JKEDT_AdBlock.plugin`）
- **功能**：0-JS 原生 Rewrite V2 + 0-MitM 纯 `[Rule]`，V1.1 基于实机抓包新增斩断漏网的第三方弹窗广告联盟（`aiclk.com` / `yunxish.com` / `58iclick.com`）与明文 `/brandads/` 大图广告，以及 `vipapi.ksedt.com/store/getSourceMaterial` 营销物料；延续拦截「最新直播课」、功能页营销消息/VIP 立减提示与直播推流，配官方原版图标，仅 2 域最小 MitM，100% 零触碰 `kaoshiapi.ksedt.com` 题库与权益接口。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/JKEDT_AdBlock.plugin
  ```

### 40. 中国电信去广告V1.2（`ChinaTelecom_AdBlock.plugin`）
- **功能**：极简纯净纯开屏版（0-MitM、0-JS、仅 2 条 `[Rule]`）：仅保留双活开屏广告网关拦截（`appgoadhd.189.cn` / `appgoadsz.189.cn`），彻底撤销视界/星播客/埋点及 `capp.189.cn` MitM，零报错循环、零黑屏转圈、100% 零误伤查话费/充值与所有核心功能。
- **订阅链接**：
  ```
  https://raw.githubusercontent.com/WansenSpace/loon-plugins/main/ChinaTelecom_AdBlock.plugin
  ```
