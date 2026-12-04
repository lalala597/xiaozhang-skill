# 小张抖音解剖台 · `xiaozhang-douyin`

基于抖音官方开放命令行（[`douyin-open-cli`](https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md)，**已全面适配 `1.0.10` 最新接口**）打造的创作者实战诊断与出卡 Skill。

它不满足于“帮你把抖音数据打印成流水账”，而是直接把三套创作者最缺的判断框架压进命令与高清视觉卡里：

1. **《爆款解剖单》**：屏蔽后文单独审前 3 秒钩子，锁定唯一主导传播机制（附逐字证据），把高赞评论拆成「嘴炮流量」和「真需求/付费信号」，给出下一条该验证什么假设。
2. **《对标五重筛查卡》**：传入多条作品链接，或直接从你自己的收藏/点赞记录里聚合对标样本（完整绕开 `1.0.10` 已下线的搜索接口），过五道筛子（赚钱能力 / 变现链透明度 / 起点可仿性 / 过程可观察度 / 认知冲突差值），清理决策噪音后排出获客→转化→交付→复购链条。
3. **《单变量复盘单》**：强约束「文案原文 + 互动数据」双侧齐备才下诊断；专门锁死「做对了绝不乱改的动作」，下一条只许动 **1 个变量**，并支持本地实验账本 `review_ledger.jsonl` 跨期沉淀。
4. **《抖音算法体检报告》**：拉取本人近 30 天观看与点赞收藏关注，一键出 24 小时刷屏分布图与 5 条数据反差卡，拿来复盘或分享朋友圈一眼看懂。

## 效果示例（真实账号与真实公开数据跑出）

| 爆款解剖单 | 对标五重筛查卡 | 单变量复盘单 | 算法体检报告 |
|---|---|---|---|
| ![爆款解剖单](assets/card_breakdown.png) | ![对标五重筛查卡](assets/card_benchmark.png) | ![单变量复盘单](assets/card_review.png) | ![算法体检报告](assets/card_checkup.png) |

## 安装方法

在 Claude Code、Codex、Antigravity、WorkBuddy 等支持 Agent Skills 的客户端里直接运行：

```bash
npx -y skills add lalala597/xiaozhang-skill --skill xiaozhang-douyin -g
```

或者直接把这句丢给你的 AI 助手：
> 帮我安装并使用 https://github.com/lalala597/xiaozhang-skill 里的 `xiaozhang-douyin` skill，如果本机还没装 `douyin-open-cli` 也顺便按官方指南装好扫码。

### 依赖说明

- 数据采集脚本仅使用 **Python 标准库**；
- 渲染 `1080×1440` 高清诊断卡片需要 `playwright`（`pip install playwright && playwright install chromium`）；
- 前置要求安装并扫码授权官方 [`douyin-open-cli`](https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md)（已实测适配 `1.0.10`）。

## 日常怎么用（直接跟 AI 说人话）

- **拆一条爆款**：「用小张抖音解剖台拆一下这条视频：<抖音链接或分享口令>」
- **筛一个对标**：「用五重筛查卡分析这个对标，这几条是他的视频链接：<链接1 链接2 链接3>」或「从我的收藏夹里找出现最多的作者跑一张对标筛查卡」
- **复盘自己号**：「拉我的作品数据，挑最近一条跑一张单变量复盘单」
- **玩算法体检**：「给我出一张小张版抖音算法体检报告」

## 数据边界与隐私承诺

- **紧跟 `douyin-open-cli 1.0.10` 真实能力**：CLI 没有播放量、完播率和涨粉数；新版 `1.0.10` 也已下线全网搜索（`search`）、搜索历史（`history search`）与命令行投稿（`video publish`）命令。本 Skill 实事求是，只保留已验证跑通的能力，遇缺文稿作品会明确提示绝不脑补。
- **隐私不出本机**：你的观看历史、账本 `review_ledger.jsonl` 等原始数据只保存在本地工作目录；分享卡片仅展示脱敏统计与结构结论。
- **写操作必须人审**：任何分身人设、场景开关或评论写入前必须先亮出最终内容等待确认。

## 致谢

- 底层 `douyin-open-cli` 数据采集脚手架（`collect.py`、`breakdown.py`、`account.py`、`works.py`、`mirror_stats.py`）参考并适配自花叔开源项目 [alchaincyf/huashu-douyin-kit](https://github.com/alchaincyf/huashu-douyin-kit)（MIT License），并针对 `douyin-open-cli 1.0.10` 做了接口升级与降级兼容；
- 上层方法论框架（三刀解剖、五重筛查、单变量双证据复盘）、实验账本与档案卡片渲染系统为小张独立构建，按 MIT 协议开源。
