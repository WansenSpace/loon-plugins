/**
 * 摩托范配置页净化脚本 V1 (WansenSpace 自研)
 * 作用：净化 /expands/config/appWholeConfig?key=app_whole_config 响应体中的广告与推广字段及冗余 Tab，
 *       并在 data 为空时提供基础 3-Tab 兜底避免客户端回退旧缓存。
 */
(() => {
    if (!$response || !$response.body) return $done({});

    let body;
    try {
        body = JSON.parse($response.body);
    } catch (e) {
        console.log(`[MotorFans_AdBlock] JSON 解析失败: ${e.message}`);
        return $done({});
    }

    if (!body || typeof body !== "object") return $done({});

    let modified = false;

    const UNWANTED_TAB_TYPES = new Set([2, 3]);

    const REMOVED_KEYWORDS = [
        "_ad_",
        "splash",
        "adPatch",
        "AdFree",
        "adFeed",
        "AdTime",
        "AdAlert",
        "AdConfig",
        "cancelInspire",
        "financeAvoidChannel",
        "_popup_",
        "HomeKingKong",
        "MyWalletConfig",
        "insurance_product_url",
        "insurance_order_url",
    ];

    const FALLBACK_TITLES = {
        0: "首页",
        1: "玩圈",
        4: "我的",
    };
    const FALLBACK_TAB_TYPES = [0, 1, 4];

    const buildFallbackTab = (type, light) => {
        const index = type === 4 ? 5 : type + 1;
        return {
            titleColor: light ? "#333333" : "#C7C9D0",
            imageUrl: light
                ? `https://imgs3.58moto.com/img/app/${index}@3x.png`
                : `https://imgs3.58moto.com/img/icon2/black_${index}@3x.png`,
            type,
            title: FALLBACK_TITLES[type],
            selectedImageUrl: light
                ? `https://imgs3.58moto.com/img/app/${index}_s@3x.png`
                : `https://imgs3.58moto.com/img/icon2/black_${index}_s@3x.png`,
            selectedTitleColor: light ? "#111111" : "#C7C9D0",
        };
    };

    const getFallbackData = () => ({
        dymaicTabBar: FALLBACK_TAB_TYPES.map((type) => buildFallbackTab(type, true)),
        blackDymaicTabBar: FALLBACK_TAB_TYPES.map((type) => buildFallbackTab(type, false)),
    });

    const shouldRemoveTab = (item) => {
        const type = item && item.type;
        return UNWANTED_TAB_TYPES.has(type) || UNWANTED_TAB_TYPES.has(Number(type));
    };

    const shouldRemoveField = (key) =>
        REMOVED_KEYWORDS.some((keyword) => key.includes(keyword));

    const cleanFields = (node) => {
        if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i += 1) {
                cleanFields(node[i]);
            }
            return;
        }
        if (!node || typeof node !== "object") return;

        for (const key of Object.keys(node)) {
            if (shouldRemoveField(key)) {
                delete node[key];
                modified = true;
            } else {
                cleanFields(node[key]);
            }
        }
    };

    const processData = () => {
        let dataNode = body.data;
        if (dataNode === null || dataNode === undefined) {
            body.data = JSON.stringify(getFallbackData());
            modified = true;
            return;
        }

        const isDataString = typeof dataNode === "string";
        if (isDataString) {
            try {
                dataNode = JSON.parse(dataNode);
            } catch (e) {
                console.log(`[MotorFans_AdBlock] data JSON 解析失败: ${e.message}`);
                return;
            }
        }

        if (!dataNode || typeof dataNode !== "object") return;

        for (const tabKey of ["dymaicTabBar", "blackDymaicTabBar"]) {
            const items = dataNode[tabKey];
            if (!Array.isArray(items) || items.length === 0) continue;

            const filtered = items.filter((item) => !shouldRemoveTab(item));
            if (filtered.length !== items.length) {
                dataNode[tabKey] = filtered;
                modified = true;
            }
        }

        cleanFields(dataNode);

        if (isDataString && modified) {
            body.data = JSON.stringify(dataNode);
        }
    };

    processData();
    $done(modified ? { body: JSON.stringify(body) } : {});
})();
