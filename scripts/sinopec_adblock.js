/**
 * 易捷加油布局与版本净化脚本 V1 (WansenSpace 自研)
 * 作用：
 *   1. /app/update/AppVersion.json：为 allLayout[].layoutVer 追加 _c 标记以击穿旧版布局缓存并删除 sha1，
 *      确保客户端重新拉取且接受净化后的 AppLayout_*.json（单次击穿后不再重复拉取）。
 *   2. /app/layout/AppLayout_*.json：关闭右下角悬浮球（funOpen.homeBall.on = false），
 *      并移除全部分省 provinceLayout[*].home 中的 center（轮播腰封）与 goodsArea（活动卡片/商品瀑布流）槽位。
 */
(() => {
    if (typeof $response === "undefined" || !$response || !$response.body) {
        return $done({});
    }

    const url = (typeof $request !== "undefined" && $request && $request.url) || "";
    let data;
    try {
        data = JSON.parse($response.body);
    } catch (e) {
        console.log(`[Sinopec_AdBlock] JSON 解析失败: ${e.message}`);
        return $done({});
    }

    if (!data || typeof data !== "object") {
        return $done({});
    }

    let bodyChanged = false;

    if (/\/app\/update\/AppVersion\.json/i.test(url)) {
        if (data.allLayout && typeof data.allLayout === "object") {
            for (const ver of Object.keys(data.allLayout)) {
                const entry = data.allLayout[ver];
                if (!entry || typeof entry !== "object") continue;
                if (typeof entry.layoutVer === "string" && !entry.layoutVer.endsWith("_c")) {
                    entry.layoutVer = `${entry.layoutVer}_c`;
                    bodyChanged = true;
                }
                if (Object.prototype.hasOwnProperty.call(entry, "sha1")) {
                    delete entry.sha1;
                    bodyChanged = true;
                }
            }
        }
    } else if (/\/app\/layout\/AppLayout_[^/?]+\.json/i.test(url)) {
        if (data.funOpen && typeof data.funOpen === "object") {
            if (!data.funOpen.homeBall || data.funOpen.homeBall.on !== false) {
                data.funOpen.homeBall = { on: false };
                bodyChanged = true;
            }
        }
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
    }

    $done(bodyChanged ? { body: JSON.stringify(data) } : {});
})();
