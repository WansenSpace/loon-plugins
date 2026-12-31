/*
 * 京东 (JD) 去广告与页面精简脚本 V3 (Loon 3.5+ http-request + http-response)
 * 仓库：https://github.com/WansenSpace/loon-plugins
 * V3 升级要点（对应插件 V1.1）：
 *   1. 「逛」Tab 双保险：请求阶段识别 Referer / x-referer-page / x-babel-actid 中的「逛」活动页（3LdUeBmbQLYm1FK7rnv7E2tLuNLS / accessScene=video / isDiscoveryStandalonePage=），直接回吐合法空信封防止骨架屏转圈；
 *   2. 弹窗/浮窗拦截：request 阶段新增拦截 POST body 传参的 queryPagePopWindow / babelGetGuideTips / superRedBagHome / fingerDanceHeartbeat；
 *   3. 首页与底栏裁剪：welcomeHome 新增悬浮窗/挂件/「东东」字段清理；新增 navigationConfig / bottomTab / getBottomTabInfo / homeTabConfig 裁剪底栏「逛」与「东东」（严格保留首页/消息/购物车/我的）；
 *   4. 「消息」推荐抽屉 & 「购物车」推荐榜单 & 「我的」推荐流：优雅置空推荐列表并置 hasMore/hasNext=false，保留核心业务列表与购物车商品/结算功能；
 *   5. 严格保持 changed/modified 布尔控制，未修改时零拷贝 $done({}) 原样透传。
 */

(function () {
  const BLOCKED_REQUEST_IDS = new Set([
    "searchboxword",
    "stationpullservice",
    "uniformrecommend0",
    "uniformrecommend6",
    "querypagepopwindow",
    "babelgetguidetips",
    "superredbaghome",
    "fingerdanceheartbeat"
  ]);

  const GUANG_EMPTY_ENVELOPE = JSON.stringify({
    code: "0",
    subCode: "0",
    msg: "",
    data: {},
    result: {},
    list: [],
    floors: [],
    hasMore: false,
    hasNext: false
  });

  const GUANG_REFERER_RE = /3LdUeBmbQLYm1FK7rnv7E2tLuNLS|accessScene=video|isDiscoveryStandalonePage=/i;

  function safeDecode(value) {
    if (typeof value !== "string") return "";
    try {
      return decodeURIComponent(value.replace(/\+/g, " "));
    } catch (e) {
      return value;
    }
  }

  function bodyToString(body) {
    if (typeof body === "string") return body;
    if (body && typeof body === "object" && typeof body.byteLength === "number" && typeof TextDecoder !== "undefined") {
      try {
        return new TextDecoder("utf-8").decode(body);
      } catch (e) {
        return "";
      }
    }
    return "";
  }

  function getHeaderCaseInsensitive(headers, names) {
    if (!headers || typeof headers !== "object") return "";
    const targets = new Set(names.map((n) => n.toLowerCase()));
    for (const key of Object.keys(headers)) {
      if (targets.has(String(key).toLowerCase())) {
        const val = headers[key];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return String(val).trim();
        }
      }
    }
    return "";
  }

  function isGuangH5Request(req) {
    if (!req || typeof req !== "object") return false;
    const headers = req.headers;
    const ref = getHeaderCaseInsensitive(headers, ["referer", "x-referer-page", "x-babel-actid"]);
    return Boolean(ref && GUANG_REFERER_RE.test(ref));
  }

  function extractFunctionId(req) {
    if (!req || typeof req !== "object") return "";

    const url = typeof req.url === "string" ? req.url : "";
    if (url) {
      const urlMatch = url.match(/[?&]functionId=([^&#]+)/i);
      if (urlMatch && urlMatch[1]) {
        return safeDecode(urlMatch[1]).trim().toLowerCase();
      }
    }

    const headerVal = getHeaderCaseInsensitive(req.headers, [
      "functionid",
      "x-function-id",
      "x-jd-functionid"
    ]);
    if (headerVal) {
      return headerVal.toLowerCase();
    }

    const reqBody = bodyToString(req.body);
    if (!reqBody) return "";

    const trimmed = reqBody.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed.functionId === "string" && parsed.functionId.trim()) {
          return parsed.functionId.trim().toLowerCase();
        }
      } catch (e) {}
    }

    const bodyMatch = reqBody.match(/(?:^|[&?\s])functionId=([^&#\s]+)/i);
    if (bodyMatch && bodyMatch[1]) {
      return safeDecode(bodyMatch[1]).trim().toLowerCase();
    }

    return "";
  }

  function hasRecommendSceneHint(req) {
    if (!req || typeof req !== "object") return false;
    const url = typeof req.url === "string" ? req.url : "";
    const reqBody = bodyToString(req.body);
    const combined = `${url}\n${safeDecode(reqBody)}`;
    return /(?:cart|shoppingcart|msg|message|myjd|personinfo|order)/i.test(combined);
  }

  function pruneBottomNavArray(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return false;
    const KEEP_RE = /(?:首页|消息|购物车|我的|home|index|message|msg|cart|shopcart|mine|myjd|person)/i;
    const DROP_RE = /^(?:逛|逛逛|发现|视频|东东|guang|discovery|faxian|video|dongdong|ai)$/i;
    const DROP_SUB_RE = /(?:guangguang|dongdong|discovery|逛逛|东东)/i;
    let changed = false;
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      const item = arr[i];
      if (!item || typeof item !== "object") continue;
      const fields = [item.id, item.tabId, item.tabKey, item.key, item.code, item.name, item.title, item.label, item.text, item.functionId]
        .filter((v) => typeof v === "string" && v.trim() !== "")
        .map((v) => v.trim());
      if (fields.length === 0) continue;
      if (fields.some((f) => KEEP_RE.test(f))) continue;
      if (fields.some((f) => DROP_RE.test(f) || DROP_SUB_RE.test(f))) {
        arr.splice(i, 1);
        changed = true;
      }
    }
    return changed;
  }

  function pruneBottomNavContainer(root) {
    if (!root || typeof root !== "object") return false;
    let changed = false;
    const containerKeys = ["bottomBar", "tabBar", "tabs", "navigation", "navList", "tabList", "bottomTabs"];
    for (const target of [root, root.data, root.result]) {
      if (!target || typeof target !== "object") continue;
      for (const k of containerKeys) {
        if (Array.isArray(target[k]) && pruneBottomNavArray(target[k])) {
          changed = true;
        } else if (target[k] && typeof target[k] === "object") {
          for (const subK of ["list", "items", "tabs", "tabList"]) {
            if (Array.isArray(target[k][subK]) && pruneBottomNavArray(target[k][subK])) {
              changed = true;
            }
          }
        }
      }
    }
    return changed;
  }

  function clearRecommendEnvelope(obj) {
    if (!obj || typeof obj !== "object") return false;
    let modified = false;
    const listKeys = ["wareInfoList", "recommendList", "floors", "floorList", "list", "items", "cards", "dataList", "tabList"];
    for (const target of [obj, obj.data, obj.result]) {
      if (!target || typeof target !== "object") continue;
      for (const k of listKeys) {
        if (Array.isArray(target[k]) && target[k].length > 0) {
          target[k] = [];
          modified = true;
        }
      }
      if (target.hasMore === true) {
        target.hasMore = false;
        modified = true;
      }
      if (target.hasNext === true) {
        target.hasNext = false;
        modified = true;
      }
    }
    if (Array.isArray(obj.data) && obj.data.length > 0) {
      obj.data = [];
      modified = true;
    }
    return modified;
  }

  // ==================== 阶段 A：http-request 拦截 POST body 纯广告请求与「逛」H5 数据流 ====================
  if (typeof $response === "undefined") {
    const reqObj = typeof $request !== "undefined" ? $request : null;
    if (isGuangH5Request(reqObj)) {
      return $done({
        response: {
          status: 200,
          headers: {
            "Content-Type": "application/json;charset=UTF-8"
          },
          body: GUANG_EMPTY_ENVELOPE
        }
      });
    }
    const functionId = extractFunctionId(reqObj);
    if (functionId && BLOCKED_REQUEST_IDS.has(functionId)) {
      return $done({
        response: {
          status: 200,
          headers: {
            "Content-Type": "application/json;charset=UTF-8"
          },
          body: "{}"
        }
      });
    }
    return $done({});
  }

  // ==================== 阶段 B：http-response 响应体精细净化 ====================
  if (!$response || !$response.body) {
    return $done({});
  }

  const reqObj = typeof $request !== "undefined" ? $request : null;
  let functionId = extractFunctionId(reqObj);

  const TARGET_RESPONSE_IDS = new Set([
    "basicconfig",
    "deliverlayer",
    "ordertrackbusiness",
    "gettabhomeinfo",
    "myorderinfo",
    "personinfobusiness",
    "start",
    "welcomehome",
    "navigationconfig",
    "bottomtab",
    "getbottomtabinfo",
    "hometabconfig",
    "obtainrecommend",
    "msgrecommend",
    "messagerecommend",
    "airecommend",
    "cartrecommend",
    "querycartinfo"
  ]);

  const isUniformRecommend = /^uniformrecommend\d*$/i.test(functionId);

  // 若已明确提取到非目标 functionId，直接透传避免无谓 JSON.parse
  if (functionId && !TARGET_RESPONSE_IDS.has(functionId) && !isUniformRecommend) {
    return $done({});
  }

  let obj;
  try {
    obj = JSON.parse($response.body);
  } catch (e) {
    return $done({});
  }

  if (!obj || typeof obj !== "object") {
    return $done({});
  }

  // 若 $request.body 在响应阶段缺失，仅对结构特征 100% 唯一的 start / basicConfig 做安全兜底识别
  if (!functionId) {
    if (Array.isArray(obj.images) && Object.prototype.hasOwnProperty.call(obj, "showTimesDaily")) {
      functionId = "start";
    } else if (
      obj.data &&
      typeof obj.data === "object" &&
      (obj.data.JDMessage?.socketmonitor || obj.data.JDHttpToolKit?.httpdns)
    ) {
      functionId = "basicconfig";
    } else {
      return $done({});
    }
  }

  let modified = false;

  if (functionId === "basicconfig") {
    const socketmonitor = obj.data?.JDMessage?.socketmonitor;
    if (socketmonitor && typeof socketmonitor === "object") {
      if (
        Object.prototype.hasOwnProperty.call(socketmonitor, "isSocketEstablishedAhead") &&
        socketmonitor.isSocketEstablishedAhead !== 0
      ) {
        socketmonitor.isSocketEstablishedAhead = 0;
        modified = true;
      }
      if (
        Object.prototype.hasOwnProperty.call(socketmonitor, "isSocketReport") &&
        socketmonitor.isSocketReport !== 0
      ) {
        socketmonitor.isSocketReport = 0;
        modified = true;
      }
    }
    const httpdnsObj = obj.data?.JDHttpToolKit?.httpdns;
    if (
      httpdnsObj &&
      typeof httpdnsObj === "object" &&
      Object.prototype.hasOwnProperty.call(httpdnsObj, "httpdns") &&
      httpdnsObj.httpdns !== 0
    ) {
      httpdnsObj.httpdns = 0;
      modified = true;
    }
  } else if (functionId === "deliverlayer" || functionId === "ordertrackbusiness") {
    if (obj.bannerInfo) {
      delete obj.bannerInfo;
      modified = true;
    }
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const blocked = new Set(["banner", "jdDeliveryBanner"]);
      const filtered = obj.floors.filter((item) => !blocked.has(item?.mId));
      if (filtered.length !== obj.floors.length) {
        obj.floors = filtered;
        modified = true;
      }
    }
  } else if (functionId === "gettabhomeinfo") {
    if (obj.result?.iconInfo) {
      delete obj.result.iconInfo;
      modified = true;
    }
    if (obj.result?.roofTop) {
      delete obj.result.roofTop;
      modified = true;
    }
  } else if (functionId === "myorderinfo") {
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const blockedFloors = new Set(["bannerFloor", "bpDynamicFloor", "plusFloor"]);
      const newFloors = [];
      for (const floor of obj.floors) {
        if (blockedFloors.has(floor?.mId)) {
          modified = true;
          continue;
        }
        if (floor?.mId === "virtualServiceCenter") {
          if (Array.isArray(floor?.data?.virtualServiceCenters) && floor.data.virtualServiceCenters.length > 0) {
            for (const item of floor.data.virtualServiceCenters) {
              if (Array.isArray(item?.serviceList) && item.serviceList.length > 0) {
                const newCards = item.serviceList.filter((card) => card?.serviceTitle !== "精选特惠");
                if (newCards.length !== item.serviceList.length) {
                  item.serviceList = newCards;
                  modified = true;
                }
              }
            }
          }
        } else if (floor?.mId === "customerServiceFloor") {
          if (floor?.data?.moreText) {
            if (
              floor.data.moreIcon !== undefined ||
              floor.data.moreIcon_dark !== undefined ||
              floor.data.moreText !== " "
            ) {
              delete floor.data.moreIcon;
              delete floor.data.moreIcon_dark;
              floor.data.moreText = " ";
              modified = true;
            }
          }
        }
        newFloors.push(floor);
      }
      if (newFloors.length !== obj.floors.length) {
        obj.floors = newFloors;
      }
    }
  } else if (functionId === "personinfobusiness") {
    // 个人页面：移除广告楼层、悬浮挂件（「领大红包」/「东东」）及底部推荐/潮流好货/点评流
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const preservedCoreFloors = new Set([
        "basefloorinfo",
        "iconToolFloor",
        "keyToolsFloor",
        "newWalletIdFloor",
        "orderIdFloor",
        "userinfo",
        "customerServiceFloor",
        "virtualServiceCenter"
      ]);
      const blockedItems = new Set([
        "bigSaleFloor",
        "buyOften",
        "newAttentionCard",
        "newBigSaleFloor",
        "newStyleAttentionCard",
        "newsFloor",
        "noticeFloor",
        "recommendfloor",
        "recommendFloor",
        "trendFloor",
        "commentFloor",
        "dianpingFloor",
        "jingxuanFloor",
        "floatFloor",
        "redPacketFloat",
        "pendantFloor",
        "dongdongFloor",
        "guessYouLikeFloor",
        "hotRecommendFloor",
        "aiRecommendFloor",
        "bottomRecommendFloor"
      ]);
      const blockedPattern = /(?:recommend|trend|dianping|pendant|redpacket|hongbao|dongdong)/i;
      const sortLists = [
        "applezhushou",
        "lingjindouxin",
        "dongdongnongchangxin",
        "chongwangwang",
        "kehufuwu",
        "xianzhiguanjia",
        "wenyisheng",
        "jijianfuwu",
        "zhuanzuanhongbao",
        "huanletaojin"
      ];
      const sortSet = new Set(sortLists);
      const newFloors = [];

      for (const floor of obj.floors) {
        const mId = typeof floor?.mId === "string" ? floor.mId : "";
        if (mId && !preservedCoreFloors.has(mId) && (blockedItems.has(mId) || blockedPattern.test(mId))) {
          modified = true;
          continue;
        }
        if (mId === "basefloorinfo") {
          const data = floor.data;
          if (data) {
            for (const delKey of [
              "commonPopup",
              "commonPopup_dynamic",
              "floatLayer",
              "redPacketFloat",
              "pendant",
              "floating",
              "dongdongFloat",
              "activityFloat"
            ]) {
              if (data[delKey]) {
                delete data[delKey];
                modified = true;
              }
            }
            if (Array.isArray(data.commonTips) && data.commonTips.length > 0) {
              data.commonTips = [];
              modified = true;
            }
            if (Array.isArray(data.commonWindows) && data.commonWindows.length > 0) {
              data.commonWindows = [];
              modified = true;
            }
          }
        } else if (mId === "iconToolFloor") {
          const nodes = floor?.data?.nodes;
          if (Array.isArray(nodes) && nodes.length > 0) {
            for (const idx of [0, 1]) {
              if (Array.isArray(nodes[idx]) && nodes[idx].length > 0) {
                const orig = nodes[idx];
                const sorted = orig
                  .filter((item) => sortSet.has(item?.functionId))
                  .sort((a, b) => sortLists.indexOf(a?.functionId) - sortLists.indexOf(b?.functionId));
                const changed =
                  sorted.length !== orig.length || sorted.some((item, i) => item !== orig[i]);
                if (changed) {
                  nodes[idx] = sorted;
                  modified = true;
                }
              }
            }
          }
        } else if (mId === "orderIdFloor") {
          if (Array.isArray(floor?.data?.commentRemindInfo?.infos) && floor.data.commentRemindInfo.infos.length > 0) {
            floor.data.commentRemindInfo.infos = [];
            modified = true;
          }
        } else if (mId === "userinfo") {
          if (floor?.data?.newPlusBlackCard) {
            delete floor.data.newPlusBlackCard;
            modified = true;
          }
        }
        newFloors.push(floor);
      }
      if (newFloors.length !== obj.floors.length) {
        obj.floors = newFloors;
      }
    }
  } else if (functionId === "start") {
    if (Array.isArray(obj.images) && obj.images.length > 0) {
      obj.images = [];
      modified = true;
    }
    if (obj.showTimesDaily) {
      obj.showTimesDaily = 0;
      modified = true;
    }
  } else if (functionId === "welcomehome") {
    if (Array.isArray(obj.floorList) && obj.floorList.length > 0) {
      const delItems = new Set([
        "bottomXview",
        "float",
        "floatLayer",
        "pendant",
        "floating",
        "homeFloat",
        "dongdong",
        "aiFloat",
        "liveFloat",
        "bottomFloat",
        "redPacketFloat",
        "redPacket",
        "bubble",
        "photoCeiling",
        "ruleFloat",
        "searchIcon",
        "topRotate",
        "tabBarAtmosphere"
      ]);
      const filtered = obj.floorList.filter((item) => !delItems.has(item?.type));
      if (filtered.length !== obj.floorList.length) {
        obj.floorList = filtered;
        modified = true;
      }
    }
    if (Array.isArray(obj.webViewFloorList) && obj.webViewFloorList.length > 0) {
      obj.webViewFloorList = [];
      modified = true;
    }
    for (const key of ["floatInfo", "floatLayer", "pendantInfo", "pendant", "floating", "dongdong", "aiAssistant", "bottomFloat", "guideInfo", "popWindow"]) {
      if (obj[key]) {
        delete obj[key];
        modified = true;
      }
    }
    if (pruneBottomNavContainer(obj)) {
      modified = true;
    }
  } else if (
    functionId === "navigationconfig" ||
    functionId === "bottomtab" ||
    functionId === "getbottomtabinfo" ||
    functionId === "hometabconfig"
  ) {
    if (pruneBottomNavContainer(obj)) {
      modified = true;
    }
  } else if (
    functionId === "obtainrecommend" ||
    functionId === "msgrecommend" ||
    functionId === "messagerecommend" ||
    functionId === "airecommend" ||
    functionId === "cartrecommend" ||
    (isUniformRecommend && hasRecommendSceneHint(reqObj))
  ) {
    if (clearRecommendEnvelope(obj)) {
      modified = true;
    }
  } else if (functionId === "querycartinfo") {
    // 购物车扩展推荐区块：仅清理推荐榜单、优惠福利与精选好物，严禁误伤购物车商品与结算字段
    for (const key of ["recommendRank", "rankList", "recommendList", "welfareInfo", "selectedGoods", "guessYouLike"]) {
      if (Array.isArray(obj[key]) && obj[key].length > 0) {
        obj[key] = [];
        modified = true;
      } else if (obj[key] && typeof obj[key] === "object") {
        delete obj[key];
        modified = true;
      }
    }
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const dropCartFloorRe = /(?:recommend|rank|welfare|benefit|selectedgoods|精选好物|推荐榜单|优惠福利)/i;
      const filtered = obj.floors.filter((f) => {
        const label = `${f?.mId || ""} ${f?.type || ""} ${f?.title || ""}`;
        return !dropCartFloorRe.test(label);
      });
      if (filtered.length !== obj.floors.length) {
        obj.floors = filtered;
        modified = true;
      }
    }
  }

  if (!modified) {
    return $done({});
  }

  try {
    return $done({ body: JSON.stringify(obj) });
  } catch (e) {
    return $done({});
  }
})();
