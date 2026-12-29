/**
 * 12306 应用内广告请求拦截脚本 (Loon 3.5+ Script V2)
 * - 仅针对 mobile.12306.cn/otsmobile/app/mgs/mgw.htm
 * - 兼容 HTTP/2 小写与 HTTP/1.1 混合大小写请求头（operation-type / content-type）
 * - 严格仅拦截已知广告/推广 operation-type，放行购票、查询、登录、候补等所有正常业务请求
 */

(() => {
  const TARGET_URL_RE = /^https:\/\/mobile\.12306\.cn\/otsmobile\/app\/mgs\/mgw\.htm(?:$|[?#])/i;

  const BLOCKED_OPERATION_TYPES = new Set([
    "com.cars.otsmobile.integration.activityBanner", // 活动横幅
    "com.cars.otsmobile.memberInfo.getMemberQa", // 铁路会员常见问题
    "com.cars.otsmobile.newHomePage.initData", // 热门资讯
    "com.cars.otsmobile.newHomePageBussData", // 商品信息流
    "com.cars.otsmobile.paySuccBuss.bussEntryShow", // 商业推广
  ]);

  /**
   * 大小写无关读取 HTTP 请求头
   * @param {Record<string, unknown> | null | undefined} headers
   * @param {string} targetName
   * @returns {string}
   */
  function getHeaderCaseInsensitive(headers, targetName) {
    if (!headers || typeof headers !== "object") {
      return "";
    }
    const lowerTarget = String(targetName).toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key.toLowerCase() === lowerTarget) {
        const value = headers[key];
        return value == null ? "" : String(value).trim();
      }
    }
    return "";
  }

  function main() {
    if (typeof $request !== "object" || $request === null) {
      $done({});
      return;
    }

    const url = typeof $request.url === "string" ? $request.url : "";
    if (!TARGET_URL_RE.test(url)) {
      $done({});
      return;
    }

    const headers = $request.headers;
    const operationType = getHeaderCaseInsensitive(headers, "operation-type");
    // 同步以大小写无关方式读取 content-type，确保协议头解析兼容 HTTP/1.1 与 HTTP/2
    const contentType = getHeaderCaseInsensitive(headers, "content-type");

    if (operationType && BLOCKED_OPERATION_TYPES.has(operationType)) {
      $done();
      return;
    }

    void contentType;
    $done({});
  }

  try {
    main();
  } catch (_) {
    if (typeof $done === "function") {
      $done({});
    }
  }
})();
