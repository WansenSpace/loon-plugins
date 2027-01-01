/**
 * 易捷加油布局与版本净化脚本 V2 (WansenSpace 自研 · binary_body_mode=true)
 * 作用：
 *   1. /app/update/AppVersion.json（UTF-8）：将 allLayout[].layoutVer 升级为 _c2 后缀以击穿客户端旧缓存
 *      并删除 sha1，确保客户端重新拉取且接受净化后的 AppLayout_*.json（单次击穿后不再重复拉取）。
 *   2. /app/layout/AppLayout_*.json（服务端实际为 GBK/GB18030 编码，响应头未声明 charset）：
 *      自动识别 UTF-8 与 GBK/GB18030，采用 PUA 字节映射完成 100% 无损 JSON 解析与回写（不损坏任何中文，
 *      且兼容 GBK 尾字节为 0x5C 反斜杠的汉字）：
 *      - 关闭右下角悬浮球（funOpen.homeBall.on = false）；
 *      - 移除全部分省 provinceLayout[*].home 中的 center（轮播腰封）与 goodsArea（活动/商品瀑布流）槽位；
 *      - 抹掉底栏「车生活（csh）」PNG 假红点（img_tab_new -> csh_tab4.png，img_tab_on_new -> csh_tab_on4.png）；
 *      - 禁用底栏「易捷商城（yjyxj）」跳微信与「车生活（csh）」跳外部网页（保留 5 格外观，纯防误触）。
 */
(() => {
    if (typeof $response === "undefined" || !$response || !$response.body) {
        return $done({});
    }

    const url = (typeof $request !== "undefined" && $request && $request.url) || "";
    const LAYOUT_VER_TAG = "_c2";

    // ---------- 二进制编码自检与无损互转（纯 JS，零 TextEncoder/TextDecoder 依赖，兼容 JSCore） ----------
    function toUint8Array(raw) {
        if (raw instanceof Uint8Array) return raw;
        if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
        if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
        return null;
    }

    function isValidUtf8(bytes) {
        let i = 0;
        const len = bytes.length;
        while (i < len) {
            const b = bytes[i];
            if (b < 0x80) {
                i += 1;
            } else if (b >= 0xC2 && b <= 0xDF) {
                if (i + 1 >= len || (bytes[i + 1] & 0xC0) !== 0x80) return false;
                i += 2;
            } else if (b >= 0xE0 && b <= 0xEF) {
                if (i + 2 >= len) return false;
                const b1 = bytes[i + 1];
                const b2 = bytes[i + 2];
                if ((b1 & 0xC0) !== 0x80 || (b2 & 0xC0) !== 0x80) return false;
                if (b === 0xE0 && b1 < 0xA0) return false;
                if (b === 0xED && b1 >= 0xA0) return false;
                i += 3;
            } else if (b >= 0xF0 && b <= 0xF4) {
                if (i + 3 >= len) return false;
                const b1 = bytes[i + 1];
                const b2 = bytes[i + 2];
                const b3 = bytes[i + 3];
                if ((b1 & 0xC0) !== 0x80 || (b2 & 0xC0) !== 0x80 || (b3 & 0xC0) !== 0x80) return false;
                if (b === 0xF0 && b1 < 0x90) return false;
                if (b === 0xF4 && b1 >= 0x90) return false;
                i += 4;
            } else {
                return false;
            }
        }
        return true;
    }

    function utf8Decode(bytes) {
        const chunks = [];
        let buf = "";
        let i = 0;
        const len = bytes.length;
        while (i < len) {
            const b = bytes[i];
            if (b < 0x80) {
                buf += String.fromCharCode(b);
                i += 1;
            } else if (b < 0xE0) {
                buf += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i + 1] & 0x3F));
                i += 2;
            } else if (b < 0xF0) {
                buf += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) | (bytes[i + 2] & 0x3F));
                i += 3;
            } else {
                const cp = (((b & 0x07) << 18) | ((bytes[i + 1] & 0x3F) << 12) | ((bytes[i + 2] & 0x3F) << 6) | (bytes[i + 3] & 0x3F)) - 0x10000;
                buf += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
                i += 4;
            }
            if (buf.length >= 8192) {
                chunks.push(buf);
                buf = "";
            }
        }
        if (buf.length) chunks.push(buf);
        return chunks.join("");
    }

    function utf8Encode(str) {
        const out = [];
        for (let i = 0; i < str.length; i++) {
            let cp = str.charCodeAt(i);
            if (cp >= 0xD800 && cp <= 0xDBFF && i + 1 < str.length) {
                const lo = str.charCodeAt(i + 1);
                if (lo >= 0xDC00 && lo <= 0xDFFF) {
                    cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                    i += 1;
                }
            }
            if (cp < 0x80) {
                out.push(cp);
            } else if (cp < 0x800) {
                out.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
            } else if (cp < 0x10000) {
                out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
            } else {
                out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
            }
        }
        return new Uint8Array(out);
    }

    // 无损将 GBK/GB18030 字节流映射为 JSON 安全的 JS 字符串（每个多字节序列独立封装为 BMP PUA，避免 0x5C 尾字节破坏 JSON 转义）
    function gbkBytesToSafeStr(bytes) {
        const chunks = [];
        let buf = "";
        let i = 0;
        const len = bytes.length;
        while (i < len) {
            const b = bytes[i];
            if (b < 0x80) {
                buf += String.fromCharCode(b);
                i += 1;
            } else if (b >= 0x81 && b <= 0xFE && i + 1 < len) {
                const b1 = bytes[i + 1];
                if (b1 >= 0x40 && b1 <= 0xFE && b1 !== 0x7F) {
                    buf += String.fromCharCode(0xE000 + (b - 0x80), 0xE100 + b1);
                    i += 2;
                } else if (b1 >= 0x30 && b1 <= 0x39 && i + 3 < len) {
                    buf += String.fromCharCode(
                        0xE000 + (b - 0x80),
                        0xE100 + b1,
                        0xE100 + bytes[i + 2],
                        0xE100 + bytes[i + 3]
                    );
                    i += 4;
                } else {
                    buf += String.fromCharCode(0xE100 + b);
                    i += 1;
                }
            } else {
                buf += String.fromCharCode(0xE100 + b);
                i += 1;
            }
            if (buf.length >= 8192) {
                chunks.push(buf);
                buf = "";
            }
        }
        if (buf.length) chunks.push(buf);
        return chunks.join("");
    }

    function safeStrToGbkBytes(str) {
        const out = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i);
            if (c >= 0xE001 && c <= 0xE07F) {
                out[i] = c - 0xE000 + 0x80;
            } else if (c >= 0xE100 && c <= 0xE1FF) {
                out[i] = c - 0xE100;
            } else {
                out[i] = c & 0xFF;
            }
        }
        return out;
    }

    // ---------- 解码输入 ----------
    const rawBody = $response.body;
    const rawBytes = toUint8Array(rawBody);
    let mode = "text";
    let textBody = "";

    if (rawBytes) {
        if (rawBytes.length === 0) return $done({});
        if (isValidUtf8(rawBytes)) {
            mode = "utf8";
            textBody = utf8Decode(rawBytes);
        } else {
            mode = "gbk";
            textBody = gbkBytesToSafeStr(rawBytes);
        }
    } else if (typeof rawBody === "string") {
        textBody = rawBody;
    } else {
        return $done({});
    }

    let data;
    try {
        data = JSON.parse(textBody);
    } catch (e) {
        console.log(`[Sinopec_AdBlock] JSON 解析失败 (mode=${mode}): ${e.message}`);
        return $done({});
    }

    if (!data || typeof data !== "object") {
        return $done({});
    }

    let bodyChanged = false;

    function disableFunJump(entry) {
        if (!entry || typeof entry !== "object") return false;
        let changed = false;
        if (entry.funType !== "disabled") {
            entry.funType = "disabled";
            changed = true;
        }
        if (entry.showType !== "newWindow") {
            entry.showType = "newWindow";
            changed = true;
        }
        const jumpKeys = ["userName", "path", "url", "appId", "query", "funNo"];
        for (let i = 0; i < jumpKeys.length; i++) {
            const k = jumpKeys[i];
            if (Object.prototype.hasOwnProperty.call(entry, k)) {
                delete entry[k];
                changed = true;
            }
        }
        return changed;
    }

    if (/\/app\/update\/AppVersion\.json/i.test(url)) {
        if (data.allLayout && typeof data.allLayout === "object") {
            for (const ver of Object.keys(data.allLayout)) {
                const entry = data.allLayout[ver];
                if (!entry || typeof entry !== "object") continue;
                if (typeof entry.layoutVer === "string") {
                    const baseVer = entry.layoutVer.replace(/_c\d*$/i, "");
                    const nextVer = `${baseVer}${LAYOUT_VER_TAG}`;
                    if (entry.layoutVer !== nextVer) {
                        entry.layoutVer = nextVer;
                        bodyChanged = true;
                    }
                }
                if (Object.prototype.hasOwnProperty.call(entry, "sha1")) {
                    delete entry.sha1;
                    bodyChanged = true;
                }
            }
        }
    } else if (/\/app\/layout\/AppLayout_[^/?]+\.json/i.test(url)) {
        // 1. 关闭右下角悬浮球（xfq_*）
        if (data.funOpen && typeof data.funOpen === "object") {
            if (!data.funOpen.homeBall || data.funOpen.homeBall.on !== false || Object.keys(data.funOpen.homeBall).length !== 1) {
                data.funOpen.homeBall = { on: false };
                bodyChanged = true;
            }
        }

        // 2. 移除全部分省首页 center（轮播腰封）与 goodsArea（活动/商品流）槽位
        if (data.provinceLayout && typeof data.provinceLayout === "object") {
            const removedKeys = new Set(["center", "goodsArea"]);
            for (const provKey of Object.keys(data.provinceLayout)) {
                const prov = data.provinceLayout[provKey];
                if (!prov || typeof prov !== "object" || !Array.isArray(prov.home)) continue;
                const filtered = prov.home.filter((item) => !item || !removedKeys.has(item.key));
                if (filtered.length !== prov.home.length) {
                    prov.home = filtered;
                    bodyChanged = true;
                }
            }
        }

        // 3. 底栏防误触与去假红点（保留 5 格外观，纯防误触）
        if (data.unifiedFun && typeof data.unifiedFun === "object") {
            // 3a. 禁用「易捷商城（yjyxj）」外跳微信小程序
            if (data.unifiedFun.yjyxj && disableFunJump(data.unifiedFun.yjyxj)) {
                bodyChanged = true;
            }

            // 3b. 抹掉「车生活（csh）」PNG 假红点 + 禁用外跳网页
            const csh = data.unifiedFun.csh;
            if (csh && typeof csh === "object") {
                if (csh.img_tab_new && csh.img_tab_new !== "csh_tab4.png") {
                    csh.img_tab_new = "csh_tab4.png";
                    bodyChanged = true;
                }
                if (csh.img_tab_on_new && csh.img_tab_on_new !== "csh_tab_on4.png") {
                    csh.img_tab_on_new = "csh_tab_on4.png";
                    bodyChanged = true;
                }
                if (disableFunJump(csh)) {
                    bodyChanged = true;
                }
            }
        }
    }

    if (!bodyChanged) {
        return $done({});
    }

    const outStr = JSON.stringify(data);
    if (mode === "gbk") {
        return $done({ body: safeStrToGbkBytes(outStr) });
    }
    if (mode === "utf8") {
        return $done({ body: utf8Encode(outStr) });
    }
    return $done({ body: outStr });
})();
