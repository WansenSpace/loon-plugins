/**
 * 小红书去广告与无水印保存脚本 (V1.1 零拷贝高性能版)
 * - IIFE 隔离作用域，严格空体与异常保护
 * - 全接口严格布尔 changed 脏检查：未修改任何字段时直接 $done({}) 零拷贝跳过
 * - writeStoreJson 写入前比对现有持久化内容，无变化直接跳过写盘
 * - 所有 JSON.parse 与 $persistentStore.read 均通过 try/catch 安全兜底
 */
(() => {
  if (
    typeof $request === "undefined" ||
    !$request ||
    typeof $request.url !== "string" ||
    typeof $response === "undefined" ||
    !$response ||
    !$response.body
  ) {
    return $done({});
  }

  const url = $request.url;
  const obj = parseJson($response.body);
  if (!obj || typeof obj !== "object") {
    return $done({});
  }

  let changed = false;
  if (url.includes("/v1/interaction/comment/video/download")) {
    changed = handleCommentVideoDownload(obj);
  } else if (url.includes("/v1/note/imagefeed") || url.includes("/v2/note/feed")) {
    changed = handleImageFeed(obj);
  } else if (url.includes("/v1/note/live_photo/save")) {
    changed = handleLivePhotoSave(obj);
  } else if (url.includes("/v1/system/service/ui/config")) {
    changed = handleUiConfig(obj);
  } else if (url.includes("/v1/system_service/config")) {
    changed = handleSystemConfig(obj);
  } else if (url.includes("/v2/note/widgets")) {
    changed = handleNoteWidgets(obj);
  } else if (url.includes("/v2/system_service/splash_config")) {
    changed = handleSplashConfig(obj);
  } else if (url.includes("/v2/user/followings/followfeed")) {
    changed = handleFollowingsFeed(obj);
  } else if (url.includes("/v3/note/videofeed")) {
    changed = handleVideoFeedV3(obj);
  } else if (url.includes("/v4/followfeed")) {
    changed = handleFollowFeedV4(obj);
  } else if (url.includes("/v4/note/videofeed")) {
    changed = handleVideoFeedV4(obj);
  } else if (url.includes("/v5/note/comment/list")) {
    changed = handleCommentList(obj);
  } else if (url.includes("/v5/recommend/user/follow_recommend")) {
    changed = handleFollowRecommend(obj);
  } else if (url.includes("/v6/homefeed")) {
    changed = handleHomeFeed(obj);
  } else if (url.includes("/v10/note/video/save")) {
    changed = handleVideoSave(obj);
  } else if (url.includes("/v10/search/notes")) {
    changed = handleSearchNotes(obj);
  } else {
    return $done({});
  }

  if (!changed) {
    return $done({});
  }

  try {
    return $done({ body: JSON.stringify(obj) });
  } catch {
    return $done({});
  }

  function parseJson(raw) {
    if (raw && typeof raw === "object") {
      return raw;
    }
    if (typeof raw !== "string" || !raw.trim()) {
      return null;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function readStoreJson(key) {
    try {
      if (typeof $persistentStore === "undefined" || !$persistentStore?.read) {
        return null;
      }
      return parseJson($persistentStore.read(key));
    } catch {
      return null;
    }
  }

  function writeStoreJson(key, value) {
    try {
      if (typeof $persistentStore === "undefined" || !$persistentStore?.write) {
        return false;
      }
      const nextRaw = JSON.stringify(value);
      const prevRaw = $persistentStore.read ? $persistentStore.read(key) : undefined;
      if (prevRaw === nextRaw) {
        return false;
      }
      $persistentStore.write(nextRaw, key);
      return true;
    } catch {
      return false;
    }
  }

  function hasOwn(target, prop) {
    return Boolean(target && typeof target === "object" && Object.prototype.hasOwnProperty.call(target, prop));
  }

  function unlockFunctionSwitch(item) {
    if (!Array.isArray(item?.function_switch)) {
      return false;
    }
    let dirty = false;
    for (const sw of item.function_switch) {
      if (sw && sw.enable === false) {
        sw.enable = true;
        sw.reason = "";
        dirty = true;
      }
    }
    return dirty;
  }

  function unlockSaveAndWatermark(item) {
    if (!item || typeof item !== "object") {
      return false;
    }
    let dirty = unlockFunctionSwitch(item);
    const cfg = item.media_save_config;
    if (cfg && typeof cfg === "object") {
      if (cfg.disable_save !== false || cfg.disable_watermark !== true || cfg.disable_weibo_cover !== true) {
        cfg.disable_save = false;
        cfg.disable_watermark = true;
        cfg.disable_weibo_cover = true;
        dirty = true;
      }
    }
    if (enableVideoDownload(item)) {
      dirty = true;
    }
    return dirty;
  }

  function enableVideoDownload(item) {
    const entries = item?.share_info?.function_entries;
    if (!Array.isArray(entries) || entries.length === 0) {
      return false;
    }
    const idx = entries.findIndex((entry) => entry?.type === "video_download");
    if (idx === 0) {
      return false;
    }
    if (idx > 0) {
      const [entry] = entries.splice(idx, 1);
      entries.unshift(entry);
      return true;
    }
    entries.unshift({ type: "video_download" });
    return true;
  }

  function handleCommentVideoDownload(dataObj) {
    const cache = readStoreJson("redBookCommentLivePhoto");
    const livePhotos = cache?.livePhotos;
    const video = dataObj?.data?.video;
    const targetVideoId = video?.video_id;
    if (!Array.isArray(livePhotos) || livePhotos.length === 0 || !targetVideoId) {
      return false;
    }
    for (const item of livePhotos) {
      const cachedId = item?.videId ?? item?.videoId;
      if (cachedId === targetVideoId && item?.videoUrl && video.video_url !== item.videoUrl) {
        video.video_url = item.videoUrl;
        return true;
      }
    }
    return false;
  }

  function handleImageFeed(dataObj) {
    const noteList = dataObj?.data?.[0]?.note_list;
    if (!Array.isArray(noteList) || noteList.length === 0) {
      return false;
    }
    let dirty = false;
    const livePhotoItems = [];
    for (const item of noteList) {
      if (unlockSaveAndWatermark(item)) {
        dirty = true;
      }
      if (Array.isArray(item?.images_list)) {
        for (const img of item.images_list) {
          if (hasOwn(img, "live_photo_file_id") && hasOwn(img, "live_photo")) {
            const masterUrl = img?.live_photo?.media?.stream?.h265?.[0]?.master_url;
            const videoId = img?.live_photo?.media?.video_id;
            if (img.live_photo_file_id && videoId && masterUrl) {
              livePhotoItems.push({
                file_id: img.live_photo_file_id,
                video_id: videoId,
                url: masterUrl
              });
            }
          }
        }
      }
    }
    if (livePhotoItems.length > 0) {
      writeStoreJson("redBookLivePhoto", livePhotoItems);
    }
    return dirty;
  }

  function handleLivePhotoSave(dataObj) {
    const cached = readStoreJson("redBookLivePhoto");
    const livePhotos = Array.isArray(cached) ? cached : [];
    const datas = dataObj?.data?.datas;

    if (Array.isArray(datas) && datas.length > 0) {
      if (livePhotos.length === 0) {
        return false;
      }
      let dirty = false;
      for (const itemA of datas) {
        if (!itemA || typeof itemA.url !== "string") {
          continue;
        }
        for (const itemB of livePhotos) {
          if (itemB?.file_id === itemA.file_id && itemB?.url) {
            const nextUrl = itemA.url.replace(/^https?:\/\/.*\.mp4/g, itemB.url);
            if (nextUrl !== itemA.url) {
              itemA.url = nextUrl;
              dirty = true;
            }
            break;
          }
        }
      }
      return dirty;
    }

    if (livePhotos.length > 0) {
      dataObj.code = 0;
      dataObj.success = true;
      dataObj.msg = "成功";
      dataObj.data = { datas: livePhotos };
      return true;
    }
    return false;
  }

  function clearNonEmptyObject(container, prop) {
    if (!container || typeof container !== "object" || !hasOwn(container, prop)) {
      return false;
    }
    const val = container[prop];
    if (!val || (typeof val === "object" && !Array.isArray(val) && Object.keys(val).length === 0)) {
      return false;
    }
    container[prop] = {};
    return true;
  }

  function handleUiConfig(dataObj) {
    let dirty = false;
    if (clearNonEmptyObject(dataObj?.data?.sideConfigHomepage?.componentConfig, "sidebar_config_cny_2025")) {
      dirty = true;
    }
    if (clearNonEmptyObject(dataObj?.data?.sideConfigPersonalPage?.componentConfig, "sidebar_config_cny_2025")) {
      dirty = true;
    }
    return dirty;
  }

  function handleSystemConfig(dataObj) {
    if (!dataObj?.data || typeof dataObj.data !== "object") {
      return false;
    }
    let dirty = false;
    for (const key of ["app_theme", "loading_img", "splash", "store"]) {
      if (hasOwn(dataObj.data, key)) {
        delete dataObj.data[key];
        dirty = true;
      }
    }
    return dirty;
  }

  function handleNoteWidgets(dataObj) {
    if (!dataObj?.data || typeof dataObj.data !== "object") {
      return false;
    }
    const keys = [
      "cooperate_binds",
      "generic",
      "note_next_step",
      "widget_list",
      "widgets_nbb",
      "widgets_ncb",
      "widgets_ndb"
    ];
    let dirty = false;
    for (const key of keys) {
      if (hasOwn(dataObj.data, key)) {
        delete dataObj.data[key];
        dirty = true;
      }
    }
    return dirty;
  }

  function handleSplashConfig(dataObj) {
    const groups = dataObj?.data?.ads_groups;
    if (!Array.isArray(groups) || groups.length === 0) {
      return false;
    }
    const START = 3818332800; // 2090-12-31 00:00:00
    const END = 3818419199; // 2090-12-31 23:59:59
    let dirty = false;
    for (const group of groups) {
      if (!group || typeof group !== "object") {
        continue;
      }
      if (group.start_time !== START || group.end_time !== END) {
        group.start_time = START;
        group.end_time = END;
        dirty = true;
      }
      if (Array.isArray(group.ads)) {
        for (const ad of group.ads) {
          if (ad && typeof ad === "object" && (ad.start_time !== START || ad.end_time !== END)) {
            ad.start_time = START;
            ad.end_time = END;
            dirty = true;
          }
        }
      }
    }
    return dirty;
  }

  function handleFollowingsFeed(dataObj) {
    const items = dataObj?.data?.items;
    if (!Array.isArray(items) || items.length === 0) {
      return false;
    }
    const filtered = items.filter((i) => i?.recommend_reason === "friend_post");
    if (filtered.length === items.length) {
      return false;
    }
    dataObj.data.items = filtered;
    return true;
  }

  function handleVideoFeedV3(dataObj) {
    if (!Array.isArray(dataObj?.data) || dataObj.data.length === 0) {
      return false;
    }
    let dirty = false;
    for (const item of dataObj.data) {
      if (unlockSaveAndWatermark(item)) {
        dirty = true;
      }
    }
    return dirty;
  }

  function handleFollowFeedV4(dataObj) {
    const items = dataObj?.data?.items;
    if (!Array.isArray(items) || items.length === 0) {
      return false;
    }
    const filtered = items.filter((i) => i?.recommend_reason !== "recommend_user");
    if (filtered.length === items.length) {
      return false;
    }
    dataObj.data.items = filtered;
    return true;
  }

  function handleVideoFeedV4(dataObj) {
    let dirty = false;
    if (Array.isArray(dataObj?.data) && dataObj.data.length > 0) {
      const modDatas = [];
      const cachedVideos = [];
      for (const item of dataObj.data) {
        if (!item || typeof item !== "object") {
          dirty = true;
          continue;
        }
        if (unlockFunctionSwitch(item)) {
          dirty = true;
        }
        if (item.model_type !== "note") {
          dirty = true;
          continue;
        }
        const masterUrl = item?.video_info_v2?.media?.stream?.h265?.[0]?.master_url;
        if (item.id && masterUrl) {
          cachedVideos.push({ id: item.id, url: masterUrl });
        }
        if (enableVideoDownload(item)) {
          dirty = true;
        }
        if (hasOwn(item, "ad")) {
          dirty = true;
          continue;
        }
        modDatas.push(item);
      }
      if (modDatas.length !== dataObj.data.length) {
        dataObj.data = modDatas;
        dirty = true;
      }
      if (cachedVideos.length > 0) {
        writeStoreJson("redBookVideoFeed", cachedVideos);
      }
    }

    const unlockState = readStoreJson("redBookVideoFeedUnlock");
    if (unlockState?.unlock === true || unlockState?.gayhub === "rucu6") {
      const unlockDatas = [];
      if (Array.isArray(dataObj?.data)) {
        for (const item of dataObj.data) {
          const masterUrl = item?.video_info_v2?.media?.stream?.h265?.[0]?.master_url;
          if (item?.id && masterUrl) {
            unlockDatas.push({ id: item.id, url: masterUrl });
          }
        }
      }
      if (unlockDatas.length > 0) {
        writeStoreJson("redBookVideoFeedUnlock", unlockDatas);
      }
    }
    return dirty;
  }

  function extractCommentPictures(pictures, livePhotos) {
    if (!Array.isArray(pictures)) {
      return;
    }
    for (const picture of pictures) {
      if (!picture?.video_id) {
        continue;
      }
      const picObj = parseJson(picture.video_info);
      const masterUrl = picObj?.stream?.h265?.[0]?.master_url;
      if (masterUrl) {
        livePhotos.push({
          videId: picture.video_id,
          videoUrl: masterUrl
        });
      }
    }
  }

  function handleCommentList(dataObj) {
    let dirty = stripRedId(dataObj?.data);
    const comments = dataObj?.data?.comments;
    if (!Array.isArray(comments) || comments.length === 0) {
      return dirty;
    }
    const livePhotos = [];
    const noteId = comments[0]?.note_id || "";
    for (const comment of comments) {
      if (!comment || typeof comment !== "object") {
        continue;
      }
      if (comment.comment_type === 3) {
        comment.comment_type = 2;
        dirty = true;
      }
      if (comment.media_source_type === 1) {
        comment.media_source_type = 0;
        dirty = true;
      }
      extractCommentPictures(comment.pictures, livePhotos);
      if (Array.isArray(comment.sub_comments)) {
        for (const sub of comment.sub_comments) {
          if (!sub || typeof sub !== "object") {
            continue;
          }
          if (sub.comment_type === 3) {
            sub.comment_type = 2;
            dirty = true;
          }
          if (sub.media_source_type === 1) {
            sub.media_source_type = 0;
            dirty = true;
          }
          extractCommentPictures(sub.pictures, livePhotos);
        }
      }
    }

    if (livePhotos.length > 0) {
      const cache = readStoreJson("redBookCommentLivePhoto");
      let nextCache;
      if (cache && cache.noteId === noteId && Array.isArray(cache.livePhotos)) {
        nextCache = {
          noteId,
          livePhotos: deduplicateLivePhotos(cache.livePhotos.concat(livePhotos))
        };
      } else {
        nextCache = { noteId, livePhotos: deduplicateLivePhotos(livePhotos) };
      }
      writeStoreJson("redBookCommentLivePhoto", nextCache);
    }
    return dirty;
  }

  function handleFollowRecommend(dataObj) {
    if (
      dataObj?.data?.title === "你可能感兴趣的人" &&
      Array.isArray(dataObj?.data?.rec_users) &&
      dataObj.data.rec_users.length > 0
    ) {
      dataObj.data = {};
      return true;
    }
    return false;
  }

  function handleHomeFeed(dataObj) {
    if (!Array.isArray(dataObj?.data) || dataObj.data.length === 0) {
      return false;
    }
    let dirty = false;
    const newItems = [];
    for (const item of dataObj.data) {
      if (!item || typeof item !== "object") {
        dirty = true;
        continue;
      }
      if (
        item.model_type === "live_v2" ||
        hasOwn(item, "ads_info") ||
        hasOwn(item, "card_icon") ||
        hasOwn(item, "note_attributes") ||
        item.has_related_goods === true
      ) {
        dirty = true;
        continue;
      }
      if (hasOwn(item, "related_ques")) {
        delete item.related_ques;
        dirty = true;
      }
      newItems.push(item);
    }
    if (newItems.length !== dataObj.data.length) {
      dataObj.data = newItems;
      dirty = true;
    }
    return dirty;
  }

  function handleVideoSave(dataObj) {
    const data = dataObj?.data;
    const noteId = data?.note_id;
    const videoFeed = readStoreJson("redBookVideoFeed");
    const videoFeedUnlock = readStoreJson("redBookVideoFeedUnlock");
    let dirty = false;

    if (noteId && Array.isArray(videoFeed) && videoFeed.length > 0) {
      for (const item of videoFeed) {
        if (item?.id === noteId && item?.url && data.download_url !== item.url) {
          data.download_url = item.url;
          dirty = true;
          break;
        }
      }
    }

    if (noteId && Array.isArray(videoFeedUnlock) && videoFeedUnlock.length > 0) {
      if (data?.disable === true && data?.msg) {
        delete data.disable;
        delete data.msg;
        data.download_url = "";
        data.status = 2;
        dirty = true;
        for (const item of videoFeedUnlock) {
          if (item?.id === noteId && item?.url) {
            data.download_url = item.url;
            break;
          }
        }
      }
    }

    writeStoreJson("redBookVideoFeedUnlock", { unlock: true });
    return dirty;
  }

  function handleSearchNotes(dataObj) {
    const items = dataObj?.data?.items;
    if (!Array.isArray(items) || items.length === 0) {
      return false;
    }
    const filtered = items.filter((i) => i?.model_type === "note");
    if (filtered.length === items.length) {
      return false;
    }
    dataObj.data.items = filtered;
    return true;
  }

  function deduplicateLivePhotos(list) {
    const seen = new Set();
    return list.filter((item) => {
      const id = item?.videId ?? item?.videoId;
      if (!id || seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    });
  }

  function stripRedId(node) {
    let dirty = false;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (stripRedId(item)) {
          dirty = true;
        }
      }
    } else if (node && typeof node === "object") {
      if (hasOwn(node, "red_id")) {
        delete node.red_id;
        dirty = true;
      }
      for (const key of Object.keys(node)) {
        if (stripRedId(node[key])) {
          dirty = true;
        }
      }
    }
    return dirty;
  }
})();
