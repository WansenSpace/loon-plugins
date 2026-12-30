/*
 * 京东 (JD) 去广告与页面精简脚本 V2 (Loon 3.5+ http-request + http-response)
 * 仓库：https://github.com/WansenSpace/loon-plugins
 * V2 升级要点：
 *   1. 支持从 URL 任意位置 query (?functionId= / &functionId=)、请求头及 POST 请求体 (form-urlencoded / JSON) 提取 functionId
 *   2. 支持 http-request 阶段拦截 POST 请求体传递的 searchBoxWord / stationPullService / uniformRecommend0 / uniformRecommend6
 *   3. 支持 http-response 阶段净化 basicConfig（POST 兜底路径）与 7 大去广告 functionId（含 start / basicConfig 兜底特征识别）
 *   4. 全量容错防护：空响应/空 body、非 JSON 与未修改场景直接 $done({}) 原样透传
 */

(function () {
  const BLOCKED_REQUEST_IDS = new Set([
    "searchboxword",
    "stationpullservice",
    "uniformrecommend0",
    "uniformrecommend6"
  ]);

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

  // ==================== 阶段 A：http-request 拦截 POST body 纯广告请求 ====================
  if (typeof $response === "undefined") {
    const reqObj = typeof $request !== "undefined" ? $request : null;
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
    "welcomehome"
  ]);

  // 若已明确提取到非目标 functionId，直接透传避免无谓 JSON.parse
  if (functionId && !TARGET_RESPONSE_IDS.has(functionId)) {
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
    // 关闭 socket 预建连/上报与 HTTPDNS（兜底 POST body 路径）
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
    // 物流页面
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
    // 新品页面
    if (obj.result?.iconInfo) {
      delete obj.result.iconInfo;
      modified = true;
    }
    if (obj.result?.roofTop) {
      delete obj.result.roofTop;
      modified = true;
    }
  } else if (functionId === "myorderinfo") {
    // 订单页面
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
    // 个人页面
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const blockedItems = new Set([
        "bigSaleFloor",
        "buyOften",
        "newAttentionCard",
        "newBigSaleFloor",
        "newStyleAttentionCard",
        "newsFloor",
        "noticeFloor",
        "recommendfloor"
      ]);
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
        if (blockedItems.has(floor?.mId)) {
          modified = true;
          continue;
        }
        if (floor?.mId === "basefloorinfo") {
          const data = floor.data;
          if (data) {
            if (data.commonPopup) {
              delete data.commonPopup;
              modified = true;
            }
            if (data.commonPopup_dynamic) {
              delete data.commonPopup_dynamic;
              modified = true;
            }
            if (Array.isArray(data.commonTips) && data.commonTips.length > 0) {
              data.commonTips = [];
              modified = true;
            }
            if (Array.isArray(data.commonWindows) && data.commonWindows.length > 0) {
              data.commonWindows = [];
              modified = true;
            }
            if (data.floatLayer) {
              delete data.floatLayer;
              modified = true;
            }
          }
        } else if (floor?.mId === "iconToolFloor") {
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
        } else if (floor?.mId === "orderIdFloor") {
          if (Array.isArray(floor?.data?.commentRemindInfo?.infos) && floor.data.commentRemindInfo.infos.length > 0) {
            floor.data.commentRemindInfo.infos = [];
            modified = true;
          }
        } else if (floor?.mId === "userinfo") {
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
    // 开屏广告
    if (Array.isArray(obj.images) && obj.images.length > 0) {
      obj.images = [];
      modified = true;
    }
    if (obj.showTimesDaily) {
      obj.showTimesDaily = 0;
      modified = true;
    }
  } else if (functionId === "welcomehome") {
    // 首页配置
    if (Array.isArray(obj.floorList) && obj.floorList.length > 0) {
      const delItems = new Set([
        "bottomXview",
        "float",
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
