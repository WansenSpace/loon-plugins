/*
 * 闲鱼 (Goofish) 深度去广告与页面精简脚本 V1.1 (Loon 3.5+ Script V2)
 * 仓库：https://github.com/WansenSpace/loon-plugins
 * 升级要点 (V1.1)：
 *   - 高频 rule.config、item.buy.feeds/my.feeds/awesome.get 及 search.shade/home.welcome 等已下沉至插件原生 0-JS response.json.jq
 *   - 全量响应分支强制 { bodyChanged, stateChanged } 双脏标记：无实际修改一律 return $done({}) 零回写跳过
 *   - trade.full.info 等高频大包接口前置关键字预检，免 JSON.parse 极速早退
 *   - STRATEGY_CACHE_KEY 写盘前对比已存内容与 12h 刷新窗口，杜绝重复 I/O
 *   - blankOutRenderNode 改为显式栈迭代，避免深层递归爆栈
 */

(function () {
  const url = (typeof $request !== "undefined" && $request && $request.url) ? String($request.url) : "";
  const lowerUrl = url.toLowerCase();
  // 阿里 CDN 官方 67 字节 2x2 纯透明 PNG（Alpha=0，自带 Cache-Control: max-age=31536000 供闲鱼本地磁盘强缓存）
  const BLANK_IMG = "https://gw.alicdn.com/imgextra/i4/O1CN01CYtPWu1MUBqQAUK9D_!!6000000001437-2-tps-2-2.png";
  const STRATEGY_CACHE_KEY = "xianyu_strategy_clean_v3";
  const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天有效
  const CACHE_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 小时内同内容跳过重复写盘

  function hasApi(name) {
    const n = name.toLowerCase();
    return lowerUrl.includes(`/${n}/`) || lowerUrl.includes(`/${n}?`) || lowerUrl.endsWith(`/${n}`);
  }

  // ==================== 阶段 A：http-request 毫秒级本地瞬时回放 ====================
  if (typeof $response === "undefined") {
    if (hasApi("mtop.taobao.idle.user.strategy.list") && typeof $persistentStore !== "undefined") {
      try {
        const rawCache = $persistentStore.read(STRATEGY_CACHE_KEY);
        if (rawCache) {
          const parsed = JSON.parse(rawCache);
          const now = Date.now();
          if (
            parsed &&
            parsed.body &&
            typeof parsed.ts === "number" &&
            now - parsed.ts >= 0 &&
            now - parsed.ts < CACHE_TTL_MS
          ) {
            return $done({
              response: {
                status: 200,
                headers: {
                  "Content-Type": "application/json;charset=UTF-8"
                },
                body: parsed.body
              }
            });
          }
        }
      } catch (e) {}
    }
    return $done({});
  }

  // ==================== 阶段 B：http-response 响应体精细净化 ====================
  const rawBody = $response ? $response.body : null;
  if (!rawBody || typeof rawBody !== "string") {
    return $done({});
  }

  // 免 JSON.parse 极速早退：针对仅操作特定字段的高频/大包接口，缺失目标键时直接零回写透传
  if (
    (hasApi("mtop.taobao.idle.trade.full.info") ||
      hasApi("mtop.taobao.idle.local.flow.plat.section") ||
      hasApi("mtop.taobao.idle.local.home.top")) &&
    !rawBody.includes("components")
  ) {
    return $done({});
  }
  if (
    (hasApi("mtop.taobao.idle.home.whale.modulet") ||
      hasApi("mtop.taobao.idle.fun.follow.feed.list") ||
      hasApi("mtop.taobao.idle.fun.follow.often.visit") ||
      hasApi("mtop.taobao.idlehome.home.newitem.page") ||
      hasApi("mtop.taobao.idle.local.home")) &&
    !rawBody.includes("sections")
  ) {
    return $done({});
  }
  if (hasApi("mtop.taobao.idlehome.widget.refresh.get") && !rawBody.includes("homeTopList")) {
    return $done({});
  }
  if (hasApi("mtop.taobao.idlehome.magic.home.page.list") && !rawBody.includes("topList")) {
    return $done({});
  }
  if (hasApi("mtop.taobao.idlehome.home.community") && !rawBody.includes("feedsList")) {
    return $done({});
  }
  if (hasApi("mtop.taobao.idle.item.recommend.tab") && !rawBody.includes("tabList")) {
    return $done({});
  }
  if (
    hasApi("mtop.taobao.idle.item.recommend.list") &&
    !rawBody.includes("cardList") &&
    !rawBody.includes("hasMore")
  ) {
    return $done({});
  }
  if (
    (hasApi("mtop.taobao.idlemtopsearch.item.search.activate") ||
      hasApi("mtop.taobao.idlemtopsearch.search.activate.tablist") ||
      hasApi("mtop.taobao.idlemtopsearch.search.discover")) &&
    !rawBody.includes("cardList") &&
    !rawBody.includes("tabList") &&
    !rawBody.includes("resultList")
  ) {
    return $done({});
  }
  if (
    hasApi("mtop.taobao.idlemtopsearch.search") &&
    !rawBody.includes("resultList") &&
    !rawBody.includes("resultPrefixBar") &&
    !rawBody.includes("topList")
  ) {
    return $done({});
  }
  if (hasApi("mtop.taobao.idle.rule.config") && !rawBody.includes("idleRuleInfo")) {
    return $done({});
  }

  let obj;
  try {
    obj = JSON.parse(rawBody);
  } catch (e) {
    return $done({});
  }
  if (!obj || typeof obj !== "object") {
    return $done({});
  }

  const dataWasString = typeof obj.data === "string";
  if (dataWasString) {
    try {
      obj.data = JSON.parse(obj.data);
    } catch (e) {
      return $done({});
    }
  }
  if (!obj.data || typeof obj.data !== "object") {
    return $done({});
  }

  const d = obj.data;
  const state = { bodyChanged: false, stateChanged: false };
  let customHeaders = null;

  function hasOwn(target, key) {
    return Object.prototype.hasOwnProperty.call(target, key);
  }

  function isEmptyPlainObject(val) {
    return Boolean(val) && typeof val === "object" && !Array.isArray(val) && Object.keys(val).length === 0;
  }

  function setProp(target, key, value) {
    if (!target || typeof target !== "object") return false;
    if (hasOwn(target, key) && target[key] === value) return false;
    target[key] = value;
    return true;
  }

  function deleteProp(target, key) {
    if (!target || typeof target !== "object" || !hasOwn(target, key)) return false;
    delete target[key];
    return true;
  }

  function clearArrayProp(target, key) {
    if (!target || typeof target !== "object") return false;
    const arr = target[key];
    if (!Array.isArray(arr) || arr.length === 0) return false;
    target[key] = [];
    return true;
  }

  function filterArrayProp(target, key, predicate) {
    if (!target || typeof target !== "object") return false;
    const arr = target[key];
    if (!Array.isArray(arr) || arr.length === 0) return false;
    const next = arr.filter(predicate);
    if (next.length === arr.length) return false;
    target[key] = next;
    return true;
  }

  function buildNoStoreHeaders(origHeaders) {
    if (!origHeaders || typeof origHeaders !== "object") return null;
    const out = {};
    const keys = Object.keys(origHeaders);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k.toLowerCase() === "cache-control") continue;
      out[k] = origHeaders[k];
    }
    out["Cache-Control"] = "no-store";
    return out;
  }

  // 显式栈迭代替换透明图并清空文案/跳转，返回是否发生实际变更
  function blankOutRenderNode(root) {
    if (!root || typeof root !== "object") return false;
    let changed = false;
    const stack = [{ node: root, depth: 0 }];
    while (stack.length > 0) {
      const item = stack.pop();
      const node = item.node;
      const depth = item.depth;
      if (!node || typeof node !== "object" || depth > 8) continue;
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const val = node[k];
        if (typeof val === "string") {
          if (
            /^(img|iosImg|androidImg|icon|pic|bg|lottie|apng|gif|video|image|avatar|atmosphere)/i.test(k) ||
            /^https?:\/\/.*\.(png|apng|jpg|jpeg|webp|gif|svga|json)(\?|$)/i.test(val)
          ) {
            if (val !== BLANK_IMG) {
              node[k] = BLANK_IMG;
              changed = true;
            }
          } else if (/^(targetUrl|jumpUrl|url|link|scheme)$/i.test(k)) {
            if (val !== "") {
              node[k] = "";
              changed = true;
            }
          } else if (/^(text|title|subTitle|desc|bubble|tip|tips|tag|btnText|buttonText)$/i.test(k)) {
            if (val !== "") {
              node[k] = "";
              changed = true;
            }
          }
        } else if (val && typeof val === "object" && k !== "general" && k !== "trackParams") {
          stack.push({ node: val, depth: depth + 1 });
        }
      }
    }
    return changed;
  }

  function serializeObj() {
    if (dataWasString) {
      obj.data = JSON.stringify(obj.data);
    }
    return JSON.stringify(obj);
  }

  function finish(bodyOverride) {
    if (!state.bodyChanged) {
      return $done({});
    }
    const outBody = bodyOverride !== undefined ? bodyOverride : serializeObj();
    const result = { body: outBody };
    if (customHeaders) {
      result.headers = customHeaders;
    }
    return $done(result);
  }

  try {
    // 1. 订单详情页底部推荐流移除（仅保留订单状态、收货地址与订单信息；高频优先匹配）
    if (hasApi("mtop.taobao.idle.trade.full.info")) {
      const keepRenders = new Set(["orderStatusVO", "addressInfoVO", "orderInfoVO"]);
      if (filterArrayProp(d, "components", (c) => c && keepRenders.has(c.render))) {
        state.bodyChanged = true;
      }
      return finish();
    }

    // 2. 「我的」页面深度精简 (mtop.idle.user.page.my.adapter)
    if (hasApi("mtop.idle.user.page.my.adapter") || hasApi("mtop.taobao.idle.user.page.my.adapter")) {
      if (d.container && typeof d.container === "object") {
        if (
          filterArrayProp(d.container, "sections", (sec) => {
            if (!sec || typeof sec !== "object") return false;
            const tpl = sec.template && typeof sec.template.name === "string" ? sec.template.name : "";
            const biz = typeof sec.sectionBizCode === "string" ? sec.sectionBizCode : "";

            if (/(appraise|recycle|tool|entry|slider|banner|community|wonderful|activity|game|coin|feeds|guess|market)/i.test(tpl)) {
              return false;
            }
            if (/(appraise|recycle|tool|entry|slider|banner|community|wonderful|activity|game|coin|feeds|guess|market)/i.test(biz)) {
              return false;
            }

            if (/^my_fy\d+_(header|user_info|trade)$/i.test(tpl)) {
              return true;
            }
            if (/^(head|header|user|user_info|trade)/i.test(biz)) {
              return true;
            }
            return false;
          })
        ) {
          state.bodyChanged = true;
        }
        if (Array.isArray(d.container.sections)) {
          const dropItemKeys = ["recycle", "appraise", "tool", "tools", "card", "coin"];
          for (let i = 0; i < d.container.sections.length; i++) {
            const sec = d.container.sections[i];
            if (sec && sec.item && typeof sec.item === "object") {
              for (let j = 0; j < dropItemKeys.length; j++) {
                if (deleteProp(sec.item, dropItemKeys[j])) {
                  state.bodyChanged = true;
                }
              }
            }
          }
        }
      }

      if (hasOwn(d, "ability") && (!Array.isArray(d.ability) || d.ability.length > 0)) {
        d.ability = [];
        state.bodyChanged = true;
      }
      if (deleteProp(d, "feeds")) state.bodyChanged = true;
      if (deleteProp(d, "recommend")) state.bodyChanged = true;
      if (deleteProp(d, "bottomSections")) state.bodyChanged = true;
      return finish();
    }

    // 3. 首页悬浮广告、弹窗与闲鱼币签到入口策略 (user.strategy.list)
    // 双脏标记：仅当内容变化或距上次写盘 >= 12h 才写入 $persistentStore，杜绝重复写盘 I/O
    if (hasApi("mtop.taobao.idle.user.strategy.list")) {
      let hasCoinEntrance = false;
      if (
        filterArrayProp(d, "strategies", (s) => {
          if (!s) return false;
          const t = String(s.type || "");
          return t === "BIZ_PUBLISH_BALL" || s.bizType === "publish" || t.includes("IDLE_COIN_ENTRANCE");
        })
      ) {
        state.bodyChanged = true;
      }
      if (Array.isArray(d.strategies)) {
        for (let i = 0; i < d.strategies.length; i++) {
          const s = d.strategies[i];
          if (!s) continue;
          const t = String(s.type || "");
          if (t.includes("IDLE_COIN_ENTRANCE")) {
            hasCoinEntrance = true;
            if (s.data && typeof s.data === "object") {
              if (s.data.renderMap && blankOutRenderNode(s.data.renderMap)) {
                state.bodyChanged = true;
              }
              if (s.data.materialAttributes && blankOutRenderNode(s.data.materialAttributes)) {
                state.bodyChanged = true;
              }
            }
          }
        }
      }
      if (clearArrayProp(d, "popupStrategies")) state.bodyChanged = true;
      if (clearArrayProp(d, "floatStrategies")) state.bodyChanged = true;

      if (hasCoinEntrance && typeof $persistentStore !== "undefined") {
        const cacheBody = state.bodyChanged ? serializeObj() : rawBody;
        const now = Date.now();
        let shouldWrite = true;
        try {
          const existingRaw = $persistentStore.read(STRATEGY_CACHE_KEY);
          if (existingRaw) {
            const existing = JSON.parse(existingRaw);
            if (
              existing &&
              existing.body === cacheBody &&
              typeof existing.ts === "number" &&
              now - existing.ts >= 0 &&
              now - existing.ts < CACHE_REFRESH_INTERVAL_MS
            ) {
              shouldWrite = false;
            }
          }
        } catch (e) {}

        if (shouldWrite) {
          try {
            $persistentStore.write(JSON.stringify({ ts: now, body: cacheBody }), STRATEGY_CACHE_KEY);
            state.stateChanged = true;
          } catch (e) {}
        }
        return finish(state.bodyChanged ? cacheBody : undefined);
      }
      return finish();
    }

    // 4. 开屏广告（同步 + 异步预取 + 同城开屏）：清空素材池并写回空缓存
    if (
      hasApi("mtop.taobao.idlecommerce.splash.ads") ||
      hasApi("mtop.taobao.idlecommerce.splash.async.ads") ||
      hasApi("mtop.taobao.idle.local.splash")
    ) {
      if (!hasOwn(d, "adMap") || !isEmptyPlainObject(d.adMap)) {
        d.adMap = {};
        state.bodyChanged = true;
      }
      if (!hasOwn(d, "cacheAdInfo") || d.cacheAdInfo !== null) {
        d.cacheAdInfo = null;
        state.bodyChanged = true;
      }
      if (!hasOwn(d, "realTimeAd") || d.realTimeAd !== null) {
        d.realTimeAd = null;
        state.bodyChanged = true;
      }
      if (clearArrayProp(d, "dspList")) state.bodyChanged = true;
      if (clearArrayProp(d, "ads")) state.bodyChanged = true;
      if (clearArrayProp(d, "adList")) state.bodyChanged = true;
      if (clearArrayProp(d, "materials")) state.bodyChanged = true;
      if (state.bodyChanged && $response && $response.headers) {
        customHeaders = buildNoStoreHeaders($response.headers);
      }
      return finish();
    }

    // 5. 首页主信息流与顶部金刚区净化 (home.nextfresh)
    if (hasApi("mtop.taobao.idlehome.home.nextfresh")) {
      if (deleteProp(d, "bannerReturnDO")) state.bodyChanged = true;
      if (d.widgetReturnDO && typeof d.widgetReturnDO === "object") {
        if (setProp(d.widgetReturnDO, "homeDynamicIcon", "false")) {
          state.bodyChanged = true;
        }
      }
      if (filterArrayProp(d, "homeTopList", (item) => item && item.sectionType === "kingkongDo")) {
        state.bodyChanged = true;
      }
      if (Array.isArray(d.homeTopList)) {
        for (let i = 0; i < d.homeTopList.length; i++) {
          const item = d.homeTopList[i];
          if (item && typeof item === "object" && hasOwn(item, "homeDynamicIcon") && item.homeDynamicIcon !== "false") {
            item.homeDynamicIcon = "false";
            state.bodyChanged = true;
          }
        }
      }
      const badTemplates = new Set([
        "fish_home_advertise_card_d4",
        "fish_home_yunying_card_d3",
        "fish_home_feeds_pager_banner",
        "idlefish_seafood_market",
        "fish_home_chat_room",
        "idlefish_home_industry_mini_app_card"
      ]);
      if (
        filterArrayProp(d, "sections", (sec) => {
          if (!sec || typeof sec !== "object") return false;
          const tpl = sec.template && typeof sec.template.name === "string" ? sec.template.name : "";
          const bizType = sec.data && sec.data.bizType;
          const cardTypeVal = sec.data && sec.data.cardTypeValue;
          const clickCardType = sec.data && sec.data.clickParam && sec.data.clickParam.args && sec.data.clickParam.args.cardType;

          if (bizType === "AD" || bizType === "homepage" || cardTypeVal === "AdCard") return false;
          if (clickCardType === "mamaAD" || clickCardType === "homeMultiBanner" || clickCardType === "banner") return false;
          if (badTemplates.has(tpl) || tpl.includes("advertise") || tpl.includes("yunying") || tpl.includes("banner")) return false;

          if (
            cardTypeVal === "Item" ||
            bizType === "item" ||
            tpl === "idlefish_home_new_commodity_card" ||
            tpl.includes("fish_home_tags_item_card")
          ) {
            return true;
          }
          return false;
        })
      ) {
        state.bodyChanged = true;
      }
      return finish();
    }

    // 6. 首页顶栏标签与右上角挂件清理 (home.circle.list，同时兼容 fy26 顶层 headList 与旧版 next.headList)
    if (hasApi("mtop.taobao.idlehome.home.circle.list")) {
      const allowedHeadBiz = new Set(["main", "market", "IDLE_CIRCLE"]);
      const cleanHeadList = (container, key) => {
        if (filterArrayProp(container, key, (item) => item && allowedHeadBiz.has(item.bizCode))) {
          state.bodyChanged = true;
        }
        const list = container[key];
        if (Array.isArray(list)) {
          for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (item && item.showInfo && typeof item.showInfo === "object") {
              if (deleteProp(item.showInfo, "rightTagImage")) state.bodyChanged = true;
              if (deleteProp(item.showInfo, "titleImage")) state.bodyChanged = true;
              if (deleteProp(item.showInfo, "atmosphereImageUrl")) state.bodyChanged = true;
            }
          }
        }
      };

      const cleanCircleList = (list) => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          if (!item || typeof item !== "object") continue;
          if (item.showType && item.showType !== "text") {
            item.showType = "text";
            state.bodyChanged = true;
          }
          if (item.showInfo && typeof item.showInfo === "object") {
            if (deleteProp(item.showInfo, "titleImage")) state.bodyChanged = true;
            if (deleteProp(item.showInfo, "atmosphereImageUrl")) state.bodyChanged = true;
          }
        }
      };

      cleanHeadList(d, "headList");
      if (d.next && typeof d.next === "object") {
        cleanHeadList(d.next, "headList");
      }
      cleanCircleList(d.circleList);
      if (d.next && typeof d.next === "object") {
        cleanCircleList(d.next.circleList);
      }

      const dropKeys = ["rightButton", "rightIcon", "signEntry", "coinEntry", "coinInfo", "signInfo", "pendant", "floatIcon"];
      for (let i = 0; i < dropKeys.length; i++) {
        const key = dropKeys[i];
        if (deleteProp(d, key)) state.bodyChanged = true;
        if (d.next && typeof d.next === "object" && deleteProp(d.next, key)) state.bodyChanged = true;
      }
      return finish();
    }

    // 7. 首页金刚区刷新接口 (widget.refresh.get)
    if (hasApi("mtop.taobao.idlehome.widget.refresh.get")) {
      if (filterArrayProp(d, "homeTopList", (item) => item && item.sectionType === "kingkongDo")) {
        state.bodyChanged = true;
      }
      return finish();
    }

    // 8. 首页小组件挂载容器 (whale.modulet)
    if (hasApi("mtop.taobao.idle.home.whale.modulet")) {
      if (d.container && typeof d.container === "object" && clearArrayProp(d.container, "sections")) {
        state.bodyChanged = true;
      }
      if (clearArrayProp(d, "sections")) state.bodyChanged = true;
      return finish();
    }

    // 9. 搜索结果页信息流广告过滤（同时兼容 acs 与 g-acs 网关）
    if (hasApi("mtop.taobao.idlemtopsearch.search")) {
      const badSearchTemplates = new Set([
        "idlefish_seafood_vote",
        "idlefish_search_card_category_select",
        "idlefish_search_spu_market_publish"
      ]);
      if (
        filterArrayProp(d, "resultList", (el) => {
          if (!el || typeof el !== "object") return false;
          const tpl = el.data && el.data.template && el.data.template.name;
          if (tpl && badSearchTemplates.has(tpl)) return false;

          const ex = el.data && el.data.item && el.data.item.main && el.data.item.main.exContent;
          if (ex) {
            if (ex.isAliMaMaAD === true || ex.isAliMaMaAD === "true") return false;
            const dislikeBiz =
              ex.dislikeFeedback &&
              ex.dislikeFeedback.clickParam &&
              ex.dislikeFeedback.clickParam.args &&
              ex.dislikeFeedback.clickParam.args.bizType;
            if (dislikeBiz === "ad") return false;
          }
          return true;
        })
      ) {
        state.bodyChanged = true;
      }
      if (deleteProp(d, "resultPrefixBar")) state.bodyChanged = true;
      if (clearArrayProp(d, "topList")) state.bodyChanged = true;
      return finish();
    }

    // 10. 搜索激活页热搜词与搜索发现推广清理
    if (
      hasApi("mtop.taobao.idlemtopsearch.item.search.activate") ||
      hasApi("mtop.taobao.idlemtopsearch.search.activate.tablist") ||
      hasApi("mtop.taobao.idlemtopsearch.search.discover")
    ) {
      if (clearArrayProp(d, "cardList")) state.bodyChanged = true;
      if (clearArrayProp(d, "tabList")) state.bodyChanged = true;
      if (clearArrayProp(d, "resultList")) state.bodyChanged = true;
      return finish();
    }

    // 11. 商品详情页底部推荐标签与列表、消息页推荐用户精简
    if (hasApi("mtop.taobao.idle.item.recommend.tab")) {
      if (Array.isArray(d.tabList)) {
        for (let i = 0; i < d.tabList.length; i++) {
          const t = d.tabList[i];
          if (t && typeof t === "object" && (!hasOwn(t, "tabName") || t.tabName !== "")) {
            t.tabName = "";
            state.bodyChanged = true;
          }
        }
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idle.item.recommend.list")) {
      if (hasOwn(d, "cardList") && (!Array.isArray(d.cardList) || d.cardList.length > 0)) {
        d.cardList = [];
        state.bodyChanged = true;
      }
      if (hasOwn(d, "hasMore")) {
        const nextHasMore = typeof d.hasMore === "string" ? "false" : false;
        if (d.hasMore !== nextHasMore) {
          d.hasMore = nextHasMore;
          state.bodyChanged = true;
        }
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idle.playboy.recommend")) {
      const alreadyClean =
        !Array.isArray(d) &&
        Array.isArray(d.recommends) &&
        d.recommends.length === 0 &&
        Array.isArray(d.items) &&
        d.items.length === 0 &&
        d.next === false &&
        Object.keys(d).length === 3;
      if (!alreadyClean) {
        obj.data = { recommends: [], items: [], next: false };
        state.bodyChanged = true;
      }
      return finish();
    }

    // 12. 关注流、社区、新发、魔方页与同城页面广告过滤
    if (hasApi("mtop.taobao.idle.fun.follow.feed.list")) {
      if (filterArrayProp(d, "sections", (s) => s && s.cardType === 2001)) {
        state.bodyChanged = true;
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idle.fun.follow.often.visit")) {
      if (clearArrayProp(d, "sections")) state.bodyChanged = true;
      return finish();
    }

    if (hasApi("mtop.taobao.idlehome.home.community")) {
      if (
        filterArrayProp(d, "feedsList", (item) => {
          const name = item && item.template && item.template.name;
          return name === "idlefish_home_new_commodity_card" || name === "idlefish_home_new_content_card";
        })
      ) {
        state.bodyChanged = true;
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idlehome.home.newitem.page")) {
      if (
        filterArrayProp(d, "sections", (item) => {
          const ct = item && item.data && item.data.clickParam && item.data.clickParam.args && item.data.clickParam.args.cardType;
          return ct !== "banner" && ct !== "mamaAD";
        })
      ) {
        state.bodyChanged = true;
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idlehome.magic.home.page.list")) {
      if (deleteProp(d, "topList")) state.bodyChanged = true;
      return finish();
    }

    if (hasApi("mtop.taobao.idle.local.home")) {
      if (
        filterArrayProp(d, "sections", (item) => {
          if (!item) return false;
          if (item.data && item.data.bizType === "AD") return false;
          if (item.template && item.template.cardEnum === "ads") return false;
          return true;
        })
      ) {
        state.bodyChanged = true;
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idle.local.flow.plat.section")) {
      if (
        d.data &&
        typeof d.data === "object" &&
        filterArrayProp(d.data, "components", (c) => {
          if (!c) return false;
          if (c.key === "fish_home_activity_enter_cardV1") return false;
          const name = c.data && c.data.template && c.data.template.name;
          return typeof name === "string" ? name.includes("fish_city_kingkong") : true;
        })
      ) {
        state.bodyChanged = true;
      }
      return finish();
    }

    if (hasApi("mtop.taobao.idle.local.home.top")) {
      if (
        d.data &&
        typeof d.data === "object" &&
        filterArrayProp(d.data, "components", (c) => c && c.key === "fish_home_second_stage_top_cardV3")
      ) {
        state.bodyChanged = true;
      }
      return finish();
    }

    // 13. 兜底分支（正常已由 V1.1 原生 0-JS response.json.jq 处理，仅防旧插件缓存或外部直调）
    if (hasApi("mtop.taobao.idle.rule.config")) {
      if (filterArrayProp(d, "idleRuleInfo", (r) => r && r.type !== "shake")) {
        state.bodyChanged = true;
      }
      return finish();
    }

    if (
      hasApi("mtop.taobao.idle.item.buy.feeds") ||
      hasApi("mtop.idle.user.page.my.feeds") ||
      hasApi("mtop.taobao.idle.user.page.my.feeds") ||
      hasApi("mtop.taobao.wireless.home.xianyu.my.awesome.get") ||
      hasApi("mtop.taobao.wireless.home.xianyu.awesome.get")
    ) {
      const alreadyClean =
        !Array.isArray(d) &&
        Array.isArray(d.sections) &&
        d.sections.length === 0 &&
        Array.isArray(d.cardList) &&
        d.cardList.length === 0 &&
        Array.isArray(d.itemList) &&
        d.itemList.length === 0 &&
        d.nextPage === "false" &&
        d.hasMore === "false" &&
        Object.keys(d).length === 5;
      if (!alreadyClean) {
        obj.data = { sections: [], cardList: [], itemList: [], nextPage: "false", hasMore: "false" };
        state.bodyChanged = true;
      }
      return finish();
    }

    if (
      hasApi("mtop.taobao.idle.home.welcome") ||
      hasApi("mtop.idle.idleadv.scene.restore") ||
      hasApi("mtop.taobao.idlehome.idle.coin.nextfresh") ||
      hasApi("mtop.taobao.idle.local.near.by.corner.info") ||
      hasApi("mtop.taobao.idlemtopsearch.search.shade") ||
      hasApi("mtop.taobao.idlemtopsearch.detailpage.search.shade")
    ) {
      if (!isEmptyPlainObject(d)) {
        obj.data = {};
        state.bodyChanged = true;
      }
      return finish();
    }
  } catch (err) {
    return $done({});
  }

  return $done({});
})();
