# 什么值得买首页 (/v3/home) 信息流与皮肤净化规则（自有化维护）
# 1. 过滤首页组件 zz_content 中的广告投放项（ad_campaign_id / tag / model_type == "ads"）与调查问卷（questionnaire）
# 2. 仅保留 circular_banner / filter / list 三类核心组件
# 3. 删除首页主题皮肤 data.theme 及 circular_banner_option 配置
(
  if (.data?.component | type) == "array" then
    .data.component |= (
      map(
        select((type == "object") and (.zz_type? == "circular_banner" or .zz_type? == "filter" or .zz_type? == "list"))
      )
      | map(
        if (.zz_content? | type) == "array" then
          .zz_content |= map(
            select(
              (
                ((.ad_campaign_id? | type == "string" and length > 0) // false) or
                ((.tag? | type == "string" and length > 0) // false) or
                ((.model_type? == "ads") // false) or
                ((.article_channel_type? == "questionnaire") // false)
              ) | not
            )
          )
        elif (.zz_content? | type) == "object" then
          .zz_content |= del(.circular_banner_option)
        else
          .
        end
      )
    )
  else
    .
  end
)
| if (.data | type) == "object" then del(.data.theme) else . end
