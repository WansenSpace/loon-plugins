/**
 * Folo / cnBeta 边缘图片网关与零上游 MitM 加速脚本（V7 架构重构版）
 *
 * 核心变革（对比 V6）：
 * - 彻底消灭 Loon MitM 上游 HTTP/2 连接池的僵尸复用（15s~21s 集体断流）与单管串行排队（8.5s 慢图）：
 *   Loon 仅在本地 0~5ms 内返回 302 重定向，把全部图片字节交给「不开 MitM」的自有 Cloudflare Worker
 *   边缘网关（img.wansen.cc.cd），由 iOS 原生 NSURLSession 以 HTTP/3 + 真并发 HTTP/2 满速拉取。
 *
 * 三大处理链路：
 * - 阶段 A1/A2 (http-request)：拦截 *.cnbetacdn.com 与 techpowerup.com 图片，0ms 本地 302 到边缘网关
 *   - 已填 gatewayKey：走私有边缘网关（支持 optimizeImg=true 智能分级 / false 原画直出 + 自动降级）
 *   - 未填 gatewayKey（公开订阅零配置兜底）：optimizeImg=true 走 images.weserv.nl，false 交原生 Rewrite
 * - 阶段 A3 (http-request)：拦截 img/img-proxy/webp.(folo|follow).is 对 cnBeta/TechPowerUp 的代理请求，
 *   多层解码 url 并单跳 302 直达边缘网关（不再二次回跳原站 MitM）
 * - 阶段 B (http-response, requires-body=false)：
 *   1) 404 / 410 死链（如已删库 GitHub 读者头像）：302 跳转至边缘网关 ?dead=1 返回合法 68B 透明 PNG
 *      （200 OK + 7天 immutable 缓存），彻底根治 iOS 不缓存 404 导致的无限刷屏重试；
 *   2) 403 / 429 / 5xx：302 跳转边缘网关三级救活（无头源站 -> 同源 Referer -> DDG），无私钥时降级 DDG；
 *   3) 正常 200 响应零干预原样放行。
 */

(function () {
  const url = typeof $request !== "undefined" && $request && $request.url ? String($request.url) : "";
  const method =
    typeof $request !== "undefined" && $request && $request.method
      ? String($request.method).toUpperCase()
      : "GET";

  function parseBoolean(val, fallback) {
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val !== 0;
    if (typeof val === "string") {
      const s = val.trim().toLowerCase();
      if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
      if (s === "false" || s === "0" || s === "no" || s === "off") return false;
    }
    return fallback;
  }

  function cleanArgStr(val) {
    if (val === undefined || val === null) return "";
    const s = String(val).trim().replace(/^["']|["']$/g, "");
    // 防止未插值的占位符 {gatewayKey} 被误当真实密钥
    if (/^\{[a-zA-Z0-9_]+\}$/.test(s)) return "";
    return s;
  }

  function parsePluginConfig() {
    const cfg = {
      gatewayUrl: "https://img.wansen.cc.cd",
      gatewayKey: "",
      optimizeImg: true,
    };
    const raw = typeof $argument !== "undefined" ? $argument : undefined;
    if (raw === undefined || raw === null) return cfg;

    if (typeof raw === "object" && !Array.isArray(raw)) {
      const gUrl = cleanArgStr(raw.gatewayUrl);
      if (gUrl) cfg.gatewayUrl = gUrl;
      cfg.gatewayKey = cleanArgStr(raw.gatewayKey);
      cfg.optimizeImg = parseBoolean(raw.optimizeImg, true);
      return cfg;
    }

    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) return cfg;
      // 1) JSON 字符串
      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const parsed = JSON.parse(trimmed);
          const gUrl = cleanArgStr(parsed.gatewayUrl);
          if (gUrl) cfg.gatewayUrl = gUrl;
          cfg.gatewayKey = cleanArgStr(parsed.gatewayKey);
          cfg.optimizeImg = parseBoolean(parsed.optimizeImg, true);
          return cfg;
        } catch (e) {
          // fall through
        }
      }
      // 2) key=value&key2=value2 格式
      if (trimmed.includes("=")) {
        const parts = trimmed.split("&");
        for (let i = 0; i < parts.length; i++) {
          const idx = parts[i].indexOf("=");
          if (idx <= 0) continue;
          const k = parts[i].slice(0, idx).trim();
          let v = parts[i].slice(idx + 1).trim();
          try {
            v = decodeURIComponent(v);
          } catch (e) {
            // keep raw
          }
          if (k === "gatewayUrl") {
            const gUrl = cleanArgStr(v);
            if (gUrl) cfg.gatewayUrl = gUrl;
          } else if (k === "gatewayKey") {
            cfg.gatewayKey = cleanArgStr(v);
          } else if (k === "optimizeImg") {
            cfg.optimizeImg = parseBoolean(v, true);
          }
        }
      }
    }
    return cfg;
  }

  function normalizeGatewayBase(rawBase) {
    const s = cleanArgStr(rawBase).replace(/\/+$/, "");
    if (!/^https:\/\/[^\/\s]+/i.test(s)) return "";
    return s;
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
    return normalizeHttpsUrl(decoded);
  }

  function isSafeExternalTarget(targetUrl) {
    const hostMatch = targetUrl.match(/^https:\/\/([^\/:?#]+)/i);
    if (!hostMatch || !hostMatch[1]) return false;
    const host = hostMatch[1].toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".wansen.cc.cd") ||
      host === "wansen.cc.cd" ||
      host.endsWith("duckduckgo.com") ||
      host.endsWith("weserv.nl") ||
      host.endsWith("wsrv.nl") ||
      host === "img.folo.is" ||
      host === "img-proxy.folo.is" ||
      host === "webp.folo.is" ||
      host === "img.follow.is" ||
      host === "webp.follow.is" ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.)/.test(
        host
      ) ||
      host.startsWith("[")
    ) {
      return false;
    }
    return true;
  }

  function isNonImageStaticAsset(targetUrl) {
    return /\.(?:js|mjs|css|woff2?|ttf|eot|otf|html?|xml|json|map|mp4|webm|m3u8)(?:\?|$)/i.test(
      targetUrl
    );
  }

  function isGifOrSvg(targetUrl) {
    return /\.(?:gif|svg|ico)(?:\?|$)/i.test(targetUrl);
  }

  function isDirectExternalImg(targetUrl) {
    return (
      /^https:\/\/(?:www\.)?techpowerup\.com\/(?:img\/|.+\.(?:jpe?g|png|webp|gif|avif)(?:\?.*)?$)/i.test(
        targetUrl
      ) ||
      /^https:\/\/(?:d2pn8kiwq2w21t\.cloudfront\.net|c\.ndtvimg\.com|www\.michiganmedicine\.org)\/.+\.(?:jpe?g|png|webp|gif|avif)(?:\?.*)?$/i.test(
        targetUrl
      )
    );
  }

  const cfg = parsePluginConfig();
  const gatewayBase = normalizeGatewayBase(cfg.gatewayUrl);
  const usePrivateGateway = Boolean(gatewayBase && cfg.gatewayKey);
  const mode = cfg.optimizeImg ? "opt" : "raw";

  function buildGatewayImageUrl(targetUrl, extraQuery) {
    return (
      gatewayBase +
      "/?k=" +
      encodeURIComponent(cfg.gatewayKey) +
      "&m=" +
      mode +
      (extraQuery ? "&" + extraQuery : "") +
      "&u=" +
      encodeURIComponent(targetUrl)
    );
  }

  function buildPublicWeservUrl(targetUrl) {
    return (
      "https://images.weserv.nl/?url=" +
      encodeURIComponent(targetUrl) +
      "&w=1400&we&output=webp&q=85"
    );
  }

  function redirect302(location, cacheControl) {
    return $done({
      response: {
        status: 302,
        headers: {
          Location: location,
          "Cache-Control": cacheControl || "no-cache",
        },
      },
    });
  }

  // ==================== 阶段 A：http-request（0ms 本地脱壳转发） ====================
  if (typeof $response === "undefined") {
    if (method !== "GET" && method !== "HEAD") {
      return $done({});
    }

    // 阶段 A1：*.cnbetacdn.com 全格式图片（排除 js/css/字体等网页静态资源）
    if (/^https?:\/\/(?:[^\/]+\.)?cnbetacdn\.com\/.+/i.test(url)) {
      const normalized = normalizeHttpsUrl(url);
      if (!normalized || isNonImageStaticAsset(normalized)) {
        return $done({});
      }
      if (usePrivateGateway) {
        return redirect302(buildGatewayImageUrl(normalized), "no-cache");
      }
      // 无私钥公开兜底：仅压缩文章内 PNG 巨图，其余放行交原生 Rewrite 修防盗链
      if (cfg.optimizeImg && /\/article\/.+\.png(?:\?.*)?$/i.test(normalized)) {
        return redirect302(buildPublicWeservUrl(normalized), "no-cache");
      }
      return $done({});
    }

    // 阶段 A2：TechPowerUp / NASA CloudFront / NDTV / MichiganMedicine 等高频巨图与 403 外链直脱壳进边缘网关
    const normalizedA2 = normalizeHttpsUrl(url);
    if (normalizedA2 && isDirectExternalImg(normalizedA2)) {
      if (isNonImageStaticAsset(normalizedA2)) {
        return $done({});
      }
      if (usePrivateGateway) {
        return redirect302(buildGatewayImageUrl(normalizedA2), "no-cache");
      }
      if (cfg.optimizeImg && !isGifOrSvg(normalizedA2)) {
        return redirect302(buildPublicWeservUrl(normalizedA2), "no-cache");
      }
      return $done({});
    }

    // 阶段 A3：Folo 代理请求解码，针对 cnBeta / TechPowerUp / NASA / NDTV / MichiganMedicine 单跳直达边缘网关
    if (/^https?:\/\/(img|img-proxy|webp)\.(folo|follow)\.is\//i.test(url)) {
      const targetUrl = extractTargetUrl(url);
      if (!targetUrl || isNonImageStaticAsset(targetUrl)) {
        return $done({});
      }
      const isCnBetaImg = /^https:\/\/(?:[^\/]+\.)?(cnbetacdn|cnbeta)\.(com|com\.tw)\//i.test(
        targetUrl
      );
      const isExtImg = isDirectExternalImg(targetUrl);

      if (isCnBetaImg || isExtImg) {
        if (usePrivateGateway) {
          return redirect302(buildGatewayImageUrl(targetUrl), "no-cache");
        }
        if (
          cfg.optimizeImg &&
          !isGifOrSvg(targetUrl) &&
          (isExtImg || /\/article\/.+\.png(?:\?.*)?$/i.test(targetUrl))
        ) {
          return redirect302(buildPublicWeservUrl(targetUrl), "no-cache");
        }
        return $done({
          response: {
            status: 302,
            headers: {
              Location: targetUrl,
              "Cache-Control": "public, max-age=300",
            },
          },
        });
      }
    }

    return $done({});
  }

  // ==================== 阶段 B：http-response（响应兜底与 404 彻底消音） ====================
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
      const keys = Object.keys($response.headers);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (omitPattern && omitPattern.test(k)) continue;
        out[k] = $response.headers[k];
      }
    }
    return out;
  }

  function isAvatarLikeTarget(targetUrl) {
    const hostMatch = targetUrl.match(/^https:\/\/([^\/:?#]+)/i);
    if (!hostMatch || !hostMatch[1]) return false;
    const host = hostMatch[1].toLowerCase();
    if (host === "assets.folo.is") {
      return /\/avatars?\//i.test(targetUrl);
    }
    return (
      host === "raw.githubusercontent.com" ||
      host === "avatars.githubusercontent.com" ||
      host.endsWith(".googleusercontent.com") ||
      host.endsWith("gravatar.com")
    );
  }

  // 1) 404 / 410：
  //    - 头像域确认死链（如已删库 GitHub 读者头像）：302 到边缘网关 ?dead=1 返回合法 68B 透明 PNG (200 + 7d immutable)，彻底消音
  //    - 其他正文图域：交边缘网关做二次源站/DDG 校验，避免误将可救活正文图变空白
  if (status === 404 || status === 410) {
    const targetUrl404 = extractTargetUrl(url);
    if (usePrivateGateway && targetUrl404 && isAvatarLikeTarget(targetUrl404)) {
      const deadUrl = gatewayBase + "/?k=" + encodeURIComponent(cfg.gatewayKey) + "&dead=1";
      const headers = cloneHeaders(/^(location|cache-control|etag|expires|pragma)$/i);
      headers["Location"] = deadUrl;
      headers["Cache-Control"] = "public, max-age=604800";
      return $done({
        status: 302,
        headers: headers,
      });
    }
    if (usePrivateGateway && targetUrl404 && isSafeExternalTarget(targetUrl404)) {
      const headers = cloneHeaders(/^(location|cache-control|etag|expires|pragma)$/i);
      headers["Location"] = buildGatewayImageUrl(targetUrl404);
      headers["Cache-Control"] = "public, max-age=3600";
      return $done({
        status: 302,
        headers: headers,
      });
    }
    const headers = cloneHeaders(/^(cache-control|expires|pragma)$/i);
    headers["Cache-Control"] = "public, max-age=604800";
    return $done({
      status: status,
      headers: headers,
    });
  }

  // 2) 403 / 415 / 429 / 5xx：交私有边缘网关三级救活（无头源站 -> 同源 Referer -> DDG）；无私钥降级 DDG
  const shouldRescue =
    status === 403 || status === 415 || status === 429 || (status >= 500 && status <= 599);
  if (!shouldRescue) {
    return $done({});
  }

  const targetUrl = extractTargetUrl(url);
  if (!targetUrl || !isSafeExternalTarget(targetUrl)) {
    return $done({});
  }

  const rescueUrl = usePrivateGateway
    ? buildGatewayImageUrl(targetUrl, isAvatarLikeTarget(targetUrl) ? "avatar=1" : "")
    : "https://external-content.duckduckgo.com/iu/?u=" + encodeURIComponent(targetUrl);

  const headers = cloneHeaders(/^(location|cache-control|etag|expires|pragma)$/i);
  headers["Location"] = rescueUrl;
  headers["Cache-Control"] = "public, max-age=86400";

  return $done({
    status: 302,
    headers: headers,
  });
})();
