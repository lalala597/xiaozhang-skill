---
name: xiaozhang-douyin
description: "小张抖音解剖台：基于抖音开放 CLI（douyin-open-cli 1.0.10+）。不止拉数据数赞，专门用来做爆款三刀解剖、对标五重筛查、单变量双证据复盘与算法体检出卡。用户说拆解抖音视频、找抖音对标账号、复盘我的抖音、测一下抖音算法眼里的我或配置 AI 分身时使用。"
metadata:
  author: "小张"
  homepage: "https://github.com/lalala597/xiaozhang-skill"
  repository: "https://github.com/lalala597/xiaozhang-skill"
  version: "1.0.0"
---

# 小张抖音解剖台（xiaozhang-douyin）

绝大多数人拿抖音数据，只做三件没用的事：拆爆款只总结“开头好+有干货”、找对标只看谁粉丝多、复盘时一次性改五六个地方。

这个 Skill 全面适配新版 `douyin-open-cli 1.0.10`，专拿网页端抓不到的一手数据（任意公开作品的完整文稿与高赞评论、本人全部作品四项互动结构、近 30 天观看与点赞收藏记录），强制过小张的三套实战筛子，并渲染成 `1080×1440` 高清档案卡：

1. **爆款解剖单**：不夸大纲，先用「开头隔离闸」判前 3 秒能不能留住陌生人，再锁单一主传播机制，最后把评论区拆成“嘴炮流量 vs 真需求信号”。
2. **对标五重筛查卡**：传入几条对标链接，或直接从你的收藏/点赞记录聚合对标样本，依次过“赚不赚钱、链条看不看得懂、起点仿不仿得了、过程能不能持续看、有没有认知冲突”，清理借口后落在第一步对齐动作。
3. **单变量复盘单**：必须「文案原文 + 互动数据」双侧齐备才归因；专门锁死“做对了别改”的元素，每轮只许动 1 个变量，并沉淀进本地实验账本 `review_ledger.jsonl`。
4. **刷屏体检卡**：读你近 30 天观看与点赞收藏关注，出一张一眼看懂的「抖音算法体检报告 · 小张版」。

`$SKILL_DIR` 指本文件所在目录；除 `render_cards.py` 需要 Playwright 外，其余采集脚本仅用 Python 标准库。

## 开工前

1. 读 `$SKILL_DIR/experience/经验.md`，核对 `douyin-open-cli 1.0.10` 接口真实行为与已下线项。
2. 确认命令与登录态：
   - `douyin-open-cli --version`
   - `douyin-open-cli auth status`
   - 未安装或未登录时，按 `references/安装与登录.md` 执行（Agent 使用 `auth login --begin` 生成二维码并直接把图片发给用户，等扫码后再 `--complete`）。
3. 识别任务模式，**只读对应那 1 份 reference**，不要一口气全加载。

## 核心模式与辅助能力

| 模式 | 用户典型指令 | 先读哪份 | 执行脚本 |
|---|---|---|---|
| 爆款解剖单 | 「拆解这条抖音」+ 链接/口令/ID | `references/爆款解剖.md` | `breakdown.py` → `render_cards.py --type breakdown` |
| 对标五重筛查卡 | 「帮我筛这个对标」+ 多条链接或从收藏夹找 | `references/对标筛查.md` | `account.py` → `render_cards.py --type benchmark` |
| 单变量复盘单 | 「复盘我的抖音」「下条改什么」 | `references/单变量复盘.md` | `works.py`（+ `breakdown.py`）→ `render_cards.py --type review` |
| 刷屏体检卡 | 「抖音照妖镜」「算法眼里的我」 | `references/算法体检.md` | `collect.py` → `mirror_stats.py` → `render_cards.py --type checkup` |
| AI 分身 | 「配分身人设」「开通评论/私聊分身」 | `references/AI分身.md` | `douyin-open-cli avatar` / `high-code-avatar` |

一句话拿不准对方要跑哪个模式时，只问 1 个关键问题，不要猜着跑。用户问「CLI 能不能搜全网/发视频/拿播放量/发私信/自动评别人」时，直接按 `references/能做与不能做.md` 如实回答（特别说明 `1.0.10` 已下线全网搜索与 CLI 投稿命令）。

## 必须守住的底线

- **诚实标注数据边界**：CLI 没有播放量、完播率和涨粉数；`1.0.10` 已下线全网 `search` 与 `history search`、`video publish` 接口；`video text` 约八成公开视频才有文稿，遇到 `missing` 必须明说「这条没生成文稿」，只能按标题、简介和评论推测，绝不假装读过视频内容。
- **双侧证据才能下归因**：没有同时拿到「文案/前 3 秒原文」和「互动数据」时，明确标出缺失的一侧，不许凭空编造“因为文案怎样所以数据怎样”。
- **隐私数据不出本机**：`collect.py` 拉到的观看记录、个人账本 `review_ledger.jsonl` 等原始文件只留在用户自己的工作目录，严禁放进公开仓库；分享卡上只展示汇总统计和脱敏结论。
- **写操作必须二次确认**：创建或修改 AI 分身人设、发布自建分身代码、开关场景或以分身身份评论/发消息，一律先把最终文本、目标对象和参数亮给用户确认后再执行。`--yes` 只是 CLI 开关，不代表用户授权。
- **严禁违规自动化**：遵守《抖音CLI开放接口使用说明》，不做批量营销、不做自动刷量或循环评论他人作品。

## 致谢与边界

- 本 Skill 底层数据采集脚本（`collect.py`、`breakdown.py`、`account.py`、`works.py`、`mirror_stats.py`）基于花叔开源项目 [huashu-douyin-kit](https://github.com/alchaincyf/huashu-douyin-kit)（MIT License）参考并改造，并已完成 `douyin-open-cli 1.0.10` 兼容重构；
- 上层爆款三刀解剖、对标五重过滤、单变量双证据复盘与精密档案视觉出卡体系为小张独立构建；
- 本工具为社区开源 Skill，与抖音官方无商业合作或隶属关系。
