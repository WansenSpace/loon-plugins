/**
 * 微信外部链接解锁 V1.1（纯 Loon 3.5+ 原生轻量版）
 *
 * 相比旧版第三方插件（84.4 KB，含完整 he + js-base64 + BoxJs 跨平台兼容壳）：
 * - 零外部库、零 BoxJs 依赖、纯原生 Loon Script V2 强类型 $argument 对象传参；
 * - 修复旧版 arg.forceRedirect === "ture" 拼写 bug、缺失 exportkey 漏 return、
 *   async 内未定义 resolve()、粗暴 replace(/\\/g, "") 破坏合法转义、以及 Base64 URL 编码截断问题；
 * - V1.1 修复 Loon 3.5.1 $httpClient 毫秒 timeout 暗坑（移除小整数 timeout，改用 JS 4500ms 安全熔断），
 *   并为封禁页 redirecthelpcgi 查询增加 1 次 250ms 指数退避重试；
 * - 内置安全 cgiData 对象括号配对提取器、单遍 HTML 实体解码、JS 转义解码、
 *   RFC4648/URL-safe UTF-8 Base64 解码、协议白名单校验与防循环重定向保护；
 * - 任何解析异常、缺失数据或非目标页面均安全执行 $done({}) 原样透传，绝不导致微信白屏。
 */

(function () {
  const ARCHIVE_PREFIX = "https://web.archive.org/web/20991231999999/";
  const ALIPAY_SCHEME = "alipays://platformapi/startapp?appId=20000067&url=";
  const HELP_TOTAL_TIMEOUT_MS = 4500;
  const HELP_RETRY_DELAY_MS = 250;
  const HELP_MAX_RETRIES = 1;

  // 常见 URL / 文本命名 HTML 实体表（单遍扫描替换，避免双重解码）
  const NAMED_ENTITIES = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    sol: "/",
    bsol: "\\",
    colon: ":",
    semi: ";",
    equals: "=",
    quest: "?",
    num: "#",
    percnt: "%",
    plus: "+",
    commat: "@",
    lpar: "(",
    rpar: ")",
    lsqb: "[",
    rsqb: "]",
    lcub: "{",
    rcub: "}",
    verbar: "|",
    tilde: "~",
    lowbar: "_",
    hyphen: "-",
    dash: "-",
    period: ".",
    comma: ",",
    excl: "!",
    dollar: "$",
    ast: "*",
    grave: "`",
    circ: "^",
    copy: "\u00a9",
    reg: "\u00ae",
    trade: "\u2122",
    hellip: "\u2026",
    ndash: "\u2013",
    mdash: "\u2014",
    lsquo: "\u2018",
    rsquo: "\u2019",
    ldquo: "\u201c",
    rdquo: "\u201d",
    laquo: "\u00ab",
    raquo: "\u00bb",
  };

  let doneCalled = false;
  let timeoutTimer = null;
  let retryTimer = null;

  function clearPendingTimers() {
    if (timeoutTimer !== null && typeof clearTimeout === "function") {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
    if (retryTimer !== null && typeof clearTimeout === "function") {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function safeDone(result) {
    if (doneCalled) return;
    doneCalled = true;
    clearPendingTimers();
    if (typeof $done === "function") {
      $done(result !== undefined ? result : {});
    }
  }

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
    // 防止未插值占位符 {wechatExportKey} 被误用
    if (/^\{[a-zA-Z0-9_]+\}$/.test(s)) return "";
    return s;
  }

  function parseConfig() {
    const cfg = {
      forceRedirect: true,
      useCache: false,
      enableNotify: true,
      wechatExportKey: "",
    };

    const raw = typeof $argument !== "undefined" ? $argument : undefined;
    if (raw === undefined || raw === null) return cfg;

    if (typeof raw === "object" && !Array.isArray(raw)) {
      cfg.forceRedirect = parseBoolean(raw.forceRedirect, cfg.forceRedirect);
      cfg.useCache = parseBoolean(raw.useCache, cfg.useCache);
      cfg.enableNotify = parseBoolean(raw.enableNotify, cfg.enableNotify);
      cfg.wechatExportKey = cleanArgStr(raw.wechatExportKey);
      return cfg;
    }

    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) return cfg;
      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const obj = JSON.parse(trimmed);
          cfg.forceRedirect = parseBoolean(obj.forceRedirect, cfg.forceRedirect);
          cfg.useCache = parseBoolean(obj.useCache, cfg.useCache);
          cfg.enableNotify = parseBoolean(obj.enableNotify, cfg.enableNotify);
          cfg.wechatExportKey = cleanArgStr(obj.wechatExportKey);
          return cfg;
        } catch (e) {
          // 回退到 query 解析
        }
      }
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
            // 保留原始值
          }
          if (k === "forceRedirect") cfg.forceRedirect = parseBoolean(v, cfg.forceRedirect);
          else if (k === "useCache") cfg.useCache = parseBoolean(v, cfg.useCache);
          else if (k === "enableNotify") cfg.enableNotify = parseBoolean(v, cfg.enableNotify);
          else if (k === "wechatExportKey") cfg.wechatExportKey = cleanArgStr(v);
        }
      }
    }
    return cfg;
  }

  function safeFromCodePoint(cp) {
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return "";
    if (typeof String.fromCodePoint === "function") return String.fromCodePoint(cp);
    if (cp <= 0xffff) return String.fromCharCode(cp);
    const offset = cp - 0x10000;
    return String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
  }

  function decodeHtmlEntities(input) {
    if (!input || input.indexOf("&") === -1) return input;
    return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, function (full, ent) {
      if (ent.charAt(0) === "#") {
        const isHex = ent.charAt(1) === "x" || ent.charAt(1) === "X";
        const num = parseInt(ent.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        const ch = safeFromCodePoint(num);
        return ch || full;
      }
      const lower = ent.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)
        ? NAMED_ENTITIES[lower]
        : full;
    });
  }

  function decodeJsEscapes(input) {
    if (!input || input.indexOf("\\") === -1) return input;
    return input.replace(
      /\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\/"'])/g,
      function (full, seq) {
        if (seq.charAt(0) === "x") {
          return String.fromCharCode(parseInt(seq.slice(1), 16));
        }
        if (seq.charAt(0) === "u") {
          const hex = seq.charAt(1) === "{" ? seq.slice(2, -1) : seq.slice(1);
          return safeFromCodePoint(parseInt(hex, 16)) || full;
        }
        return seq;
      }
    );
  }

  function decodeBase64Utf8(raw) {
    const cleaned = String(raw || "")
      .replace(/[\r\n\s]+/g, "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    if (!cleaned || /[^A-Za-z0-9+/=]/.test(cleaned)) return null;

    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const bytes = [];
    let buffer = 0;
    let bits = 0;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned.charAt(i);
      if (ch === "=") break;
      const idx = alphabet.indexOf(ch);
      if (idx === -1) return null;
      buffer = (buffer << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buffer >> bits) & 0xff);
      }
    }

    // UTF-8 字节流解码为字符串
    let out = "";
    for (let i = 0; i < bytes.length; ) {
      const b0 = bytes[i++];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
      } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
        const b1 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
      } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
      } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        const b3 = bytes[i++];
        const cp =
          ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
        out += safeFromCodePoint(cp);
      } else {
        return null;
      }
    }
    return out;
  }

  function safeDecodeURIComponent(str) {
    try {
      return decodeURIComponent(str);
    } catch (e) {
      return str;
    }
  }

  function extractBalancedObject(src, startIndex) {
    let depth = 0;
    let inString = false;
    let quoteChar = "";
    let escaped = false;

    for (let i = startIndex; i < src.length; i++) {
      const ch = src.charAt(i);
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === quoteChar) {
          inString = false;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        inString = true;
        quoteChar = ch;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) return src.slice(startIndex, i + 1);
      }
    }
    return null;
  }

  function tryParseJson(text) {
    try {
      const obj = JSON.parse(text);
      return obj && typeof obj === "object" ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function extractCgiData(html) {
    const marker = /(?:var|let|const)\s+cgiData\s*=\s*\{/.exec(html);
    if (!marker) return null;

    const braceStart = marker.index + marker[0].length - 1;
    const rawObj = extractBalancedObject(html, braceStart);
    if (!rawObj) return null;

    // 1) 标准 JSON 直接解析
    let parsed = tryParseJson(rawObj);
    if (parsed) return parsed;

    // 2) 兼容 \xHH 与非法孤立反斜杠（如微信模板常见非标准转义）
    const normalized = rawObj
      .replace(/\\x([0-9a-fA-F]{2})/g, "\\u00$1")
      .replace(/\\(?!["\\/bfnrtu])/g, "");
    parsed = tryParseJson(normalized);
    if (parsed) return parsed;

    // 3) 兼容单引号转义及斜杠转义（如 \' 或 \/）
    const relaxed = rawObj
      .replace(/\\x([0-9a-fA-F]{2})/g, "\\u00$1")
      .replace(/\\'/g, "'")
      .replace(/\\\//g, "/")
      .replace(/\\(?!["\\/bfnrtu])/g, "");
    parsed = tryParseJson(relaxed);
    if (parsed) return parsed;

    return null;
  }

  function normalizeTargetUrl(rawUrl, alreadyDecoded) {
    if (typeof rawUrl !== "string") return null;
    let s = rawUrl.trim();
    if (!s) return null;

    if (!alreadyDecoded) {
      // 先做 JS 转义与 HTML 实体单遍解码，避免双重解码
      s = decodeJsEscapes(s);
      s = decodeHtmlEntities(s).trim();
    }

    if (!s) return null;
    if (/^\/\//.test(s)) {
      s = "https:" + s;
    } else if (!/^https?:\/\//i.test(s)) {
      // 严禁放行 javascript: / data: / file: / 等危险伪协议
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return null;
      if (/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?:[:/?#]|$)/.test(s)) {
        s = "http://" + s;
      } else {
        return null;
      }
    }

    if (!/^https?:\/\/[^\/\s"'<>]+/i.test(s)) return null;
    return s;
  }

  function extractUrlFromDesc(desc) {
    if (typeof desc !== "string" || !desc) return null;
    const decoded = decodeHtmlEntities(decodeJsEscapes(desc));
    const match = decoded.match(/https?:\/\/[^\s"'<>，。；、）)」』]+/i);
    if (match && match[0]) return match[0];
    // 兼容无协议头裸域名描述
    const bare = decoded.match(/(?:^|[\s:：])((?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(?:\/[^\s"'<>，。；、）)」』]*)?)/);
    return bare && bare[1] ? bare[1] : null;
  }

  function unwrapSpotifyLink(url) {
    if (!/^https?:\/\/spotify\.link\//i.test(url)) return url;
    const decoded = safeDecodeURIComponent(url);
    const match = decoded.match(/(?:[?&]|\$)?\$full_url=([^&]+)/i);
    if (match && match[1]) {
      const inner = normalizeTargetUrl(safeDecodeURIComponent(match[1]));
      if (inner) return inner;
    }
    return url;
  }

  function isAlipayUrl(url) {
    return /^https?:\/\/[^\/?#]*qr\.alipay\./i.test(url);
  }

  function isRedirectLoopTarget(url) {
    return /^https?:\/\/(?:weixin110\.qq|security\.wechat)\.com\/cgi-bin\/mmspamsupport-bin\/(?:newredirectconfirmcgi|redirecthelpcgi)\b/i.test(
      url
    );
  }

  function notify(cfg, title, subtitle, content, openUrl) {
    if (!cfg.enableNotify) return;
    if (typeof $notification === "undefined" || typeof $notification.post !== "function") return;
    if (openUrl) {
      $notification.post(title, subtitle, content, { openUrl: openUrl });
    } else {
      $notification.post(title, subtitle, content);
    }
  }

  function redirect302(location) {
    return safeDone({
      status: 302,
      headers: {
        Location: location,
        "Cache-Control": "no-store",
      },
    });
  }

  function resolveHelpUrl(rawBtnUrl, reqUrl) {
    if (typeof rawBtnUrl !== "string" || !rawBtnUrl.trim()) return null;
    let url = decodeHtmlEntities(decodeJsEscapes(rawBtnUrl.trim())).replace(
      "newreadtemplate",
      "redirecthelpcgi"
    );
    if (url.charAt(0) === "/") {
      const originMatch = reqUrl.match(/^(https:\/\/(?:weixin110\.qq|security\.wechat)\.com)/i);
      if (!originMatch) return null;
      url = originMatch[1] + url;
    }
    if (!/^https:\/\/(?:weixin110\.qq|security\.wechat)\.com\//i.test(url)) {
      return null;
    }
    return url;
  }

  function appendExportKey(url, rawKey) {
    if (/[?&]exportkey=[^&]+/i.test(url)) return url;
    const key = cleanArgStr(rawKey);
    if (!key) return null;
    const pair = /^exportkey=/i.test(key) ? key : "exportkey=" + encodeURIComponent(key);
    const sep = url.indexOf("?") === -1 ? "?" : url.endsWith("?") || url.endsWith("&") ? "" : "&";
    return url + sep + pair;
  }

  function main() {
    if (typeof $response === "undefined" || !$response) return safeDone({});
    const status = Number($response.status !== undefined ? $response.status : $response.statusCode);
    if (status && status !== 200) return safeDone({});

    const headers = $response.headers && typeof $response.headers === "object" ? $response.headers : {};
    const ctKey = Object.keys(headers).find(function (k) {
      return k.toLowerCase() === "content-type";
    });
    const contentType = ctKey ? String(headers[ctKey]).toLowerCase() : "";
    if (contentType && contentType.indexOf("html") === -1 && contentType.indexOf("text") === -1) {
      return safeDone({});
    }

    const body = typeof $response.body === "string" ? $response.body : "";
    if (!body || body.indexOf("cgiData") === -1) return safeDone({});

    const cgiData = extractCgiData(body);
    if (!cgiData || typeof cgiData.type !== "string") return safeDone({});

    const cfg = parseConfig();
    const reqUrl = typeof $request !== "undefined" && $request && $request.url ? String($request.url) : "";

    // 场景 1：普通/灰名单/空确认页（gray / newgray / empty）
    if (cgiData.type === "gray" || cgiData.type === "newgray" || cgiData.type === "empty") {
      const hasUrl = Object.prototype.hasOwnProperty.call(cgiData, "url") && Boolean(cgiData.url);
      const candidate = hasUrl ? String(cgiData.url) : extractUrlFromDesc(cgiData.desc);
      let trueUrl = normalizeTargetUrl(candidate, !hasUrl);
      if (!trueUrl) return safeDone({});

      if (isAlipayUrl(trueUrl)) {
        notify(cfg, "", "点击跳转到支付宝打开", trueUrl, ALIPAY_SCHEME + encodeURIComponent(trueUrl));
        return safeDone({});
      }

      trueUrl = unwrapSpotifyLink(trueUrl);
      notify(cfg, "", "点击跳转到浏览器打开", trueUrl, trueUrl);

      if (cfg.forceRedirect && !isRedirectLoopTarget(trueUrl)) {
        return redirect302(trueUrl);
      }
      return safeDone({});
    }

    // 场景 2：微信封禁页（block），请求 redirecthelpcgi 解析 Base64 原网址
    if (cgiData.type === "block") {
      const firstBtn =
        Array.isArray(cgiData.btns) && cgiData.btns.length > 0 ? cgiData.btns[0] : null;
      if (!firstBtn || !firstBtn.url) return safeDone({});

      const rawHelpUrl = resolveHelpUrl(firstBtn.url, reqUrl);
      if (!rawHelpUrl) return safeDone({});

      const helpUrl = appendExportKey(rawHelpUrl, cfg.wechatExportKey);
      if (!helpUrl) return safeDone({});

      if (typeof $httpClient === "undefined" || typeof $httpClient.get !== "function") {
        return safeDone({});
      }

      // Loon 3.5.1 $httpClient timeout 单位为毫秒，严禁传小整数 timeout；统一用 JS 4500ms 安全熔断 + 1 次指数退避重试
      const deadline = Date.now() + HELP_TOTAL_TIMEOUT_MS;
      if (typeof setTimeout === "function") {
        timeoutTimer = setTimeout(function () {
          safeDone({});
        }, HELP_TOTAL_TIMEOUT_MS);
      }

      function fetchHelp(attempt) {
        if (doneCalled) return;
        $httpClient.get({ url: helpUrl }, function (err, resp, respBody) {
          if (doneCalled) return;
          try {
            const respStatus =
              resp && (resp.status !== undefined ? Number(resp.status) : Number(resp.statusCode));
            const isRetryableStatus =
              Number.isFinite(respStatus) && respStatus >= 500 && respStatus <= 599;

            if (err || !resp || isRetryableStatus) {
              const delay = HELP_RETRY_DELAY_MS * Math.pow(2, attempt);
              if (
                attempt < HELP_MAX_RETRIES &&
                typeof setTimeout === "function" &&
                Date.now() + delay < deadline
              ) {
                retryTimer = setTimeout(function () {
                  retryTimer = null;
                  fetchHelp(attempt + 1);
                }, delay);
                return;
              }
              return safeDone({});
            }

            if (!respBody) return safeDone({});
            const obj = tryParseJson(String(respBody));
            const btn =
              obj && Array.isArray(obj.btns) && obj.btns.length > 0 ? obj.btns[0] : null;
            if (!btn || typeof btn.url !== "string") return safeDone({});

            const m = btn.url.match(/[?&]url=([A-Za-z0-9+/=_%-]+)/i);
            if (!m || !m[1]) return safeDone({});

            const b64 = safeDecodeURIComponent(m[1]);
            const decoded = decodeBase64Utf8(b64);
            if (!decoded) return safeDone({});

            const trueUrl = normalizeTargetUrl(decoded);
            if (!trueUrl || trueUrl.indexOf("web.archive.org/web") !== -1) {
              return safeDone({});
            }

            notify(cfg, "", "点击跳转到浏览器打开", trueUrl, trueUrl);
            if (cfg.useCache) {
              return redirect302(ARCHIVE_PREFIX + trueUrl);
            }
            return safeDone({});
          } catch (e) {
            return safeDone({});
          }
        });
      }

      fetchHelp(0);
      return;
    }

    return safeDone({});
  }

  try {
    main();
  } catch (e) {
    safeDone({});
  }
})();
