/**
 * 淘宝去广告 V1（自研健壮版，Loon 3.5+ Script V2）
 *
 * 优化与修复：
 * - 修复原版未校验 $response / $request 存在性与空 body 导致的解析异常；
 * - 修复原版 `switch (isResp)` 布尔分支隐患与 `"taobao-splash" in items.bizData` 在 bizData 缺失时的 TypeError 崩溃；
 * - 非目标路径、空响应体、非 JSON 或异常场景均安全执行 $done({}) 原样透传，绝不破坏正常响应。
 */

(function () {
  if (typeof $response === "undefined" || !$response) {
    return $done({});
  }

  const url =
    typeof $request !== "undefined" && $request && $request.url
      ? String($request.url)
      : "";
  const rawBody = $response.body;

  if (!url || typeof rawBody !== "string" || rawBody.trim() === "") {
    return $done({});
  }

  const FUTURE_TS = "3818332800000";
  const FUTURE_END_TS = "3818419199000";
  const FUTURE_START_DATE = "2090-12-31 00:00:00";
  const FUTURE_END_DATE = "2090-12-31 23:59:59";

  const RE_CLOUD_VIDEO =
    /^https:\/\/guide-acs\.m\.taobao\.com\/gw\/mtop\.taobao\.cloudvideo\.video\.query/i;
  const RE_SPLASH_HOME =
    /^https:\/\/guide-acs\.m\.taobao\.com\/gw\/mtop\.taobao\.wireless\.home\.splash\.awesome\.get/i;
  const RE_POPLAYER =
    /^https:\/\/poplayer\.template\.alibaba\.com\/\w+\.json/i;

  function cleanCloudVideo(obj) {
    const data = obj && obj.data;
    if (!data || typeof data !== "object") {
      return false;
    }

    let modified = false;
    if (data.duration !== undefined && data.duration !== null && data.duration !== "0") {
      data.duration = "0";
      modified = true;
    }
    if (Array.isArray(data.resources) && data.resources.length > 0) {
      data.resources = [];
      modified = true;
    }
    if (Array.isArray(data.caches) && data.caches.length > 0) {
      data.caches = [];
      modified = true;
    }
    if (
      data.respTimeInMs !== undefined &&
      data.respTimeInMs !== null &&
      data.respTimeInMs !== FUTURE_TS
    ) {
      data.respTimeInMs = FUTURE_TS;
      modified = true;
    }
    return modified;
  }

  function cleanSplashHome(obj) {
    const sections = obj?.data?.containers?.splash_home_base?.base?.sections;
    if (!Array.isArray(sections) || sections.length === 0) {
      return false;
    }

    let modified = false;
    for (const section of sections) {
      const splashList = section?.bizData?.["taobao-splash"]?.data;
      if (!Array.isArray(splashList) || splashList.length === 0) {
        continue;
      }
      for (const item of splashList) {
        if (!item || typeof item !== "object") {
          continue;
        }
        item.waitTime = "0";
        item.times = "0";
        item.hotStart = "false";
        item.haveVoice = "false";
        item.hideTBLogo = "false";
        item.enable4G = "false";
        item.coldStart = "false";
        item.startTime = FUTURE_TS;
        item.endTime = FUTURE_END_TS;
        item.gmtStart = FUTURE_START_DATE;
        item.gmtEnd = FUTURE_END_DATE;
        item.gmtStartMs = FUTURE_TS;
        item.gmtEndMs = FUTURE_END_TS;
        if (item.imgUrl) {
          item.imgUrl = "";
        }
        if (item.videoUrl) {
          item.videoUrl = "";
        }
        modified = true;
      }
    }
    return modified;
  }

  function cleanPoplayer(obj) {
    if (!obj || typeof obj !== "object") {
      return false;
    }

    let modified = false;
    if (Array.isArray(obj.res?.images) && obj.res.images.length > 0) {
      obj.res.images = [];
      modified = true;
    }
    if (Array.isArray(obj.res?.videos) && obj.res.videos.length > 0) {
      obj.res.videos = [];
      modified = true;
    }
    if (obj.enable) {
      obj.enable = false;
      modified = true;
    }
    if (Array.isArray(obj.mainRes?.images) && obj.mainRes.images.length > 0) {
      obj.mainRes.images = [];
      modified = true;
    }
    return modified;
  }

  let handler = null;
  let sceneName = "";
  if (RE_CLOUD_VIDEO.test(url)) {
    handler = cleanCloudVideo;
    sceneName = "淘宝-开屏视频广告";
  } else if (RE_SPLASH_HOME.test(url)) {
    handler = cleanSplashHome;
    sceneName = "淘宝-开屏图片广告";
  } else if (RE_POPLAYER.test(url)) {
    handler = cleanPoplayer;
    sceneName = "淘宝-开屏活动";
  } else {
    return $done({});
  }

  try {
    const obj = JSON.parse(rawBody);
    if (!obj || typeof obj !== "object") {
      return $done({});
    }
    const modified = handler(obj);
    if (!modified) {
      return $done({});
    }
    return $done({ body: JSON.stringify(obj) });
  } catch (err) {
    console.log(`${sceneName} 处理异常: ${err && err.message ? err.message : err}`);
    return $done({});
  }
})();
