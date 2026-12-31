/**
 * TestFlight 自动加入（防呆自研版 V1.1）
 *
 * 模式自动识别：
 * 1) request (Script V2)：捕获 TestFlight 账户令牌（account_id / session_id / request_id / x-session-digest），
 *    写入 $persistentStore 并弹窗提示关闭捕获开关（开关关闭时由 Loon 3.5+ 引擎层零唤醒拦截）；
 * 2) cron：防呆检查（APP_ID 为空或令牌缺失时仅写一行清晰中文日志并静默退出，绝不抛异常/不炸弹窗），
 *    支持从完整 https://testflight.apple.com/join/AbCdEfGh 链接中自动正则截取短码，
 *    内置 8.5s JS 安全超时熔断器与瞬态错误/429/5xx 轻量指数退避重试（400ms -> 800ms），
 *    查询状态为 OPEN 时自动 POST accept 加入并发送成功通知、自动从待抢列表移出。
 */

const KEYS = {
  accountId: "tf_auto_join_account_id",
  sessionId: "tf_auto_join_session_id",
  requestId: "tf_auto_join_request_id",
  sessionDigest: "tf_auto_join_session_digest",
  userAgent: "tf_auto_join_user_agent",
  joinedIds: "tf_auto_join_joined_ids",
  lastNotifyTs: "tf_auto_join_last_capture_notify"
};

const DEFAULT_UA = "TestFlight/3.5.2 CFNetwork/1498.700.2 Darwin/23.6.0";
const REQUEST_TIMEOUT_MS = 8500;
const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 400;
const UNRESOLVED_ARG_RE = /^(?:\$\{[a-zA-Z0-9_]+\}|\{[a-zA-Z0-9_]+\})$/;

function readStore(key) {
  try {
    if (typeof $persistentStore !== "undefined" && $persistentStore.read) {
      return $persistentStore.read(key) || "";
    }
  } catch (_) {}
  return "";
}

function writeStore(key, val) {
  try {
    if (typeof $persistentStore !== "undefined" && $persistentStore.write) {
      $persistentStore.write(String(val ?? ""), key);
    }
  } catch (_) {}
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== "object") return "";
  const target = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === target) {
      return String(headers[k] ?? "").trim();
    }
  }
  return "";
}

function parseRawAppIdArg() {
  try {
    if (typeof $argument !== "undefined" && $argument !== null) {
      if (typeof $argument === "object" && !Array.isArray($argument)) {
        const val = $argument.APP_ID ?? $argument.app_id ?? "";
        const s = String(val).trim();
        return UNRESOLVED_ARG_RE.test(s) ? "" : s;
      }
      if (typeof $argument === "string") {
        let s = $argument.trim();
        if (!s || UNRESOLVED_ARG_RE.test(s)) return "";
        if (s.startsWith("{") && s.endsWith("}")) {
          try {
            const obj = JSON.parse(s);
            const v = String(obj.APP_ID ?? obj.app_id ?? "").trim();
            return UNRESOLVED_ARG_RE.test(v) ? "" : v;
          } catch (_) {}
        }
        if (/^APP_ID\s*=/i.test(s)) {
          s = s.replace(/^APP_ID\s*=\s*/i, "");
        }
        s = s.replace(/^["']|["']$/g, "").trim();
        return UNRESOLVED_ARG_RE.test(s) ? "" : s;
      }
    }
  } catch (_) {}
  return readStore("APP_ID");
}

function extractAppIds(raw) {
  if (!raw || typeof raw !== "string") return { validIds: [], ignoredNotes: [] };
  const tokens = raw
    .split(/[,，;\n\r\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const validIds = [];
  const ignoredNotes = [];
  const seen = new Set();

  for (const token of tokens) {
    let code = token;
    const urlMatch = token.match(/testflight\.apple\.com\/join\/([A-Za-z0-9]+)/i);
    if (urlMatch) {
      code = urlMatch[1];
    } else {
      code = token.split(/[?#]/)[0].replace(/\/+$/, "");
    }

    if (/^id\d+$/i.test(code) || /^\d{9,}$/.test(code)) {
      ignoredNotes.push(`${token}(疑似纯数字AppID而非join短码)`);
      continue;
    }

    if (/^[A-Za-z0-9]{4,16}$/.test(code)) {
      if (!seen.has(code)) {
        seen.add(code);
        validIds.push(code);
      }
    } else {
      ignoredNotes.push(`${token}(格式无效)`);
    }
  }

  return { validIds, ignoredNotes };
}

function loadJoinedSet(currentInputIds) {
  try {
    const raw = readStore(KEYS.joinedIds);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return new Set();
    const inputSet = new Set(currentInputIds);
    // 若用户已从输入框删掉某些已抢短码，同步清理记录；仍在输入框中的已抢短码保留跳过
    const pruned = arr.filter((id) => inputSet.has(id));
    if (pruned.length !== arr.length) {
      writeStore(KEYS.joinedIds, JSON.stringify(pruned));
    }
    return new Set(pruned);
  } catch (_) {
    return new Set();
  }
}

function markIdJoined(appId) {
  try {
    const raw = readStore(KEYS.joinedIds);
    const arr = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(arr) ? arr : [];
    if (!list.includes(appId)) {
      list.push(appId);
      writeStore(KEYS.joinedIds, JSON.stringify(list));
    }
  } catch (_) {}
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestTf(method, url, headers, timeoutMs = REQUEST_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`请求超时 (${timeoutMs}ms)`));
      }
    }, timeoutMs);

    // 严禁传入小整数 timeout 字段（Loon 3.5 单位为毫秒），统一由上方 JS setTimeout 安全熔断
    const options = { url, headers };
    const cb = (err, resp, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) return reject(new Error(String(err)));
      resolve({
        status: Number(resp?.status || 0),
        body: typeof data === "string" ? data : String(data ?? "")
      });
    };

    if (method === "POST") {
      $httpClient.post(options, cb);
    } else {
      $httpClient.get(options, cb);
    }
  });
}

async function requestTfWithRetry(
  method,
  url,
  headers,
  maxRetries = MAX_RETRIES,
  baseDelayMs = BASE_RETRY_DELAY_MS
) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await requestTf(method, url, headers);
      const isRetryable =
        res.status === 0 || res.status === 429 || (res.status >= 500 && res.status < 600);
      if (!isRetryable || attempt === maxRetries) {
        return res;
      }
      const delay = baseDelayMs * Math.pow(2, attempt);
      console.log(`[AutoJoinTF] 请求返回 HTTP ${res.status}，${delay}ms 后进行第 ${attempt + 1} 次重试...`);
      await sleep(delay);
    } catch (err) {
      lastErr = err;
      if (attempt === maxRetries) {
        throw lastErr;
      }
      const delay = baseDelayMs * Math.pow(2, attempt);
      console.log(`[AutoJoinTF] 网络异常 (${err?.message || err})，${delay}ms 后进行第 ${attempt + 1} 次重试...`);
      await sleep(delay);
    }
  }
  throw lastErr || new Error("请求重试失败");
}

function handleCapture() {
  try {
    const url = String($request?.url || "");
    const headers = $request?.headers || {};
    const m = url.match(/\/v3\/accounts\/([^/]+)\/apps/i);
    if (!m) {
      $done({});
      return;
    }

    const accountId = m[1];
    const sessionId = getHeader(headers, "x-session-id") || getHeader(headers, "session_id");
    const requestId = getHeader(headers, "x-request-id") || getHeader(headers, "request_id");
    const sessionDigest = getHeader(headers, "x-session-digest");
    const ua = getHeader(headers, "user-agent");

    if (accountId && sessionId && requestId && sessionDigest) {
      writeStore(KEYS.accountId, accountId);
      writeStore(KEYS.sessionId, sessionId);
      writeStore(KEYS.requestId, requestId);
      writeStore(KEYS.sessionDigest, sessionDigest);
      if (ua) writeStore(KEYS.userAgent, ua);

      const now = Date.now();
      const lastTs = Number(readStore(KEYS.lastNotifyTs) || 0);
      if (now - lastTs > 10000) {
        writeStore(KEYS.lastNotifyTs, String(now));
        if (typeof $notification !== "undefined" && $notification.post) {
          $notification.post(
            "TestFlight 自动加入",
            "已成功捕获账号令牌",
            "请立即关闭「捕获账号令牌」开关，填好 TF 邀请码后再开启定时抢名额"
          );
        }
      }
      console.log("[AutoJoinTF] 已成功捕获并保存 TestFlight 账号令牌，请立即关闭捕获开关。");
    }
  } catch (e) {
    console.log(`[AutoJoinTF] 捕获令牌异常: ${e?.message || e}`);
  }
  $done({});
}

async function handleCron() {
  try {
    const rawArg = parseRawAppIdArg();
    const { validIds, ignoredNotes } = extractAppIds(rawArg);

    if (ignoredNotes.length > 0) {
      console.log(`[AutoJoinTF] 已忽略无效输入: ${ignoredNotes.join(", ")}`);
    }

    if (validIds.length === 0) {
      console.log("[AutoJoinTF] 未填写有效 TF 邀请码（APP_ID 为空），本次静默跳过。");
      $done();
      return;
    }

    const accountId = readStore(KEYS.accountId);
    const sessionId = readStore(KEYS.sessionId);
    const requestId = readStore(KEYS.requestId);
    const sessionDigest = readStore(KEYS.sessionDigest);
    const userAgent = readStore(KEYS.userAgent) || DEFAULT_UA;

    if (!accountId || !sessionId || !requestId || !sessionDigest) {
      console.log("[AutoJoinTF] 尚未捕获 TestFlight 账号令牌，请先开启「捕获账号令牌」并打开 TestFlight 抓包，本次静默跳过。");
      $done();
      return;
    }

    const joinedSet = loadJoinedSet(validIds);
    const pendingIds = validIds.filter((id) => !joinedSet.has(id));

    if (pendingIds.length === 0) {
      console.log("[AutoJoinTF] 所有已填邀请码均已成功加入并移出待抢列表，请关闭插件或添加新邀请码。");
      $done();
      return;
    }

    const headers = {
      "X-Session-Id": sessionId,
      "X-Request-Id": requestId,
      "X-Session-Digest": sessionDigest,
      Accept: "application/json",
      "User-Agent": userAgent
    };

    for (const appId of pendingIds) {
      try {
        const checkUrl = `https://testflight.apple.com/v3/accounts/${encodeURIComponent(accountId)}/ru/${encodeURIComponent(appId)}`;
        const res = await requestTfWithRetry("GET", checkUrl, headers);

        if (res.status === 401 || res.status === 403) {
          console.log(`[AutoJoinTF] 账号令牌已失效 (HTTP ${res.status})，请重新开启「捕获账号令牌」更新令牌。`);
          break;
        }

        if (res.status === 404) {
          console.log(`[AutoJoinTF] 邀请码 ${appId} 不存在或已过期 (HTTP 404)。`);
          continue;
        }

        if (res.status < 200 || res.status >= 300) {
          console.log(`[AutoJoinTF] 查询 ${appId} 失败 (HTTP ${res.status})。`);
          continue;
        }

        let json = null;
        try {
          json = JSON.parse(res.body);
        } catch (_) {
          console.log(`[AutoJoinTF] 解析 ${appId} 响应失败。`);
          continue;
        }

        const tfData = json?.data || {};
        const status = String(tfData.status || "").toUpperCase();
        const appName = tfData.app?.name || appId;

        if (status === "OPEN") {
          const acceptUrl = `https://testflight.apple.com/v3/accounts/${encodeURIComponent(accountId)}/ru/${encodeURIComponent(appId)}/accept`;
          const acceptRes = await requestTfWithRetry("POST", acceptUrl, headers);

          if (acceptRes.status >= 200 && acceptRes.status < 300) {
            markIdJoined(appId);
            console.log(`[AutoJoinTF] 🎉 成功加入 ${appName} (${appId})，已自动移出待抢列表。`);
            if (typeof $notification !== "undefined" && $notification.post) {
              $notification.post(
                "TestFlight 自动加入成功",
                `${appName} (${appId})`,
                "已自动移出待抢列表；若所有应用均已抢到请关闭本插件"
              );
            }
          } else {
            console.log(`[AutoJoinTF] ${appName} (${appId}) 有空位但加入失败 (HTTP ${acceptRes.status})。`);
          }
        } else if (status === "ACCEPTED") {
          markIdJoined(appId);
          console.log(`[AutoJoinTF] ${appName} (${appId}) 已在测试名单中，已移出待抢列表。`);
        } else {
          console.log(`[AutoJoinTF] ${appName} (${appId}) 当前状态: ${status || "UNKNOWN"}，继续等待名额。`);
        }
      } catch (innerErr) {
        console.log(`[AutoJoinTF] 检查 ${appId} 异常: ${innerErr?.message || innerErr}`);
      }
    }
  } catch (e) {
    console.log(`[AutoJoinTF] 定时任务异常: ${e?.message || e}`);
  }
  $done();
}

if (typeof $request !== "undefined" && $request) {
  handleCapture();
} else {
  handleCron();
}
