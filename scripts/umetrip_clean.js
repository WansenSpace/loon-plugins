/*
 * 航旅纵横 (Umetrip) 深度去广告与页面精简脚本 V10 (Loon 3.5+ Script V2 response if, binary_body_mode=true)
 * 仓库：https://github.com/WansenSpace/loon-plugins
 * 原理：
 *   航旅纵横 /gateway/api/umetrip/native 使用未加密 Protobuf 响应，外层通用信封为：
 *     f2=1 (status), f4=timestamp, f5=rpid, f7={ f1=payload, f2=0, f4=0 }
 *   本脚本在字节级精准解析与重组 Protobuf（原样保留未改动字段字节，纯 JS UTF-8 编解码，兼容 JSCore）：
 *   1. rpid=1000019 (sns.umetrip.com)             : 清空开屏页广告池与三方竞价配置，设置 Cache-Control: no-store
 *   2. rpid=1420002 (appmsg.umetrip.com)          : 清空全站运营中心弹窗
 *   3. rpid=1370126 (activity.umetrip.com)        : 移除行程列表页底部会员运营条幅
 *   4. rpid=1370279 (activity.umetrip.com)        : 移除「可免费试用30天」会员推广横幅
 *   5. rpid=1370286 (umerp.umetrip.com)           : 移除「我的」页航旅会权益卡片（置非成功码）
 *   6. rpid=1000028 (umestartup.umetrip.com)      : 关闭自研 HTTPDNS (UmeDNS) 防绕过 MitM，归零弹窗计数与广告超时
 *   7. rpid=1000002 (umehome.umetrip.com)         : 精简首页探索页（移除右上角积分入口、机上商城、周年庆及推广卡片，保留搜索/消息/金刚位）
 *   8. rpid=1000029 (opactivity.umetrip.com)      : 精简无行程首页瀑布流（仅保留机场概览卡片，移除酒店/租车/今日热议等推广）
 *   9. rpid=1100001 (umerp.umetrip.com)           : 精简「我的」页面 26.7 新版（多分区/多 item 扫描、忽略 advert 大小写、整槽移除腰部 Banner/会员卡/礼金中心/礼金待领取横条/票券权益/一元惊喜运营位并设 no-store）
 *  10. rpid=1060060 (umeflightstatus.umetrip.com) : 移除「动态」Tab 底部榜单（热门/风景榜/盘旋榜/延误榜/准点榜/到达榜），保留实时动态与机场特情
 *  11. rpid=1430002 (umerp.umetrip.com)           : 隐藏底部导航栏「经验」Tab（f4 置 0 并移除名称/图标/跳转入口）
 *  12. rpid=1430124 / 1430021 / 1430109 / 1430064 / 1430118 / 1430157 / 1800137 / 1800142 (sns.umetrip.com)
 *                                                 : 清空「经验」Tab 社区内容（1430021 返回合法空对象 0a 00 优雅退出骨架屏）
 */

(function () {
  if (typeof $response === "undefined" || !$response || !$response.body) {
    return $done({});
  }

  // ==================== 1. 极简纯 JS UTF-8 编解码（兼容 Loon JSCore） ====================
  function utf8Decode(bytes) {
    let out = "";
    let i = 0;
    const len = bytes.length;
    while (i < len) {
      const c = bytes[i++];
      if (c < 0x80) {
        out += String.fromCharCode(c);
      } else if ((c & 0xe0) === 0xc0 && i < len) {
        const c2 = bytes[i++];
        out += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
      } else if ((c & 0xf0) === 0xe0 && i + 1 < len) {
        const c2 = bytes[i++];
        const c3 = bytes[i++];
        out += String.fromCharCode(((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f));
      } else if ((c & 0xf8) === 0xf0 && i + 2 < len) {
        const c2 = bytes[i++];
        const c3 = bytes[i++];
        const c4 = bytes[i++];
        let cp = ((c & 0x07) << 18) | ((c2 & 0x3f) << 12) | ((c3 & 0x3f) << 6) | (c4 & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else {
        out += "\ufffd";
      }
    }
    return out;
  }

  function utf8Encode(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let cp = str.charCodeAt(i);
      if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
        const lo = str.charCodeAt(i + 1);
        if (lo >= 0xdc00 && lo <= 0xdfff) {
          cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
          i++;
        }
      }
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      } else if (cp < 0x10000) {
        out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      }
    }
    return new Uint8Array(out);
  }

  // ==================== 2. 极简 Protobuf Wire-Format 读写器（零失真） ====================
  function readVarint(buf, pos) {
    let val = 0;
    let mul = 1;
    while (pos < buf.length) {
      const b = buf[pos++];
      val += (b & 0x7f) * mul;
      if ((b & 0x80) === 0) return { val, pos };
      mul *= 128;
      if (mul > 1e16) return null;
    }
    return null;
  }

  function writeVarint(num) {
    const out = [];
    let n = num;
    while (n >= 0x80) {
      out.push((n % 0x80) | 0x80);
      n = Math.floor(n / 128);
    }
    out.push(n & 0x7f);
    return out;
  }

  function decodeFields(buf) {
    const fields = [];
    let pos = 0;
    while (pos < buf.length) {
      const tagStart = pos;
      const tag = readVarint(buf, pos);
      if (!tag) return null;
      pos = tag.pos;
      const fieldNum = Math.floor(tag.val / 8);
      const wireType = tag.val % 8;
      if (fieldNum <= 0) return null;

      if (wireType === 0) {
        const v = readVarint(buf, pos);
        if (!v) return null;
        pos = v.pos;
        fields.push({ f: fieldNum, w: 0, val: v.val, raw: buf.subarray(tagStart, pos) });
      } else if (wireType === 1) {
        if (pos + 8 > buf.length) return null;
        pos += 8;
        fields.push({ f: fieldNum, w: 1, raw: buf.subarray(tagStart, pos) });
      } else if (wireType === 2) {
        const len = readVarint(buf, pos);
        if (!len) return null;
        pos = len.pos;
        const n = len.val;
        if (n < 0 || pos + n > buf.length) return null;
        const data = buf.subarray(pos, pos + n);
        pos += n;
        fields.push({ f: fieldNum, w: 2, data, raw: buf.subarray(tagStart, pos) });
      } else if (wireType === 5) {
        if (pos + 4 > buf.length) return null;
        pos += 4;
        fields.push({ f: fieldNum, w: 5, raw: buf.subarray(tagStart, pos) });
      } else {
        return null;
      }
    }
    return fields;
  }

  function encodeVarintField(fieldNum, val) {
    const tagBytes = writeVarint(fieldNum * 8 + 0);
    const valBytes = writeVarint(val);
    const out = new Uint8Array(tagBytes.length + valBytes.length);
    out.set(tagBytes, 0);
    out.set(valBytes, tagBytes.length);
    return out;
  }

  function encodeLengthDelimited(fieldNum, dataBytes) {
    const tagBytes = writeVarint(fieldNum * 8 + 2);
    const lenBytes = writeVarint(dataBytes.length);
    const out = new Uint8Array(tagBytes.length + lenBytes.length + dataBytes.length);
    out.set(tagBytes, 0);
    out.set(lenBytes, tagBytes.length);
    out.set(dataBytes, tagBytes.length + lenBytes.length);
    return out;
  }

  function encodeFields(fields) {
    const parts = [];
    let total = 0;
    for (let i = 0; i < fields.length; i++) {
      const item = fields[i];
      let chunk = item.raw;
      if (item.dirty) {
        if (item.w === 2) chunk = encodeLengthDelimited(item.f, item.data);
        else if (item.w === 0) chunk = encodeVarintField(item.f, item.val);
      }
      parts.push(chunk);
      total += chunk.length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < parts.length; i++) {
      out.set(parts[i], offset);
      offset += parts[i].length;
    }
    return out;
  }

  function getStrField(fields, num) {
    for (let i = 0; i < fields.length; i++) {
      if (fields[i].f === num && fields[i].w === 2) {
        return utf8Decode(fields[i].data);
      }
    }
    return "";
  }

  function getVarintField(fields, num) {
    for (let i = 0; i < fields.length; i++) {
      if (fields[i].f === num && fields[i].w === 0) {
        return fields[i].val;
      }
    }
    return -1;
  }

  function isReadableUtf8(bytes) {
    if (!bytes || bytes.length === 0 || bytes.length > 2048) return false;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b < 0x09 || (b > 0x0d && b < 0x20) || b === 0x7f) return false;
    }
    return true;
  }

  function collectStrings(fields, depth, out) {
    if (!fields || depth > 2) return out;
    for (let i = 0; i < fields.length; i++) {
      const item = fields[i];
      if (item.w !== 2 || !item.data || item.data.length === 0) continue;
      if (isReadableUtf8(item.data)) {
        const s = utf8Decode(item.data);
        if (s && s.indexOf("\ufffd") === -1) {
          out.push(s);
        }
      }
      if (depth < 2 && item.data.length <= 4096) {
        const nested = decodeFields(item.data);
        if (nested && nested.length > 0) {
          collectStrings(nested, depth + 1, out);
        }
      }
    }
    return out;
  }

  function getReqHeader(name) {
    const headers = typeof $request !== "undefined" && $request && $request.headers ? $request.headers : null;
    if (!headers) return "";
    const target = name.toLowerCase();
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === target) return String(headers[k] || "").trim();
    }
    return "";
  }

  // ==================== 3. 读取二进制响应并解析通用信封 ====================
  const rawBody = $response.body;
  let bodyBytes;
  if (rawBody instanceof Uint8Array) {
    bodyBytes = rawBody;
  } else if (rawBody instanceof ArrayBuffer) {
    bodyBytes = new Uint8Array(rawBody);
  } else if (ArrayBuffer.isView(rawBody)) {
    bodyBytes = new Uint8Array(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
  } else {
    return $done({});
  }
  if (!bodyBytes || bodyBytes.length === 0) {
    return $done({});
  }

  const rootFields = decodeFields(bodyBytes);
  if (!rootFields) {
    return $done({});
  }

  const rpid = getReqHeader("rpid") || getStrField(rootFields, 5);
  const STRIP_RPIDS = {
    "1000019": true, // 开屏广告（含预取池与竞价配置）
    "1420002": true, // 全站运营中心弹窗
    "1370126": true, // 行程列表页底部会员运营条幅
    "1370279": true, // 会员「可免费试用30天」推广横幅
    "1060060": true, // 「动态」Tab 底部榜单（热门/风景榜/盘旋榜/延误榜/准点榜/到达榜）
    "1430109": true, // 「经验」Tab 帖子投票卡片
    "1430064": true, // 「经验」Tab 本地聊天室
    "1430118": true, // 「经验」Tab 同航线圈友
    "1430157": true, // 「经验」Tab 顶部头像/浮标入口
    "1800137": true, // 「经验」Tab 未点评行程卡片
    "1800142": true  // 「经验」Tab 点评榜（航司服务榜/机场设施榜）
  };

  const EMPTY_MSG_RPIDS = {
    "1430021": true  // 「经验」Tab 帖子流：返回合法空对象 f7.f1={} (0a 00)，避免 data==null 卡在「加载中...」
  };

  const SPECIAL_RPIDS = {
    "1430002": true, // 底部导航栏「经验」Tab 开关配置（f4 置 0 并移除图标/跳转入口，直接隐藏底部「经验」Tab）
    "1430124": true, // 「经验」Tab 广场配置（保留基础壳子 f1~f4，移除所有社区与音频卡片）
    "1370286": true, // 「我的」页航旅会特权卡片（置非成功码）
    "1000028": true, // 全局启动配置（关闭 UmeDNS）
    "1000002": true, // 首页探索页
    "1000029": true, // 无行程首页瀑布流
    "1100001": true  // 「我的」页面 26.7 新版
  };

  if (!STRIP_RPIDS[rpid] && !EMPTY_MSG_RPIDS[rpid] && !SPECIAL_RPIDS[rpid]) {
    return $done({});
  }

  const f7Field = rootFields.find((x) => x.f === 7 && x.w === 2);
  if (!f7Field) {
    return $done({});
  }
  const f7Fields = decodeFields(f7Field.data);
  if (!f7Fields) {
    return $done({});
  }

  let modified = false;
  let customHeaders = null;

  function stripF7Payload() {
    const before = f7Fields.length;
    const filtered = f7Fields.filter((x) => x.f !== 1);
    if (filtered.length !== before) {
      f7Field.data = encodeFields(filtered);
      f7Field.dirty = true;
      modified = true;
    }
  }

  try {
    // 1. 纯广告 / 弹窗 / 动态底部榜单：清空 f7.f1，保留 f7.f2=0 成功信封
    if (STRIP_RPIDS[rpid]) {
      stripF7Payload();
      if (rpid === "1000019" && $response.headers) {
        customHeaders = Object.assign({}, $response.headers, { "Cache-Control": "no-store" });
      }
    }

    // 1.2 「经验」Tab 帖子流 (1430021)：将 f7.f1 置为空 Protobuf 对象 (0a 00)，
    //     客户端反序列化后得到非空对象（list=[], hasMore=false），立刻结束「加载中...」状态
    else if (EMPTY_MSG_RPIDS[rpid]) {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        f7_1.data = new Uint8Array(0);
        f7_1.dirty = true;
      } else {
        f7Fields.unshift({ f: 1, w: 2, data: new Uint8Array(0), dirty: true });
      }
      f7Field.data = encodeFields(f7Fields);
      f7Field.dirty = true;
      modified = true;
    }

    // 1.4 底部导航栏「经验」Tab 下发配置 (1430002)：
    //     将 f4(开关位) 置为 0，清空 f1(名称)/f2/f3(图标) 并移除 f5(Weex 跳转入口)，直接隐藏底部「经验」Tab
    else if (rpid === "1430002") {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        const tabFields = decodeFields(f7_1.data);
        if (tabFields) {
          const kept = [];
          for (let i = 0; i < tabFields.length; i++) {
            const tf = tabFields[i];
            if (tf.f === 1 || tf.f === 2 || tf.f === 3 || tf.f === 5) {
              continue; // 移除名称、图标与跳转配置
            }
            if (tf.f === 4 && tf.w === 0) {
              tf.val = 0;
              tf.dirty = true;
            }
            kept.push(tf);
          }
          f7_1.data = encodeFields(kept);
          f7_1.dirty = true;
          f7Field.data = encodeFields(f7Fields);
          f7Field.dirty = true;
          modified = true;
          if ($response.headers) {
            customHeaders = Object.assign({}, $response.headers, { "Cache-Control": "no-store" });
          }
        }
      }
    }

    // 1.5 「经验」Tab 广场配置 (1430124)：保留基础用户信息 (f1~f4)，
    //     彻底移除 f13(经验/讨论按钮)、f14、f15(帮帮/今日热议/聊天室)、f16(旅途云听/云上书城/达人精选)、f17(未点评横幅)
    else if (rpid === "1430124") {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        const sqFields = decodeFields(f7_1.data);
        if (sqFields) {
          const DROP_SQ = new Set([13, 14, 15, 16, 17]);
          const kept = sqFields.filter((sf) => !DROP_SQ.has(sf.f));
          if (kept.length !== sqFields.length) {
            f7_1.data = encodeFields(kept);
            f7_1.dirty = true;
            f7Field.data = encodeFields(f7Fields);
            f7Field.dirty = true;
            modified = true;
          }
        }
      }
    }

    // 2. 「我的」页航旅会特权卡片 (1370286)：清空 f7.f1 并将业务码 f7.f2 置为 1
    else if (rpid === "1370286") {
      const filtered = f7Fields.filter((x) => x.f !== 1);
      const codeField = filtered.find((x) => x.f === 2 && x.w === 0);
      if (codeField) {
        codeField.val = 1;
        codeField.dirty = true;
      } else {
        filtered.push({ f: 2, w: 0, val: 1, dirty: true });
      }
      f7Field.data = encodeFields(filtered);
      f7Field.dirty = true;
      modified = true;
    }

    // 3. 全局启动配置 (1000028)：禁用 UmeDNS 防止绕过 MitM，压缩广告超时与弹窗上限
    else if (rpid === "1000028") {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        const cfgFields = decodeFields(f7_1.data);
        if (cfgFields) {
          let cfgChanged = false;
          for (let i = 0; i < cfgFields.length; i++) {
            const cf = cfgFields[i];
            if (cf.f === 1 && cf.w === 2) {
              try {
                const jsonStr = utf8Decode(cf.data);
                const obj = JSON.parse(jsonStr);
                if (obj && typeof obj === "object") {
                  if ("UmeDNS" in obj) obj.UmeDNS = false;
                  if ("DNSBackupIP" in obj) obj.DNSBackupIP = "";
                  if ("advertTimeout" in obj) obj.advertTimeout = "1";
                  if ("advertTotalTimeout" in obj) obj.advertTotalTimeout = "1";
                  if ("advertImageTimeout" in obj) obj.advertImageTimeout = "1";
                  if ("messagePopupCount" in obj) obj.messagePopupCount = "0";
                  cf.data = utf8Encode(JSON.stringify(obj));
                  cf.dirty = true;
                  cfgChanged = true;
                }
              } catch (e) {}
            } else if (cf.f === 2 && cf.w === 2) {
              const kvFields = decodeFields(cf.data);
              if (kvFields && getStrField(kvFields, 2) === "ai") {
                const valField = kvFields.find((x) => x.f === 3 && x.w === 2);
                if (valField) {
                  valField.data = utf8Encode("[]");
                  valField.dirty = true;
                  cf.data = encodeFields(kvFields);
                  cf.dirty = true;
                  cfgChanged = true;
                }
              }
            }
          }
          if (cfgChanged) {
            f7_1.data = encodeFields(cfgFields);
            f7_1.dirty = true;
            f7Field.data = encodeFields(f7Fields);
            f7Field.dirty = true;
            modified = true;
          }
        }
      }
    }

    // 4. 首页探索页 (1000002)：移除右上角积分广告入口、机上商城、周年庆与航司推广卡片，保留搜索/消息/金刚位
    else if (rpid === "1000002") {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        const homeFields = decodeFields(f7_1.data);
        if (homeFields) {
          const pageField = homeFields.find((x) => x.f === 2 && x.w === 2);
          if (pageField) {
            const pageFields = decodeFields(pageField.data);
            if (pageFields) {
              const DROP_HOME_SLOTS = new Set([
                10146,  // 里程积分兑换_首页右上角入口 (ADVERT)
                111365, // 机上闭门购虚拟卡片
                111448, // 机上内购-weex包更新虚拟卡片
                111450, // 周年庆活动-探索页卡片
                111434, // 多彩贵州-探索页航司政策推广
                111435, // 发现目的地推广
                111357, // 本地服务标题 / 资质与规则入口
                111442  // 资质与规则入口（客户端版）
              ]);
              const kept = pageFields.filter((pf) => {
                if (pf.f !== 5 || pf.w !== 2) return true;
                const slotFields = decodeFields(pf.data);
                if (!slotFields) return true;
                const slotId = getVarintField(slotFields, 2);
                const slotTag = getStrField(slotFields, 37);
                if (/^advert$/i.test(slotTag) || DROP_HOME_SLOTS.has(slotId)) {
                  return false;
                }
                const items = slotFields.filter((x) => x.f === 8 && x.w === 2);
                if (items.length === 1) {
                  const itFields = decodeFields(items[0].data);
                  if (itFields) {
                    const title = getStrField(itFields, 3);
                    if (/(闭门购|机上内购|周年庆|里程积分兑换|广告|推广|运营)/.test(title)) {
                      return false;
                    }
                  }
                }
                return true;
              });
              if (kept.length !== pageFields.length) {
                pageField.data = encodeFields(kept);
                pageField.dirty = true;
                f7_1.data = encodeFields(homeFields);
                f7_1.dirty = true;
                f7Field.data = encodeFields(f7Fields);
                f7Field.dirty = true;
                modified = true;
              }
            }
          }
        }
      }
    }

    // 5. 无行程首页瀑布流 (1000029)：仅保留「瀑布流_机场概览卡片」，移除酒店/租车/今日热议/附近跳转推广
    else if (rpid === "1000029") {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        const wrapFields = decodeFields(f7_1.data);
        if (wrapFields) {
          let changed = false;
          for (let i = 0; i < wrapFields.length; i++) {
            const pageField = wrapFields[i];
            if (pageField.f !== 1 || pageField.w !== 2) continue;
            const pageFields = decodeFields(pageField.data);
            if (!pageFields) continue;
            let pageChanged = false;
            for (let j = 0; j < pageFields.length; j++) {
              const slotField = pageFields[j];
              if (slotField.f !== 5 || slotField.w !== 2) continue;
              const slotFields = decodeFields(slotField.data);
              if (!slotFields) continue;
              const keptSlotFields = slotFields.filter((sf) => {
                if (sf.f !== 8 || sf.w !== 2) return true;
                const itFields = decodeFields(sf.data);
                if (!itFields) return true;
                const title = getStrField(itFields, 3);
                if (title && title.includes("机场概览")) return true;
                return false;
              });
              if (keptSlotFields.length !== slotFields.length) {
                slotField.data = encodeFields(keptSlotFields);
                slotField.dirty = true;
                pageChanged = true;
              }
            }
            if (pageChanged) {
              pageField.data = encodeFields(pageFields);
              pageField.dirty = true;
              changed = true;
            }
          }
          if (changed) {
            f7_1.data = encodeFields(wrapFields);
            f7_1.dirty = true;
            f7Field.data = encodeFields(f7Fields);
            f7Field.dirty = true;
            modified = true;
          }
        }
      }
    }

    // 6. 「我的」页面 26.7 新版 (1100001)：保留个人信息/余额/订单栏/客服/发票，
    //    遍历全部 f11 页面分区，修复 advert 大小写与多 item 漏网，整槽移除腰部 Banner、会员卡、礼金待领取横条、礼金中心、票券权益与底部运营位
    else if (rpid === "1100001") {
      const f7_1 = f7Fields.find((x) => x.f === 1 && x.w === 2);
      if (f7_1) {
        const myFields = decodeFields(f7_1.data);
        if (myFields) {
          const DROP_MY_SLOTS = new Set([
            2043,   // 我的页-腰部banner第三帧 (advert)
            10664,  // 我的页面-会员卡片V3 (equity)
            111402, // 礼金中心（优酷/芒果月卡推广）
            111403, // 票券权益（满减券/礼金推广）
            111404  // 个人中心_含一元惊喜底部运营位
          ]);
          const MY_AD_TAG_RE = /^(?:advert|ad|banner|promo)$/i;
          const MY_AD_HEADER_RE = /(腰部banner|会员卡片|礼金中心|礼金待领取|票券权益|一元惊喜|运营位)/i;
          const MY_AD_TEXT_RE = /(banner|会员卡片|会员中心|开通会员|航旅会|礼金中心|礼金待领取|领礼金|待领取.{0,6}礼金|礼金.{0,8}待领取|票券权益|满减券|一元惊喜|优酷|芒果TV|月卡推广|免费试用|运营位|广告)/i;
          const MY_KEEP_TEXT_RE = /(我的订单|机票订单|酒店订单|火车票订单|全部订单|电子发票|报销凭证|发票报销|在线客服|联系客服|客服中心|常用乘机人|乘机人|账户余额|钱包余额|可用余额|实名认证|退改|值机|系统设置|隐私设置)/;

          let myChanged = false;
          for (let p = 0; p < myFields.length; p++) {
            const pageField = myFields[p];
            if (pageField.f !== 11 || pageField.w !== 2) continue;
            const pageFields = decodeFields(pageField.data);
            if (!pageFields) continue;

            let pageChanged = false;
            const kept = [];
            for (let i = 0; i < pageFields.length; i++) {
              const pf = pageFields[i];
              if (pf.f !== 5 || pf.w !== 2) {
                kept.push(pf);
                continue;
              }
              const slotFields = decodeFields(pf.data);
              if (!slotFields) {
                kept.push(pf);
                continue;
              }
              const slotId = getVarintField(slotFields, 2);
              const slotTag = getStrField(slotFields, 37);
              if (MY_AD_TAG_RE.test(slotTag) || DROP_MY_SLOTS.has(slotId)) {
                pageChanged = true;
                continue;
              }

              const nonItemFields = slotFields.filter((x) => !(x.f === 8 && x.w === 2));
              const items = slotFields.filter((x) => x.f === 8 && x.w === 2);
              const headerText = collectStrings(nonItemFields, 0, []).join(" ");
              const allSlotText = headerText + " " + collectStrings(items, 0, []).join(" ");

              if (MY_AD_HEADER_RE.test(headerText) && !MY_KEEP_TEXT_RE.test(allSlotText)) {
                pageChanged = true;
                continue;
              }

              if (items.length > 0) {
                let itemDropped = false;
                const keptSlotFields = [];
                let remainingItems = 0;
                for (let j = 0; j < slotFields.length; j++) {
                  const sf = slotFields[j];
                  if (sf.f !== 8 || sf.w !== 2) {
                    keptSlotFields.push(sf);
                    continue;
                  }
                  const itFields = decodeFields(sf.data);
                  const itText = itFields ? collectStrings(itFields, 0, []).join(" ") : "";
                  if (itText && MY_AD_TEXT_RE.test(itText) && !MY_KEEP_TEXT_RE.test(itText)) {
                    itemDropped = true;
                    continue;
                  }
                  remainingItems++;
                  keptSlotFields.push(sf);
                }

                if (itemDropped) {
                  pageChanged = true;
                  // 全部子卡片均被清除时，连同外层 f5 槽位容器整块移除，避免留下空白占位框
                  if (remainingItems === 0) {
                    continue;
                  }
                  pf.data = encodeFields(keptSlotFields);
                  pf.dirty = true;
                }
              }

              kept.push(pf);
            }

            if (pageChanged) {
              pageField.data = encodeFields(kept);
              pageField.dirty = true;
              myChanged = true;
            }
          }

          if (myChanged) {
            f7_1.data = encodeFields(myFields);
            f7_1.dirty = true;
            f7Field.data = encodeFields(f7Fields);
            f7Field.dirty = true;
            modified = true;
            if ($response.headers) {
              customHeaders = Object.assign({}, $response.headers, { "Cache-Control": "no-store" });
            }
          }
        }
      }
    }
  } catch (err) {
    return $done({});
  }

  if (!modified) {
    return $done({});
  }

  const outBytes = encodeFields(rootFields);
  const result = { body: outBytes };
  if (customHeaders) {
    result.headers = customHeaders;
  }
  return $done(result);
})();
