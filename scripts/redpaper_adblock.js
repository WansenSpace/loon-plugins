/**
 * 小红书去广告与无水印保存脚本 (V1 自研健壮版)
 * - IIFE 隔离作用域，严格空体与异常保护
 * - 所有 JSON.parse 与 $persistentStore.read 均通过 try/catch 安全兜底
 * - 覆盖开屏广告、信息流/搜索/关注推荐净化、图片/视频/实况照片/评论区实况去水印保存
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

  if (url.includes("/v1/interaction/comment/video/download")) {
    handleCommentVideoDownload(obj);
  } else if (url.includes("/v1/note/imagefeed") || url.includes("/v2/note/feed")) {
    handleImageFeed(obj);
  } else if (url.includes("/v1/note/live_photo/save")) {
    handleLivePhotoSave(obj);
  } else if (url.includes("/v1/system/service/ui/config")) {
    handleUiConfig(obj);
  } else if (url.includes("/v1/system_service/config")) {
    handleSystemConfig(obj);
  } else if (url.includes("/v2/note/widgets")) {
    handleNoteWidgets(obj);
  } else if (url.includes("/v2/system_service/splash_config")) {
    handleSplashConfig(obj);
  } else if (url.includes("/v2/user/followings/followfeed")) {
    handleFollowingsFeed(obj);
  } else if (url.includes("/v3/note/videofeed")) {
    handleVideoFeedV3(obj);
  } else if (url.includes("/v4/followfeed")) {
    handleFollowFeedV4(obj);
  } else if (url.includes("/v4/note/videofeed")) {
    handleVideoFeedV4(obj);
  } else if (url.includes("/v5/note/comment/list")) {
    handleCommentList(obj);
  } else if (url.includes("/v5/recommend/user/follow_recommend")) {
    handleFollowRecommend(obj);
  } else if (url.includes("/v6/homefeed")) {
    handleHomeFeed(obj);
  } else if (url.includes("/v10/note/video/save")) {
    handleVideoSave(obj);
  } else if (url.includes("/v10/search/notes")) {
    handleSearchNotes(obj);
  } else {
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
        return;
      }
      $persistentStore.write(JSON.stringify(value), key);
    } catch {
      // ignore storage write failures
    }
  }

  function hasOwn(target, prop) {
    return Boolean(target && typeof target === "object" && Object.prototype.hasOwnProperty.call(target, prop));
  }

  function unlockSaveAndWatermark(item) {
    if (!item || typeof item !== "object") {
      return;
    }
    if (Array.isArray(item.function_switch)) {
      for (const sw of item.function_switch) {
        if (sw && sw.enable === false) {
          sw.enable = true;
          sw.reason = "";
        }
      }
    }
    if (item.media_save_config && typeof item.media_save_config === "object") {
      item.media_save_config.disable_save = false;
      item.media_save_config.disable_watermark = true;
      item.media_save_config.disable_weibo_cover = true;
    }
    enableVideoDownload(item);
  }

  function enableVideoDownload(item) {
    const entries = item?.share_info?.function_entries;
    if (!Array.isArray(entries) || entries.length === 0) {
      return;
    }
    const idx = entries.findIndex((entry) => entry?.type === "video_download");
    if (idx !== -1) {
      const [entry] = entries.splice(idx, 1);
      entries.unshift(entry);
    } else {
      entries.unshift({ type: "video_download" });
    }
  }

  function handleCommentVideoDownload(dataObj) {
    const cache = readStoreJson("redBookCommentLivePhoto");
    const livePhotos = cache?.livePhotos;
    const targetVideoId = dataObj?.data?.video?.video_id;
    if (!Array.isArray(livePhotos) || livePhotos.length === 0 || !targetVideoId) {
      return;
    }
    for (const item of livePhotos) {
      const cachedId = item?.videId ?? item?.videoId;
      if (cachedId === targetVideoId && item?.videoUrl) {
        dataObj.data.video.video_url = item.videoUrl;
        break;
      }
    }
  }

  function handleImageFeed(dataObj) {
    const noteList = dataObj?.data?.[0]?.note_list;
    if (!Array.isArray(noteList) || noteList.length === 0) {
      return;
    }
    const livePhotoItems = [];
    for (const item of noteList) {
      unlockSaveAndWatermark(item);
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
  }

  function handleLivePhotoSave(dataObj) {
    const cached = readStoreJson("redBookLivePhoto");
    const livePhotos = Array.isArray(cached) ? cached : [];
    const datas = dataObj?.data?.datas;

    if (Array.isArray(datas) && datas.length > 0) {
      if (livePhotos.length === 0) {
        return;
      }
      for (const itemA of datas) {
        if (!itemA || typeof itemA.url !== "string") {
          continue;
        }
        for (const itemB of livePhotos) {
          if (itemB?.file_id === itemA.file_id && itemB?.url) {
            itemA.url = itemA.url.replace(/^https?:\/\/.*\.mp4/g, itemB.url);
            break;
          }
        }
      }
    } else if (livePhotos.length > 0) {
      dataObj.code = 0;
      dataObj.success = true;
      dataObj.msg = "成功";
      dataObj.data = { datas: livePhotos };
    }
  }

  function handleUiConfig(dataObj) {
    if (dataObj?.data?.sideConfigHomepage?.componentConfig?.sidebar_config_cny_2025) {
      dataObj.data.sideConfigHomepage.componentConfig.sidebar_config_cny_2025 = {};
    }
    if (dataObj?.data?.sideConfigPersonalPage?.componentConfig?.sidebar_config_cny_2025) {
      dataObj.data.sideConfigPersonalPage.componentConfig.sidebar_config_cny_2025 = {};
    }
  }

  function handleSystemConfig(dataObj) {
    if (!dataObj?.data || typeof dataObj.data !== "object") {
      return;
    }
    for (const key of ["app_theme", "loading_img", "splash", "store"]) {
      delete dataObj.data[key];
    }
  }

  function handleNoteWidgets(dataObj) {
    if (!dataObj?.data || typeof dataObj.data !== "object") {
      return;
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
    for (const key of keys) {
      delete dataObj.data[key];
    }
  }

  function handleSplashConfig(dataObj) {
    const groups = dataObj?.data?.ads_groups;
    if (!Array.isArray(groups) || groups.length === 0) {
      return;
    }
    for (const group of groups) {
      if (!group || typeof group !== "object") {
        continue;
      }
      group.start_time = 3818332800; // 2090-12-31 00:00:00
      group.end_time = 3818419199; // 2090-12-31 23:59:59
      if (Array.isArray(group.ads)) {
        for (const ad of group.ads) {
          if (ad && typeof ad === "object") {
            ad.start_time = 3818332800;
            ad.end_time = 3818419199;
          }
        }
      }
    }
  }

  function handleFollowingsFeed(dataObj) {
    if (Array.isArray(dataObj?.data?.items)) {
      dataObj.data.items = dataObj.data.items.filter((i) => i?.recommend_reason === "friend_post");
    }
  }

  function handleVideoFeedV3(dataObj) {
    if (!Array.isArray(dataObj?.data) || dataObj.data.length === 0) {
      return;
    }
    for (const item of dataObj.data) {
      unlockSaveAndWatermark(item);
    }
  }

  function handleFollowFeedV4(dataObj) {
    if (Array.isArray(dataObj?.data?.items)) {
      dataObj.data.items = dataObj.data.items.filter((i) => i?.recommend_reason !== "recommend_user");
    }
  }

  function handleVideoFeedV4(dataObj) {
    if (Array.isArray(dataObj?.data) && dataObj.data.length > 0) {
      const modDatas = [];
      const cachedVideos = [];
      for (const item of dataObj.data) {
        if (!item || typeof item !== "object") {
          continue;
        }
        if (Array.isArray(item.function_switch)) {
          for (const sw of item.function_switch) {
            if (sw && sw.enable === false) {
              sw.enable = true;
              sw.reason = "";
            }
          }
        }
        if (item.model_type !== "note") {
          continue;
        }
        const masterUrl = item?.video_info_v2?.media?.stream?.h265?.[0]?.master_url;
        if (item.id && masterUrl) {
          cachedVideos.push({ id: item.id, url: masterUrl });
        }
        enableVideoDownload(item);
        if (!hasOwn(item, "ad")) {
          modDatas.push(item);
        }
      }
      dataObj.data = modDatas;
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
    stripRedId(dataObj?.data);
    const comments = dataObj?.data?.comments;
    if (!Array.isArray(comments) || comments.length === 0) {
      return;
    }
    const livePhotos = [];
    const noteId = comments[0]?.note_id || "";
    for (const comment of comments) {
      if (!comment || typeof comment !== "object") {
        continue;
      }
      if (comment.comment_type === 3) {
        comment.comment_type = 2;
      }
      if (comment.media_source_type === 1) {
        comment.media_source_type = 0;
      }
      extractCommentPictures(comment.pictures, livePhotos);
      if (Array.isArray(comment.sub_comments)) {
        for (const sub of comment.sub_comments) {
          if (!sub || typeof sub !== "object") {
            continue;
          }
          if (sub.comment_type === 3) {
            sub.comment_type = 2;
          }
          if (sub.media_source_type === 1) {
            sub.media_source_type = 0;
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
  }

  function handleFollowRecommend(dataObj) {
    if (
      dataObj?.data?.title === "你可能感兴趣的人" &&
      Array.isArray(dataObj?.data?.rec_users) &&
      dataObj.data.rec_users.length > 0
    ) {
      dataObj.data = {};
    }
  }

  function handleHomeFeed(dataObj) {
    if (!Array.isArray(dataObj?.data) || dataObj.data.length === 0) {
      return;
    }
    const newItems = [];
    for (const item of dataObj.data) {
      if (!item || typeof item !== "object") {
        continue;
      }
      if (
        item.model_type === "live_v2" ||
        hasOwn(item, "ads_info") ||
        hasOwn(item, "card_icon") ||
        hasOwn(item, "note_attributes") ||
        item.has_related_goods === true
      ) {
        continue;
      }
      if (hasOwn(item, "related_ques")) {
        delete item.related_ques;
      }
      newItems.push(item);
    }
    dataObj.data = newItems;
  }

  function handleVideoSave(dataObj) {
    const noteId = dataObj?.data?.note_id;
    const videoFeed = readStoreJson("redBookVideoFeed");
    const videoFeedUnlock = readStoreJson("redBookVideoFeedUnlock");

    if (noteId && Array.isArray(videoFeed) && videoFeed.length > 0) {
      for (const item of videoFeed) {
        if (item?.id === noteId && item?.url) {
          dataObj.data.download_url = item.url;
          break;
        }
      }
    }

    if (noteId && Array.isArray(videoFeedUnlock) && videoFeedUnlock.length > 0) {
      if (dataObj?.data?.disable === true && dataObj?.data?.msg) {
        delete dataObj.data.disable;
        delete dataObj.data.msg;
        dataObj.data.download_url = "";
        dataObj.data.status = 2;
        for (const item of videoFeedUnlock) {
          if (item?.id === noteId && item?.url) {
            dataObj.data.download_url = item.url;
            break;
          }
        }
      }
    }

    writeStoreJson("redBookVideoFeedUnlock", { unlock: true });
  }

  function handleSearchNotes(dataObj) {
    if (Array.isArray(dataObj?.data?.items)) {
      dataObj.data.items = dataObj.data.items.filter((i) => i?.model_type === "note");
    }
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
    if (Array.isArray(node)) {
      for (const item of node) {
        stripRedId(item);
      }
    } else if (node && typeof node === "object") {
      if (hasOwn(node, "red_id")) {
        delete node.red_id;
      }
      for (const key of Object.keys(node)) {
        stripRedId(node[key]);
      }
    }
  }
})();
