/*
 * 拼多多扫码取件页去广告净化脚本 (Loon 3.5+ V1 自研)
 * 彻底移除上游失效局域网 JS 替换逻辑，仅对扫码取件页做安全的 DOM 广告块剔除与 __NEXT_DATA__ 瘦身。
 */

const KEEPALIVE_SERVER_KEYS = new Set([
  "fastBindCMobilePreCheck",
  "queryStationPackageInfo"
]);

function isDivBoundary(ch) {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === ">" || ch === "/";
}

function removeGifContainer(html) {
  if (typeof html !== "string" || !html) return html || "";

  const marker = "index_gif-container";
  let pos = html.indexOf(marker);

  while (pos !== -1) {
    const open = html.lastIndexOf("<div", pos);
    if (open === -1) break;

    const openTagEnd = html.indexOf(">", open);
    if (openTagEnd === -1 || openTagEnd < pos || !isDivBoundary(html[open + 4])) {
      pos = html.indexOf(marker, pos + marker.length);
      continue;
    }

    let i = open;
    let depth = 0;
    let end = -1;

    while (i < html.length) {
      const nextOpen = html.indexOf("<div", i);
      const nextClose = html.indexOf("</div>", i);
      if (nextClose === -1) break;

      if (nextOpen !== -1 && nextOpen < nextClose) {
        if (isDivBoundary(html[nextOpen + 4])) {
          depth++;
        }
        i = nextOpen + 4;
      } else {
        depth--;
        i = nextClose + 6;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }

    if (end === -1) {
      pos = html.indexOf(marker, pos + marker.length);
      continue;
    }

    html = html.slice(0, open) + html.slice(end);
    pos = html.indexOf(marker, open);
  }

  return html;
}

function trimNextData(html) {
  if (typeof html !== "string" || !html) return html || "";

  let idPos = html.indexOf('id="__NEXT_DATA__"');
  if (idPos === -1) {
    idPos = html.indexOf("id='__NEXT_DATA__'");
  }
  if (idPos === -1) return html;

  const tagStart = html.lastIndexOf("<script", idPos);
  if (tagStart === -1) return html;

  const contentStart = html.indexOf(">", tagStart);
  if (contentStart === -1 || contentStart < idPos) return html;

  const tagEnd = html.indexOf("</script>", contentStart);
  if (tagEnd === -1) return html;

  const jsonText = html.slice(contentStart + 1, tagEnd);

  try {
    const data = JSON.parse(jsonText);
    const pageProps = data && data.props && data.props.pageProps;
    const serverData = pageProps && pageProps.serverData;

    if (!Array.isArray(serverData)) {
      return html;
    }

    const filtered = serverData.filter(
      (item) => item && typeof item.key === "string" && KEEPALIVE_SERVER_KEYS.has(item.key)
    );

    if (filtered.length === serverData.length) {
      return html;
    }

    pageProps.serverData = filtered;
    return html.slice(0, contentStart + 1) + JSON.stringify(data) + html.slice(tagEnd);
  } catch (e) {
    return html;
  }
}

function processBody(body) {
  if (typeof body !== "string" || !body) return null;

  let nextBody = removeGifContainer(body);
  nextBody = trimNextData(nextBody);

  return nextBody !== body ? nextBody : null;
}

function main() {
  const rawBody =
    typeof $response !== "undefined" && $response && typeof $response.body === "string"
      ? $response.body
      : "";

  if (!rawBody) {
    return $done({});
  }

  const nextBody = processBody(rawBody);
  if (nextBody === null) {
    return $done({});
  }

  return $done({ body: nextBody });
}

if (typeof $response !== "undefined" && typeof $done === "function") {
  main();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    removeGifContainer,
    trimNextData,
    processBody
  };
}
