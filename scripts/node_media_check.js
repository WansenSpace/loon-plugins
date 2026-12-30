/**
 * 节点流媒体与 AI 解锁检测脚本 V1.2
 *
 * 特点：
 * - 零 Rule、零 MitM、零后台 Cron，仅在节点页长按节点触发 generic 测试；
 * - 全并发极速架构（GeoIP 与全部 10 项流媒体/AI 检测同步发起，总耗时约 3~5 秒）；
 * - 全部探测口均经 Loon 3.5 真机实测验证，彻底避开 ip-api 429 限流、CF 证书链与重定向超时坑；
 * - 支持 MaskIP 参数（脱敏显示出口 IP）。
 */

const REQUEST_TIMEOUT_MS = 8500;
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const params = typeof $environment !== "undefined" && $environment.params ? $environment.params : {};
const nodeName = typeof params === "string" ? params : params.node || "";
const maskIP =
  typeof $argument === "object" && $argument !== null && $argument.MaskIP !== undefined
    ? $argument.MaskIP === true || String($argument.MaskIP).trim().toLowerCase() === "true"
    : typeof $persistentStore !== "undefined" && $persistentStore.read("MaskIP") === "true";

const OPENAI_UNSUPPORTED = new Set(["CN", "HK", "MO", "RU", "BY", "IR", "KP", "SY", "CU", "AF", "VE"]);
const CLAUDE_UNSUPPORTED = new Set(["CN", "HK", "MO", "RU", "BY", "IR", "KP", "SY", "CU"]);
const YT_UNSUPPORTED = new Set(["CN", "RU", "BY", "KP", "IR", "SY"]);

function maskIpAddress(ip) {
  if (!maskIP || !ip) return ip;
  const str = String(ip).trim();
  const parts = str.split(".");
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  if (str.includes(":")) {
    const v6 = str.split(":");
    if (v6.length >= 4) return `${v6.slice(0, 4).join(":")}:*`;
  }
  return str;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function flagEmoji(code) {
  if (!code) return "";
  const c = String(code).trim().toUpperCase();
  if (c.length !== 2) return "";
  if (c === "TW") return "🇼🇸";
  return String.fromCodePoint(...c.split("").map((x) => 127397 + x.charCodeAt(0)));
}

function formatRegion(code) {
  if (!code) return "";
  const c = String(code).trim().toUpperCase();
  if (c.length !== 2) return c;
  const flag = flagEmoji(c);
  return flag ? `${flag} ${c}` : c;
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== "object") return "";
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) return String(headers[k] ?? "");
  }
  return "";
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch (_) {
    return null;
  }
}

function httpGet(url, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("请求超时"));
      }
    }, REQUEST_TIMEOUT_MS);

    const options = {
      url,
      headers: Object.assign(
        {
          "User-Agent": DESKTOP_UA,
          "Accept-Language": "en-US,en;q=0.9"
        },
        extraHeaders
      )
    };
    if (nodeName) options.node = nodeName;

    $httpClient.get(options, (err, resp, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) return reject(new Error(String(err)));
      resolve({
        status: Number(resp?.status || 0),
        headers: resp?.headers || {},
        body: typeof data === "string" ? data : String(data ?? "")
      });
    });
  });
}

function raceFirst(promises) {
  return new Promise((resolve, reject) => {
    let left = promises.length;
    const errs = [];
    promises.forEach((p) => {
      p.then(resolve).catch((e) => {
        errs.push(e);
        left--;
        if (left === 0) reject(errs[0] || new Error("全部失败"));
      });
    });
  });
}

function parseCfTraceLoc(body) {
  const m = String(body || "").match(/^loc=([A-Z]{2})$/m);
  return m ? m[1].toUpperCase() : "";
}

// 1. 出口 GeoIP（三源并发竞速，彻底避开 ip-api 429 限流）
async function checkGeoIP() {
  try {
    return await raceFirst([
      httpGet("https://my.ippure.com/v1/info", { Accept: "application/json" }).then((res) => {
        const j = safeJsonParse(res.body);
        if (!j || !j.ip) throw new Error("ippure empty");
        return {
          ok: true,
          ip: j.ip,
          countryCode: j.countryCode || "",
          country: j.country || "",
          city: j.city || "",
          isp: j.asOrganization || (j.asn ? `AS${j.asn}` : "")
        };
      }),
      httpGet("http://ip-api.com/json?lang=zh-CN", { Accept: "application/json" }).then((res) => {
        const j = safeJsonParse(res.body);
        if (!j || j.status !== "success") throw new Error("ip-api fail");
        return {
          ok: true,
          ip: j.query || "",
          countryCode: j.countryCode || "",
          country: j.country || "",
          city: j.city || "",
          isp: j.isp || j.org || ""
        };
      }),
      httpGet("https://ipinfo.io/json", { Accept: "application/json" }).then((res) => {
        const j = safeJsonParse(res.body);
        if (!j || !j.ip) throw new Error("ipinfo fail");
        return {
          ok: true,
          ip: j.ip,
          countryCode: j.country || "",
          country: j.country || "",
          city: j.city || "",
          isp: j.org || ""
        };
      })
    ]);
  } catch (_) {
    return { ok: false, error: "GeoIP 获取失败" };
  }
}

// 2. YouTube Premium（精准提取 INNERTUBE_CONTEXT_GL，避开页面模板误判）
async function checkYouTube() {
  try {
    const res = await httpGet("https://www.youtube.com/premium", {
      Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+100"
    });
    if (res.status === 403 || res.status === 451) {
      return { text: "❌ 不可用" };
    }
    const glMatch =
      res.body.match(/"INNERTUBE_CONTEXT_GL"\s*:\s*"([A-Z]{2})"/) ||
      res.body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/);
    const region = glMatch ? glMatch[1].toUpperCase() : "";
    if (region && YT_UNSUPPORTED.has(region)) {
      return { text: `❌ 未解锁 (${formatRegion(region)})` };
    }
    if (/YouTube Premium is not available in your country/i.test(res.body) && !region) {
      return { text: "❌ 未解锁" };
    }
    if (res.status === 200) {
      return { text: `✅ 已解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    return { text: `⚠️ 状态异常 (HTTP ${res.status})` };
  } catch (e) {
    return { text: `⚠️ 超时` };
  }
}

// 3. Netflix（非自制剧 81280792 + 自制剧 80018499）
function extractNetflixRegion(res) {
  const origUrl = getHeader(res.headers, "x-originating-url");
  if (origUrl) {
    const m = origUrl.match(/netflix\.com\/([a-z]{2})(?:-[a-z]{2})?\/title/i);
    if (m) return m[1].toUpperCase();
    if (/netflix\.com\/title\//i.test(origUrl)) return "US";
  }
  const bodyMatch =
    res.body.match(/"country"\s*:\s*"([A-Z]{2})"/) ||
    res.body.match(/netflix\.com\/([a-z]{2})(?:-[a-z]{2})?\/title/i);
  return bodyMatch ? bodyMatch[1].toUpperCase() : "";
}

async function checkNetflix() {
  try {
    const [licensedRes, origRes] = await Promise.allSettled([
      httpGet("https://www.netflix.com/title/81280792"),
      httpGet("https://www.netflix.com/title/80018499")
    ]);
    const lic = licensedRes.status === "fulfilled" ? licensedRes.value : null;
    const orig = origRes.status === "fulfilled" ? origRes.value : null;

    if (!lic && !orig) return { text: "⚠️ 超时" };
    if (lic && lic.status === 200) {
      const region = extractNetflixRegion(lic);
      return { text: `✅ 完整解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    if (orig && orig.status === 200) {
      const region = extractNetflixRegion(orig);
      return { text: `🟡 仅自制剧${region ? ` (${formatRegion(region)})` : ""}` };
    }
    if ((lic && lic.status === 403) || (orig && orig.status === 403)) {
      return { text: "❌ 不可用 (IP 受限)" };
    }
    return { text: "❌ 未解锁" };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 4. Disney+（采用官方边缘 GraphQL 轻量探测口，彻底告别首页大包超时）
async function checkDisneyPlus() {
  try {
    const res = await httpGet("https://disney.api.edge.bamgrid.com/graph/v1/device/graphql", {
      Accept: "application/json"
    });
    if (res.status === 403 || res.status === 451) {
      return { text: "❌ 未解锁 (地区受限)" };
    }
    if (res.status === 401 || res.status === 200 || res.status === 400) {
      return { text: "✅ 已解锁" };
    }
    return { text: `❌ 未解锁 (HTTP ${res.status})` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 5. TikTok
async function checkTikTok() {
  try {
    const res = await httpGet("https://www.tiktok.com/explore");
    if (res.status === 403 || res.status === 451) return { text: "❌ 未解锁" };
    const regionMatch = res.body.match(/"region"\s*:\s*"([A-Z]{2})"/i);
    if (regionMatch) {
      const region = regionMatch[1].toUpperCase();
      if (region === "CN" || region === "HK") return { text: `❌ 未解锁 (${formatRegion(region)})` };
      return { text: `✅ 已解锁 (${formatRegion(region)})` };
    }
    if (res.status === 200) return { text: "🟡 可访问 (地区未识别)" };
    return { text: `❌ 未解锁 (HTTP ${res.status})` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 6. ChatGPT
async function checkChatGPT() {
  try {
    const [traceRes, appRes] = await Promise.allSettled([
      httpGet("https://chatgpt.com/cdn-cgi/trace"),
      httpGet("https://ios.chat.openai.com/public-api/mobile/server_status/v1", { Accept: "application/json" })
    ]);

    const loc = traceRes.status === "fulfilled" ? parseCfTraceLoc(traceRes.value.body) : "";
    const regionTag = loc ? ` (${formatRegion(loc)})` : "";
    if (loc && OPENAI_UNSUPPORTED.has(loc)) {
      return { text: `❌ 地区不支持${regionTag}` };
    }
    const app = appRes.status === "fulfilled" ? appRes.value : null;
    if (app && app.status >= 200 && app.status < 400 && !/unsupported_country/i.test(app.body)) {
      return { text: `✅ 可用${regionTag}` };
    }
    if (traceRes.status === "fulfilled" && traceRes.value.status === 200) {
      return { text: `🟡 Web 可达${regionTag}` };
    }
    return { text: `❌ 不可用${regionTag}` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 7. Google Gemini（官方轻量 API 探测，1.7s 精准区分地区支持，0 重定向）
async function checkGemini() {
  try {
    const res = await httpGet("https://generativelanguage.googleapis.com/v1beta/models", {
      Accept: "application/json"
    });
    if (/User location is not supported/i.test(res.body)) {
      return { text: "❌ 地区不支持" };
    }
    if (res.status === 403 || res.status === 401 || res.status === 400 || res.status === 200) {
      if (/PERMISSION_DENIED|API_KEY_INVALID|unregistered callers|Method doesn't allow/i.test(res.body) || res.status === 200) {
        return { text: "✅ 已解锁" };
      }
    }
    return { text: `❌ 不可用 (HTTP ${res.status})` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 8. Claude（官方 Anthropic API 探测口，900ms 秒回，避开 CF 证书链异常）
async function checkClaude() {
  try {
    const res = await httpGet("https://api.anthropic.com/v1/messages", {
      Accept: "application/json"
    });
    if (/unsupported|not available in your country|region/i.test(res.body)) {
      return { text: "❌ 地区不支持" };
    }
    if (res.status === 405 || res.status === 401 || res.status === 400 || res.status === 200) {
      return { text: "✅ 已解锁" };
    }
    if (res.status === 403) {
      return { text: "❌ 地区/IP 受限 (403)" };
    }
    return { text: `⚠️ 状态异常 (HTTP ${res.status})` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 9. Google 搜索防送中检测
async function checkGoogleSearch() {
  try {
    const res = await httpGet("https://www.google.com/search?q=1&hl=en", {
      Cookie: "CONSENT=YES+cb"
    });
    if (res.status === 429) return { text: "🟡 触发人机验证 (429)" };
    if (res.status !== 200) return { text: `⚠️ 异常 (HTTP ${res.status})` };
    if (/google\.cn|正在访问中国|g\.cn/i.test(res.body) && !/google\.com\/search/i.test(res.body)) {
      return { text: "⚠️ 疑似送中 (CN)" };
    }
    const locMatch = res.body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/) || res.body.match(/gl=([A-Z]{2})/);
    const cc = locMatch ? locMatch[1].toUpperCase() : "";
    if (cc === "CN") return { text: "⚠️ 疑似送中 (🇨🇳 CN)" };
    return { text: `✅ 正常未送中${cc ? ` (${formatRegion(cc)})` : ""}` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 10. Spotify
async function checkSpotify() {
  try {
    const res = await httpGet("https://open.spotify.com/");
    if (res.status === 403 || res.status === 451 || /not available in your country/i.test(res.body)) {
      return { text: "❌ 未解锁" };
    }
    if (res.status === 200) {
      const m = res.body.match(/"market"\s*:\s*"([A-Z]{2})"/i) || res.body.match(/"country"\s*:\s*"([A-Z]{2})"/i);
      const region = m ? m[1].toUpperCase() : "";
      return { text: `✅ 已解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    return { text: `❌ 未解锁 (HTTP ${res.status})` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

// 11. Bilibili 港澳台
async function checkBilibiliHKMOTW() {
  try {
    const res = await httpGet(
      "https://api.bilibili.com/pgc/player/web/playurl?avid=18281381&cid=29892777&qn=0&type=&otype=json&ep_id=183799&fourk=1&fnver=0&fnval=16&module=bangumi",
      { Accept: "application/json", Referer: "https://www.bilibili.com/" }
    );
    const j = safeJsonParse(res.body);
    if (!j) return { text: "⚠️ 解析失败" };
    if (j.code === 0) return { text: "✅ 已解锁港澳台" };
    if (j.code === -10403) {
      if (String(j.message || "").includes("地区")) return { text: "❌ 未解锁 (仅限港澳台)" };
      return { text: "✅ 已解锁港澳台" };
    }
    return { text: `❌ 未解锁 (${j.message || j.code})` };
  } catch (_) {
    return { text: "⚠️ 超时" };
  }
}

(async () => {
  const [geo, yt, nf, dp, tt, gpt, gem, claude, goog, sp, bili] = await Promise.all([
    checkGeoIP(),
    checkYouTube(),
    checkNetflix(),
    checkDisneyPlus(),
    checkTikTok(),
    checkChatGPT(),
    checkGemini(),
    checkClaude(),
    checkGoogleSearch(),
    checkSpotify(),
    checkBilibiliHKMOTW()
  ]);

  const geoCC = geo.ok ? geo.countryCode : "";
  const appendGeo = (text) => (geoCC && text === "✅ 已解锁" ? `✅ 已解锁 (${formatRegion(geoCC)})` : text);

  const rows = [
    ["YouTube", appendGeo(yt.text)],
    ["Netflix", nf.text],
    ["Disney+", appendGeo(dp.text)],
    ["TikTok", tt.text],
    ["ChatGPT", gpt.text],
    ["Gemini", appendGeo(gem.text)],
    ["Claude", appendGeo(claude.text)],
    ["Google 搜索", goog.text],
    ["Spotify", appendGeo(sp.text)],
    ["Bilibili 港澳台", bili.text]
  ];

  const geoLineText = geo.ok
    ? `IP: ${maskIpAddress(geo.ip)}\n地区: ${formatRegion(geo.countryCode) || geo.country} ${geo.city || ""}\n运营商: ${geo.isp || "-"}`
    : `GeoIP: ${geo.error}`;

  const textParts = [
    `【出口信息】\n${geoLineText}`,
    `【流媒体与 AI 解锁】\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}`,
    `【当前节点】\n📍 ${nodeName || "当前默认策略"}`
  ];

  let html = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; line-height: 1.65;">`;
  html += `<div style="margin-bottom: 10px;">`;
  html += `<b><font color="#6959CD">出口 GeoIP</font></b><br/>`;
  if (geo.ok) {
    html += `<b>IP：</b>${escapeHtml(maskIpAddress(geo.ip))}<br/>`;
    html += `<b>地区：</b>${escapeHtml(formatRegion(geo.countryCode) || geo.country)} ${escapeHtml(geo.city || "")}<br/>`;
    html += `<b>运营商：</b>${escapeHtml(geo.isp || "-")}`;
  } else {
    html += `<small style="color: gray;">${escapeHtml(geo.error)}</small>`;
  }
  html += `</div>`;

  html += `<div style="margin-bottom: 10px;">`;
  html += `<b><font color="#FF6347">—— 流媒体与 AI 解锁 ——</font></b><br/>`;
  for (const [name, statusText] of rows) {
    html += `<b>${escapeHtml(name)}：</b>${escapeHtml(statusText)}<br/>`;
  }
  html += `</div>`;

  html += `<div><font color="#6959CD"><b>节点 ➟ </b>${escapeHtml(nodeName || "当前默认策略")}</font></div>`;
  html += `</div>`;

  $done({
    title: "🎬 流媒体与 AI 解锁检测",
    content: textParts.join("\n\n"),
    htmlMessage: html,
    icon: "play.tv.fill",
    "title-color": "#34C759"
  });
})().catch((e) => {
  const msg = String(e && e.message ? e.message : e);
  $done({
    title: "🎬 流媒体与 AI 解锁检测",
    content: `🔴 检测异常：${msg}`,
    htmlMessage: `<div style="font-family: -apple-system, sans-serif; font-size: 15px;"><b>🔴 检测异常：${escapeHtml(msg)}</b></div>`,
    icon: "exclamationmark.triangle.fill",
    "title-color": "#FF3B30"
  });
});
