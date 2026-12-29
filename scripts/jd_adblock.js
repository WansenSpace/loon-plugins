/*
 * 京东 (JD) 去广告与页面精简脚本 V1 (Loon http-response)
 * 仓库：https://github.com/WansenSpace/loon-plugins
 * 覆盖 functionId：
 *   - deliverLayer / orderTrackBusiness：移除物流页寄件八折横幅
 *   - getTabHomeInfo：移除新品页悬浮动图与下拉二楼
 *   - myOrderInfo：移除订单页满意度/权益/会员楼层、精选特惠服务及更多服务推广图标
 *   - personinfoBusiness：移除个人页推广楼层、弹窗/浮层、底部工具栏杂项、评价提醒与开通 Plus 卡片
 *   - start：清空开屏广告图并重置每日展示次数
 *   - welcomeHome：移除首页悬浮/通栏/消费券/二楼推广模块
 */

(function () {
  if (typeof $response === "undefined" || !$response || !$response.body) {
    return $done({});
  }

  const url = typeof $request !== "undefined" && $request && $request.url ? String($request.url) : "";
  const match = url.match(/[?&]functionId=([^&#]+)/i);
  const functionId = match ? match[1].toLowerCase() : "";
  if (!functionId) {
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

  let modified = false;

  if (functionId === "deliverlayer" || functionId === "ordertrackbusiness") {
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
