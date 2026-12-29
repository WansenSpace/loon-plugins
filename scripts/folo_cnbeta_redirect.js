/**
 * Folo 图片代理转直链与 403/5xx 兜底救活脚本（V5 双阶段版）
 * - 阶段 A (http-request)：针对 cnBeta 全系图床与 TechPowerUp 外链图，多层解码 url 参数并返回 301 长效缓存直链（由插件原生 Rewrite 处理防盗链）
 * - 阶段 B (http-response, requires-body=false)：仅当 img/img-proxy/webp.(folo|follow).is 返回 403 / 429 / 5xx 时，
 *   自动 302 重定向至 DuckDuckGo 图片代理（external-content.duckduckgo.com/iu/?u=...）救活被 Cloudflare 盾/Akamai WAF 拦死的外链图；
 *   正常 200 图片及 404 过期死链零干预直接放行
 */

(function () {
  const url = typeof $request !== "undefined" && $request && $request.url ? String($request.url) : "";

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

  function isSafeExternalTarget(targetUrl) {
    const hostMatch = targetUrl.match(/^https:\/\/([^\/:?#]+)/i);
    if (!hostMatch || !hostMatch[1]) return false;
    const host = hostMatch[1].toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith("duckduckgo.com") ||
      host.endsWith("folo.is") ||
      host.endsWith("follow.is") ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(host) ||
      host.startsWith("[")
    ) {
      return false;
    }
    return true;
  }

  // ==================== 阶段 A：http-request 精准 301 转直链 ====================
  if (typeof $response === "undefined") {
    const targetUrl = extractTargetUrl(url);
    const isDirectImage =
      targetUrl &&
      (/^https:\/\/(?:[^\/]+\.)?(cnbetacdn|cnbeta)\.(com|com\.tw)\//i.test(targetUrl) ||
        /^https:\/\/(?:www\.)?techpowerup\.com\/(?:img\/|.+\.(?:jpe?g|png|webp|gif|avif)(?:\?|$))/i.test(targetUrl));

    if (isDirectImage) {
      return $done({
        response: {
          status: 301,
          headers: {
            Location: targetUrl,
            "Cache-Control": "public, max-age=604800, immutable"
          }
        }
      });
    }
    return $done({});
  }

  // ==================== 阶段 B：http-response 403/429/5xx 兜底救活 ====================
  const rawStatus =
    $response && $response.status !== undefined
      ? $response.status
      : $response && $response.statusCode !== undefined
        ? $response.statusCode
        : 0;
  const status = Number(rawStatus);

  // 仅救活 403 / 429 / 5xx；正常 200 与 404 死链直接原样放行
  const shouldRescue = status === 403 || status === 429 || (status >= 500 && status <= 599);
  if (!shouldRescue) {
    return $done({});
  }

  const targetUrl = extractTargetUrl(url);
  if (!targetUrl || !isSafeExternalTarget(targetUrl)) {
    return $done({});
  }

  const rescueUrl = "https://external-content.duckduckgo.com/iu/?u=" + encodeURIComponent(targetUrl);
  const headers = {};
  if ($response && $response.headers && typeof $response.headers === "object") {
    for (const k of Object.keys($response.headers)) {
      if (/^(location|cache-control|etag|expires)$/i.test(k)) continue;
      headers[k] = $response.headers[k];
    }
  }
  headers["Location"] = rescueUrl;
  headers["Cache-Control"] = "public, max-age=86400";

  return $done({
    status: 302,
    headers: headers
  });
})();
