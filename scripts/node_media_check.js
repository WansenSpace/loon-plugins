/**
 * 节点流媒体与 AI 解锁检测脚本 V1.0
 *
 * 特点：
 * - 零 Rule、零 MitM、零后台 Cron，仅在节点页长按节点触发 generic 测试；
 * - 全并发检测出口 GeoIP + YouTube + Netflix + Disney+ + TikTok + ChatGPT + Gemini + Claude + Spotify + Bilibili 港澳台；
 * - 单请求严格 6s 超时 + 全链路容错兜底，绝不卡死；
 * - 支持 MaskIP 参数（脱敏显示出口 IP）。
 */

const REQUEST_TIMEOUT_MS = 6000;
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const params = typeof $environment !== "undefined" && $environment.params ? $environment.params : {};
const nodeName = params.node || "";
const maskIP =
  typeof $argument === "object" && $argument !== null && $argument.MaskIP !== undefined
    ? $argument.MaskIP === true || String($argument.MaskIP).trim().toLowerCase() === "true"
    : typeof $persistentStore !== "undefined" && $persistentStore.read("MaskIP") === "true";

const OPENAI_UNSUPPORTED = new Set(["CN", "HK", "MO", "RU", "BY", "IR", "KP", "SY", "CU", "AF", "VE"]);
const CLAUDE_UNSUPPORTED = new Set(["CN", "HK", "MO", "RU", "BY", "IR", "KP", "SY", "CU"]);

function maskIpAddress(ip) {
  if (!maskIP || !ip) return ip;
  const str = String(ip).trim();
  const parts = str.split(".");
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (str.includes(":")) {
    const v6 = str.split(":");
    if (v6.length >= 4) {
      return `${v6.slice(0, 4).join(":")}:*`;
    }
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
    if (k.toLowerCase() === target) {
      return String(headers[k] ?? "");
    }
  }
  return "";
}

function httpGet(url, extraHeaders = {}, optionsOverride = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("请求超时"));
      }
    }, REQUEST_TIMEOUT_MS);

    const options = Object.assign(
      {
        url,
        timeout: Math.ceil(REQUEST_TIMEOUT_MS / 1000),
        headers: Object.assign(
          {
            "User-Agent": DESKTOP_UA,
            "Accept-Language": "en-US,en;q=0.9"
          },
          extraHeaders
        )
      },
      optionsOverride
    );
    if (nodeName) options.node = nodeName;

    $httpClient.get(options, (err, resp, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) return reject(new Error(String(err)));
      const status = Number(resp?.status || 0);
      resolve({
        status,
        headers: resp?.headers || {},
        body: typeof data === "string" ? data : String(data ?? "")
      });
    });
  });
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch (_) {
    return null;
  }
}

function parseCfTraceLoc(body) {
  const m = String(body || "").match(/^loc=([A-Z]{2})$/m);
  return m ? m[1].toUpperCase() : "";
}

// 1. 出口 GeoIP
async function checkGeoIP() {
  try {
    const res = await httpGet("http://ip-api.com/json?lang=zh-CN", { Accept: "application/json" });
    const j = safeJsonParse(res.body);
    if (j && j.status === "success") {
      return {
        ok: true,
        ip: j.query || "",
        countryCode: j.countryCode || "",
        country: j.country || "",
        city: j.city || "",
        isp: j.isp || j.org || ""
      };
    }
  } catch (_) {}

  try {
    const res = await httpGet("https://ipinfo.io/json", { Accept: "application/json" });
    const j = safeJsonParse(res.body);
    if (j && j.ip) {
      return {
        ok: true,
        ip: j.ip,
        countryCode: j.country || "",
        country: j.country || "",
        city: j.city || "",
        isp: j.org || ""
      };
    }
  } catch (_) {}

  return { ok: false, error: "GeoIP 获取失败" };
}

// 2. YouTube Premium
async function checkYouTube(geoCountryCode) {
  try {
    const res = await httpGet("https://www.youtube.com/premium", {
      Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+100"
    });
    if (res.status === 403 || res.status === 451) {
      return { status: "blocked", text: "❌ 不可用" };
    }
    if (/is not available in your country|This service is not available|"isAvailableInCountry"\s*:\s*false/i.test(res.body)) {
      return { status: "no", text: "❌ 未解锁" };
    }
    const regionMatch =
      res.body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/) ||
      res.body.match(/"INNERTUBE_CONTEXT_GL"\s*:\s*"([A-Z]{2})"/);
    const region = regionMatch ? regionMatch[1] : geoCountryCode || "US";
    if (res.status === 200) {
      return { status: "ok", text: `✅ 已解锁 (${formatRegion(region)})` };
    }
    return { status: "warn", text: `⚠️ 状态异常 (HTTP ${res.status})` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 3. Netflix (非自制剧 81280792 + 自制剧 80018499)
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

async function checkNetflix(geoCountryCode) {
  try {
    const [licensedRes, origRes] = await Promise.allSettled([
      httpGet("https://www.netflix.com/title/81280792"),
      httpGet("https://www.netflix.com/title/80018499")
    ]);

    const lic = licensedRes.status === "fulfilled" ? licensedRes.value : null;
    const orig = origRes.status === "fulfilled" ? origRes.value : null;

    if (!lic && !orig) {
      return { status: "err", text: "⚠️ 检测超时" };
    }
    if (lic && lic.status === 200) {
      const region = extractNetflixRegion(lic) || geoCountryCode || "";
      return { status: "ok", text: `✅ 完整解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    if (orig && orig.status === 200) {
      const region = extractNetflixRegion(orig) || geoCountryCode || "";
      return { status: "partial", text: `🟡 仅自制剧${region ? ` (${formatRegion(region)})` : ""}` };
    }
    if ((lic && lic.status === 403) || (orig && orig.status === 403)) {
      return { status: "no", text: "❌ 不可用 (IP 受限)" };
    }
    return { status: "no", text: "❌ 未解锁" };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 4. Disney+
async function checkDisneyPlus(geoCountryCode) {
  try {
    const res = await httpGet("https://www.disneyplus.com/");
    if (res.status === 403 || res.status === 451) {
      return { status: "no", text: "❌ 未解锁" };
    }
    if (/not available in your region|currently unavailable|\/unavailable/i.test(res.body)) {
      return { status: "no", text: "❌ 未解锁" };
    }
    if (res.status === 200) {
      const regionMatch =
        res.body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/) ||
        res.body.match(/disneyplus\.com\/[a-z]{2}-([a-z]{2})/i);
      const region = regionMatch ? regionMatch[1].toUpperCase() : geoCountryCode || "";
      return { status: "ok", text: `✅ 已解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    return { status: "no", text: `❌ 未解锁 (HTTP ${res.status})` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 5. TikTok
async function checkTikTok() {
  try {
    const res = await httpGet("https://www.tiktok.com/explore");
    if (res.status === 403 || res.status === 451) {
      return { status: "no", text: "❌ 未解锁" };
    }
    const regionMatch = res.body.match(/"region"\s*:\s*"([A-Z]{2})"/i);
    if (regionMatch) {
      const region = regionMatch[1].toUpperCase();
      if (region === "CN" || region === "HK") {
        return { status: "no", text: `❌ 未解锁 (${formatRegion(region)})` };
      }
      return { status: "ok", text: `✅ 已解锁 (${formatRegion(region)})` };
    }
    if (res.status === 200) {
      return { status: "partial", text: "🟡 可访问 (地区未识别)" };
    }
    return { status: "no", text: `❌ 未解锁 (HTTP ${res.status})` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 6. ChatGPT
async function checkChatGPT() {
  try {
    const [traceRes, webRes, appRes] = await Promise.allSettled([
      httpGet("https://chatgpt.com/cdn-cgi/trace"),
      httpGet("https://chatgpt.com/"),
      httpGet("https://ios.chat.openai.com/public-api/mobile/server_status/v1", { Accept: "application/json" })
    ]);

    const loc = traceRes.status === "fulfilled" ? parseCfTraceLoc(traceRes.value.body) : "";
    if (loc && OPENAI_UNSUPPORTED.has(loc)) {
      return { status: "no", text: `❌ 地区不支持 (${formatRegion(loc)})` };
    }

    const web = webRes.status === "fulfilled" ? webRes.value : null;
    const app = appRes.status === "fulfilled" ? appRes.value : null;
    const webOk = web && web.status >= 200 && web.status < 400 && !/unsupported_country|not available in your country/i.test(web.body);
    const appOk = app && app.status >= 200 && app.status < 400 && !/unsupported_country/i.test(app.body);
    const regionTag = loc ? ` (${formatRegion(loc)})` : "";

    if (webOk && appOk) return { status: "ok", text: `✅ Web/App 可用${regionTag}` };
    if (appOk) return { status: "partial", text: `🟡 仅 App 可用${regionTag}` };
    if (webOk) return { status: "partial", text: `🟡 仅 Web 可用${regionTag}` };
    if (web && /unsupported_country/i.test(web.body)) {
      return { status: "no", text: `❌ 地区不支持${regionTag}` };
    }
    return { status: "no", text: `❌ 不可用${regionTag}` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 7. Google Gemini
async function checkGemini(geoCountryCode) {
  try {
    const res = await httpGet("https://gemini.google.com/app", {
      Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+100"
    });
    if (
      res.status === 403 ||
      /13575153|isn't currently supported|not available in your country|Gemini isn’t currently supported/i.test(res.body)
    ) {
      return { status: "no", text: `❌ 地区不支持${geoCountryCode ? ` (${formatRegion(geoCountryCode)})` : ""}` };
    }
    if (res.status === 200) {
      const m = res.body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/) || res.body.match(/"gl"\s*:\s*"([A-Z]{2})"/);
      const region = m ? m[1].toUpperCase() : geoCountryCode || "";
      if (region && ["CN", "HK", "MO", "RU", "BY"].includes(region)) {
        return { status: "no", text: `❌ 地区不支持 (${formatRegion(region)})` };
      }
      return { status: "ok", text: `✅ 已解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    return { status: "no", text: `❌ 不可用 (HTTP ${res.status})` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 8. Claude
async function checkClaude() {
  try {
    const [traceRes, pageRes] = await Promise.allSettled([
      httpGet("https://claude.ai/cdn-cgi/trace"),
      httpGet("https://claude.ai/login")
    ]);
    const loc = traceRes.status === "fulfilled" ? parseCfTraceLoc(traceRes.value.body) : "";
    const regionTag = loc ? ` (${formatRegion(loc)})` : "";

    if (loc && CLAUDE_UNSUPPORTED.has(loc)) {
      return { status: "no", text: `❌ 地区不支持${regionTag}` };
    }
    const page = pageRes.status === "fulfilled" ? pageRes.value : null;
    if (!page) {
      return { status: "err", text: `⚠️ 检测超时${regionTag}` };
    }
    if (/unavailable-country|App unavailable|not available in your country/i.test(page.body)) {
      return { status: "no", text: `❌ 地区不支持${regionTag}` };
    }
    if (page.status === 200) {
      return { status: "ok", text: `✅ 已解锁${regionTag}` };
    }
    const cfMitigated = getHeader(page.headers, "cf-mitigated");
    if (page.status === 403 && cfMitigated) {
      return { status: "partial", text: `🟡 CF 盾拦截${regionTag}` };
    }
    return { status: "no", text: `❌ 不可用 (HTTP ${page.status})${regionTag}` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 9. Spotify
async function checkSpotify(geoCountryCode) {
  try {
    const res = await httpGet("https://open.spotify.com/");
    if (res.status === 403 || res.status === 451 || /not available in your country/i.test(res.body)) {
      return { status: "no", text: "❌ 未解锁" };
    }
    if (res.status === 200) {
      const m = res.body.match(/"market"\s*:\s*"([A-Z]{2})"/i) || res.body.match(/"country"\s*:\s*"([A-Z]{2})"/i);
      const region = m ? m[1].toUpperCase() : geoCountryCode || "";
      return { status: "ok", text: `✅ 已解锁${region ? ` (${formatRegion(region)})` : ""}` };
    }
    return { status: "no", text: `❌ 未解锁 (HTTP ${res.status})` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

// 10. Bilibili 港澳台
async function checkBilibiliHKMOTW() {
  try {
    const res = await httpGet(
      "https://api.bilibili.com/pgc/player/web/playurl?avid=18281381&cid=29892777&qn=0&type=&otype=json&ep_id=183799&fourk=1&fnver=0&fnval=16&module=bangumi",
      { Accept: "application/json", Referer: "https://www.bilibili.com/" }
    );
    const j = safeJsonParse(res.body);
    if (!j) return { status: "err", text: "⚠️ 解析失败" };
    if (j.code === 0) {
      return { status: "ok", text: "✅ 已解锁港澳台" };
    }
    if (j.code === -10403) {
      if (String(j.message || "").includes("地区")) {
        return { status: "no", text: "❌ 未解锁 (仅限港澳台)" };
      }
      return { status: "ok", text: "✅ 已解锁港澳台" };
    }
    return { status: "no", text: `❌ 未解锁 (${j.message || j.code})` };
  } catch (e) {
    return { status: "err", text: `⚠️ 检测超时 (${e.message})` };
  }
}

(async () => {
  if (!nodeName) {
    $done({
      title: "🎬 流媒体与 AI 解锁检测",
      content: "未获取到节点名称，请在节点页面长按具体节点运行。",
      icon: "exclamationmark.triangle.fill"
    });
    return;
  }

  // 先或并发获取 GeoIP（需要地区码作为未显式返回地区时的温和兜底）
  const geo = await checkGeoIP();
  const geoCC = geo.ok ? geo.countryCode : "";

  const [yt, nf, dp, tt, gpt, gem, claude, sp, bili] = await Promise.all([
    checkYouTube(geoCC),
    checkNetflix(geoCC),
    checkDisneyPlus(geoCC),
    checkTikTok(),
    checkChatGPT(),
    checkGemini(geoCC),
    checkClaude(),
    checkSpotify(geoCC),
    checkBilibiliHKMOTW()
  ]);

  const rows = [
    ["YouTube", yt.text],
    ["Netflix", nf.text],
    ["Disney+", dp.text],
    ["TikTok", tt.text],
    ["ChatGPT", gpt.text],
    ["Gemini", gem.text],
    ["Claude", claude.text],
    ["Spotify", sp.text],
    ["Bilibili 港澳台", bili.text]
  ];

  const geoLineText = geo.ok
    ? `IP: ${maskIpAddress(geo.ip)}\n地区: ${formatRegion(geo.countryCode) || geo.country} ${geo.city || ""}\n运营商: ${geo.isp || "-"}`
    : `GeoIP: ${geo.error}`;

  const textParts = [
    `【出口信息】\n${geoLineText}`,
    `【流媒体与 AI 解锁】\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}`,
    `【当前节点】\n📍 ${nodeName}`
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

  html += `<div><font color="#6959CD"><b>节点 ➟ </b>${escapeHtml(nodeName)}</font></div>`;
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
