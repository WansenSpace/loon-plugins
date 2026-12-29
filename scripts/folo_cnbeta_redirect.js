/**
 * Folo / cnBeta 图片加速、转直链与 403/5xx 兜底救活脚本（V6 三阶段版）
 * - 阶段 A1 (http-request, 受插件 [Argument] compressPng 开关控制)：
 *     拦截 static.cnbetacdn.com/article/.../*.png 巨图（常达 3~7MB），0ms 本地 302 跳转至 images.weserv.nl
 *     转为高清 WebP（w=1400&we&output=webp&q=85，体积缩小 90%+，彻底杜绝单条 H2 队头阻塞与 15s 超时雪崩）；
 *     返回 no-cache 保证用户在 Loon 里一键关闭开关后立即恢复无损原图（images.weserv.nl 自身自带 1 年强缓存）
 * - 阶段 A2 (http-request)：
 *     拦截 img/img-proxy/webp.(folo|follow).is 对 cnBeta / TechPowerUp 的代理请求，多层解码 url 并返回
 *     301/302 转直链（其中 cnBeta .png 用 302 避免与开关冲突，其余用 301 长效缓存）
 * - 阶段 B (http-response, requires-body=false)：
 *     1) 当 img/img-proxy/webp.(folo|follow).is 返回 403 / 429 / 5xx 时，自动 302 跳转至 DuckDuckGo 图片代理
 *        （external-content.duckduckgo.com/iu/?u=...）救活被 Cloudflare 盾 / Akamai WAF 拦死的外链图；
 *     2) 当返回 404 死链（如已删库的读者 GitHub 头像）时，补齐 7 天 Cache-Control 防止刷屏反复重试；
 *     3) 正常 200 响应零修改原样放行
 */

(function () {
  const url = typeof $request !== "undefined" && $request && $request.url ? String($request.url) : "";
  const method =
    typeof $request !== "undefined" && $request && $request.method
      ? String($request.method).toUpperCase()
      : "GET";

  function extractTargetUrl(rawUrl) {
    const match = rawUrl.match(/[?&]url=([^&]+)/i);
    if (!match || !match[1]) return null;

    let decoded = match[1];
    for (let i = 0; i < 5; i++) {
      try {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      } catch (e) {
        break;
      }
    }

    decoded = decoded.trim();
    if (decoded.startsWith("//")) {
      decoded = "https:" + decoded;
    } else if (/^http:\/\//i.test(decoded)) {
      decoded = decoded.replace(/^http:\/\//i, "https://");
    }

    if (!/^https:\/\/[^\/\s]+/i.test(decoded)) return null;
    return decoded;
  }

  function normalizeHttpsUrl(rawUrl) {
    let s = String(rawUrl || "").trim();
    if (s.startsWith("//")) {
      s = "https:" + s;
    } else if (/^http:\/\//i.test(s)) {
      s = s.replace(/^http:\/\//i, "https://");
    }
    return /^https:\/\/[^\/\s]+/i.test(s) ? s : null;
  }

  function isSafeExternalTarget(targetUrl) {
    const hostMatch = targetUrl.match(/^https:\/\/([^\/:?#]+)/i);
    if (!hostMatch || !hostMatch[1]) return false;
    const host = hostMatch[1].toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith("duckduckgo.com") ||
      host.endsWith("weserv.nl") ||
      host.endsWith("wsrv.nl") ||
      host.endsWith("folo.is") ||
      host.endsWith("follow.is") ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(host) ||
      host.startsWith("[")
    ) {
      return false;
    }
    return true;
  }

  // ==================== 阶段 A：http-request ====================
  if (typeof $response === "undefined") {
    if (method !== "GET" && method !== "HEAD") {
      return $done({});
    }

    // 阶段 A1：cnBeta 文章内 .png 巨图自动经 images.weserv.nl 转为高清 WebP（受插件 compressPng 开关控制）
    if (/^https?:\/\/(?:[^\/]+\.)?cnbetacdn\.com\/article\/.+\.png(?:\?.*)?$/i.test(url)) {
      const normalized = normalizeHttpsUrl(url);
      if (!normalized) return $done({});
      const wsrvUrl =
        "https://images.weserv.nl/?url=" +
        encodeURIComponent(normalized) +
        "&w=1400&we&output=webp&q=85";
      return $done({
        response: {
          status: 302,
          headers: {
            Location: wsrvUrl,
            "Cache-Control": "no-cache"
          }
        }
      });
    }

    // 阶段 A2：Folo 图片代理精准解码转直链（仅限 cnBeta / TechPowerUp）
    const targetUrl = extractTargetUrl(url);
    const isCnBetaImg =
      targetUrl && /^https:\/\/(?:[^\/]+\.)?(cnbetacdn|cnbeta)\.(com|com\.tw)\//i.test(targetUrl);
    const isTechPowerUpImg =
      targetUrl &&
      /^https:\/\/(?:www\.)?techpowerup\.com\/(?:img\/|.+\.(?:jpe?g|png|webp|gif|avif)(?:\?|$))/i.test(targetUrl);

    if (isCnBetaImg || isTechPowerUpImg) {
      const isCnBetaArticlePng =
        isCnBetaImg && /^https:\/\/(?:[^\/]+\.)?cnbetacdn\.com\/article\/.+\.png(?:\?.*)?$/i.test(targetUrl);
      return $done({
        response: {
          status: isCnBetaArticlePng ? 302 : 301,
          headers: {
            Location: targetUrl,
            "Cache-Control": isCnBetaArticlePng
              ? "public, max-age=300"
              : "public, max-age=604800, immutable"
          }
        }
      });
    }
    return $done({});
  }

  // ==================== 阶段 B：http-response ====================
  const rawStatus =
    $response && $response.status !== undefined
      ? $response.status
      : $response && $response.statusCode !== undefined
        ? $response.statusCode
        : 0;
  const status = Number(rawStatus);

  function cloneHeaders(omitPattern) {
    const out = {};
    if ($response && $response.headers && typeof $response.headers === "object") {
      for (const k of Object.keys($response.headers)) {
        if (omitPattern && omitPattern.test(k)) continue;
        out[k] = $response.headers[k];
      }
    }
    return out;
  }

  // 1) 源站永久 404 死链（如已删库 GitHub 读者头像）：注入 7 天缓存头，杜绝翻页反复刷屏请求
  if (status === 404) {
    const headers = cloneHeaders(/^(cache-control|expires|pragma)$/i);
    headers["Cache-Control"] = "public, max-age=604800";
    return $done({
      status: 404,
      headers: headers
    });
  }

  // 2) 403 / 429 / 5xx：302 跳转 DuckDuckGo 公共图片代理兜底救活；正常 200 零干预放行
  const shouldRescue = status === 403 || status === 429 || (status >= 500 && status <= 599);
  if (!shouldRescue) {
    return $done({});
  }

  const targetUrl = extractTargetUrl(url);
  if (!targetUrl || !isSafeExternalTarget(targetUrl)) {
    return $done({});
  }

  const rescueUrl = "https://external-content.duckduckgo.com/iu/?u=" + encodeURIComponent(targetUrl);
  const headers = cloneHeaders(/^(location|cache-control|etag|expires)$/i);
  headers["Location"] = rescueUrl;
  headers["Cache-Control"] = "public, max-age=86400";

  return $done({
    status: 302,
    headers: headers
  });
})();
