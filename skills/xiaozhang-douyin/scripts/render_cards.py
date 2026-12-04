#!/usr/bin/env python3
"""小张抖音解剖台出卡器：把结构化报告渲染成 1080×1440 高清档案卡 PNG。

用法：
    python3 render_cards.py --type breakdown BD.json REPORT.json OUT.png
    python3 render_cards.py --type benchmark ACCOUNT.json REPORT.json OUT.png
    python3 render_cards.py --type review SUMMARY.json REPORT.json OUT.png
    python3 render_cards.py --type checkup STATS.json REPORT.json OUT.png

依赖：playwright（pip install playwright && playwright install chromium）。
"""
import argparse, datetime as dt, glob, html, json, os, tempfile

E = html.escape
FOOTER = "小张抖音解剖台 · xiaozhang-douyin · github.com/lalala597/xiaozhang-skill"


def launch_browser(p):
    """优先走默认 Chromium，缺失时自动回退检索本地缓存的 headless-shell 或 Chrome。"""
    try:
        return p.chromium.launch()
    except Exception:
        patterns = [
            os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell"),
            os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-x64/chrome-headless-shell"),
            os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-linux/headless_shell"),
            os.path.expanduser("~/Library/Caches/ms-playwright/chromium-*/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"),
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        ]
        for pat in patterns:
            hits = sorted(glob.glob(pat))
            if hits:
                return p.chromium.launch(executable_path=hits[-1])
        raise


def fmt_num(n):
    if n is None:
        return "—"
    try:
        n = int(n)
    except Exception:
        return str(n)
    if n >= 10000:
        return f"{n / 10000:.1f}w"
    return f"{n:,}"


def fmt_pct(a, b):
    if not b:
        return "—"
    return f"{(a or 0) / b * 100:.1f}%"


def base_css():
    return """
* { box-sizing: border-box; }
body { margin: 0; background: #e8e3d8; }
.card {
  width: 1080px; height: 1440px; padding: 42px 56px 64px;
  background: #f6f3eb; color: #1a1b1e; position: relative; overflow: hidden;
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
  background-image: radial-gradient(rgba(26,27,30,.055) 1px, transparent 0);
  background-size: 24px 24px;
}
.topbar {
  display: flex; justify-content: space-between; align-items: flex-end;
  border-bottom: 3.5px solid #1a1b1e; padding-bottom: 14px; margin-bottom: 16px;
}
.brand-kicker {
  font-family: "SF Mono", Menlo, monospace; font-size: 15px; letter-spacing: 3px;
  color: #c8102e; font-weight: 700; text-transform: uppercase; margin-bottom: 3px;
}
.h1 {
  font-family: "Songti SC", "STSong", "Noto Serif CJK SC", serif;
  font-size: 50px; font-weight: 900; letter-spacing: 2px; line-height: 1.06;
}
.meta {
  text-align: right; font-size: 18px; line-height: 1.5; color: #52504b;
  font-family: "SF Mono", Menlo, "PingFang SC", monospace;
}
.pill {
  display: inline-block; padding: 3px 11px; font-size: 17px; font-weight: 700;
  border-radius: 3px; letter-spacing: 1px; vertical-align: middle;
}
.pill-red { background: #c8102e; color: #fff; }
.pill-green { background: #1b5e3a; color: #fff; }
.pill-amber { background: #9a5b00; color: #fff; }
.pill-ink { background: #1a1b1e; color: #f6f3eb; }
.box {
  background: rgba(255,255,255,.62); border: 1.5px solid #cfc8b8;
  padding: 14px 20px; margin-bottom: 13px;
}
.sec-hd {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 19px; font-weight: 800; letter-spacing: 1.2px; color: #1a1b1e;
  margin-bottom: 8px;
}
.sec-hd .num {
  font-family: "SF Mono", Menlo, monospace; color: #c8102e; margin-right: 8px;
}
.metrics {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 11px; margin-bottom: 14px;
}
.m-item {
  background: #ece7db; border-top: 3px solid #1a1b1e; padding: 10px 13px;
}
.m-lbl { font-size: 16px; color: #5c5a55; margin-bottom: 3px; }
.m-val { font-family: "SF Mono", Menlo, monospace; font-size: 30px; font-weight: 800; color: #1a1b1e; }
.m-sub { font-family: "SF Mono", Menlo, monospace; font-size: 15px; color: #c8102e; font-weight: 700; margin-top: 2px; }
.quote {
  font-size: 19.5px; line-height: 1.44; background: #efeadd; border-left: 5px solid #1a1b1e;
  padding: 9px 13px; margin: 6px 0 8px; color: #1a1b1e;
}
.body-txt { font-size: 19.5px; line-height: 1.48; color: #26272b; }
.stamp {
  position: absolute; right: 54px; bottom: 68px; width: 122px; height: 122px;
  border: 5px solid rgba(200,16,46,.82); border-radius: 50%;
  color: rgba(200,16,46,.86); font-size: 24px; font-weight: 900;
  display: flex; align-items: center; justify-content: center; text-align: center;
  line-height: 1.15; transform: rotate(-13deg); background: rgba(246,243,235,.78);
  pointer-events: none;
}
.ft {
  position: absolute; left: 56px; right: 56px; bottom: 22px;
  border-top: 1px solid #cfc8b8; padding-top: 7px;
  display: flex; justify-content: space-between; align-items: center; gap: 16px;
  font-size: 13.5px; color: #6c6962; white-space: nowrap;
  font-family: "SF Mono", Menlo, "PingFang SC", monospace;
}
"""


def pill_cls(status):
    s = (status or "").lower()
    if any(k in s for k in ("pass", "过关", "齐备", "通过", "对齐", "进库")):
        return "pill-green"
    if any(k in s for k in ("warn", "待", "局部", "信息不足", "噪音桶")):
        return "pill-amber"
    return "pill-red"


def render_breakdown(data, r):
    st = data.get("stats") or {}
    digg = st.get("digg") or 0
    collect = st.get("collect") or 0
    comment = st.get("comment") or 0
    share = st.get("share") or 0
    title = (data.get("title") or data.get("desc") or "未命名作品").replace("\n", " ")[:68]
    author = data.get("author") or "未知作者"
    dur = f"{data.get('duration_s')}s" if data.get("duration_s") else "—"
    t_ok = data.get("transcript_status") == "ok"
    t_badge = f'<span class="pill {"pill-green" if t_ok else "pill-amber"}">{"完整文稿已核" if t_ok else "无文稿·仅标题评论推测"}</span>'
    date_str = dt.date.today().strftime("%Y.%m.%d")

    noise_pct = max(0, min(100, int(r.get("noise_ratio_pct", 65))))
    buyer_pct = max(0, 100 - noise_pct)
    noise_qs = "".join(f'<li>{E(q)}</li>' for q in (r.get("noise_quotes") or [])[:3])
    buyer_qs = "".join(f'<li>{E(q)}</li>' for q in (r.get("buyer_quotes") or [])[:3])
    stamp_txt = "<br>".join([E(r.get("stamp", "解剖完成")[:2]), E(r.get("stamp", "解剖完成")[2:4] or "")])

    return f"""<div class="card">
  <div class="topbar">
    <div>
      <div class="brand-kicker">DOUYIN VIRAL DISSECTION · 01</div>
      <div class="h1">爆款解剖单</div>
    </div>
    <div class="meta">
      作者 {E(author)} · 时长 {E(dur)}<br>
      ID {E(str(data.get("id", "")))} · {date_str}
    </div>
  </div>

  <div class="box" style="padding:14px 20px; background:#fff;">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:14px;">
      <div style="font-size:25px; font-weight:800; line-height:1.32; flex:1;">{E(title)}</div>
      <div>{t_badge}</div>
    </div>
    <div style="font-size:18px; color:#555; margin-top:6px;">受众处境：{E(r.get("target_audience", ""))}</div>
  </div>

  <div class="metrics">
    <div class="m-item"><div class="m-lbl">点赞 DIGG</div><div class="m-val">{fmt_num(digg)}</div><div class="m-sub">基准量</div></div>
    <div class="m-item"><div class="m-lbl">收藏 COLLECT</div><div class="m-val">{fmt_num(collect)}</div><div class="m-sub">占赞 {fmt_pct(collect, digg)}</div></div>
    <div class="m-item"><div class="m-lbl">评论 COMMENT</div><div class="m-val">{fmt_num(comment)}</div><div class="m-sub">占赞 {fmt_pct(comment, digg)}</div></div>
    <div class="m-item"><div class="m-lbl">分享 SHARE</div><div class="m-val">{fmt_num(share)}</div><div class="m-sub">占赞 {fmt_pct(share, digg)}</div></div>
  </div>

  <div class="box">
    <div class="sec-hd">
      <span><span class="num">KNIFE 01</span>开头隔离闸（屏蔽后文只看前3秒）</span>
      <span class="pill {pill_cls(r.get('hook_verdict'))}">{E(r.get("hook_verdict", "待验证"))}</span>
    </div>
    <div class="quote">「{E(r.get("hook_quote", ""))}」</div>
    <div class="body-txt">{E(r.get("hook_analysis", ""))}</div>
  </div>

  <div class="box">
    <div class="sec-hd">
      <span><span class="num">KNIFE 02</span>单一主导传播机制</span>
      <span class="pill pill-ink">{E(r.get("primary_mechanism", ""))}</span>
    </div>
    <div class="body-txt"><b>文本事实与机制：</b>{E(r.get("mechanism_evidence", ""))}</div>
    <div style="font-size:17.5px; color:#5a5750; margin-top:6px; border-top:1px dashed #ccc5b5; padding-top:6px;">
      {E(r.get("mechanism_boundary", ""))}
    </div>
  </div>

  <div class="box">
    <div class="sec-hd">
      <span><span class="num">KNIFE 03</span>评论区含金量劈分（{E(r.get("comment_total_note", "高赞样本"))}）</span>
      <span style="font-family:'SF Mono',Menlo; font-size:17.5px; color:#c8102e;">真需求 {buyer_pct}% vs 嘴炮 {noise_pct}%</span>
    </div>
    <div style="display:flex; height:12px; border-radius:2px; overflow:hidden; margin-bottom:10px; background:#ddd6c6;">
      <div style="width:{buyer_pct}%; background:#c8102e;"></div>
      <div style="width:{noise_pct}%; background:#8f8a80;"></div>
    </div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
      <div style="background:#efeadd; padding:10px 13px; border-top:3px solid #8f8a80;">
        <div style="font-size:16.5px; font-weight:800; color:#555; margin-bottom:4px;">嘴炮 / 围观 / 伸手党</div>
        <ul style="margin:0; padding-left:18px; font-size:17px; line-height:1.42; color:#444;">{noise_qs}</ul>
      </div>
      <div style="background:#fdf2f2; padding:10px 13px; border-top:3px solid #c8102e;">
        <div style="font-size:16.5px; font-weight:800; color:#c8102e; margin-bottom:4px;">真痛点 / 付费势能 / 同行深问</div>
        <ul style="margin:0; padding-left:18px; font-size:17px; line-height:1.42; color:#1a1b1e;">{buyer_qs}</ul>
      </div>
    </div>
  </div>

  <div class="box" style="background:#1a1b1e; color:#f6f3eb; border-color:#1a1b1e; padding:14px 20px; padding-right:170px; margin-bottom:0;">
    <div style="font-size:16px; color:#ff7b89; font-weight:800; letter-spacing:1.4px; margin-bottom:4px;">NEXT HYPOTHESIS · 下一条该验证的假设</div>
    <div style="font-size:20px; line-height:1.42; font-weight:600;">{E(r.get("next_hypothesis", ""))}</div>
  </div>

  <div class="stamp">{stamp_txt}</div>
  <div class="ft">
    <span>口径：公开互动与文稿由官方 CLI 读取，无播放与完播</span>
    <span>{FOOTER}</span>
  </div>
</div>"""


def render_benchmark(data, r):
    prof = data.get("profile") or (data.get("profile_candidates") or [{}])[0] or {}
    nick = prof.get("nickname") or data.get("target_name") or "目标账号"
    followers = fmt_num(prof.get("follower_count"))
    works = data.get("works") or []
    med_digg = fmt_num(data.get("digg_median"))
    date_str = dt.date.today().strftime("%Y.%m.%d")

    rows_html = ""
    for item in (r.get("filters") or [])[:5]:
        st = item.get("status", "pass")
        lbl = "通过" if st == "pass" else ("待核" if st == "warn" else "淘汰")
        rows_html += f"""
        <tr>
          <td style="width:190px; font-weight:800;">{E(item.get("name", ""))}</td>
          <td style="width:92px;"><span class="pill {pill_cls(st)}" style="font-size:16px; padding:3px 10px;">{lbl}</span></td>
          <td style="color:#26272b;">{E(item.get("detail", ""))}</td>
        </tr>"""

    ch = r.get("chain") or {}
    stamp_txt = "<br>".join([E(r.get("stamp", "筛选通过")[:2]), E(r.get("stamp", "筛选通过")[2:4] or "")])

    return f"""<div class="card">
  <div class="topbar">
    <div>
      <div class="brand-kicker">BENCHMARK 5-GATE AUDIT · 02</div>
      <div class="h1">对标五重筛查卡</div>
    </div>
    <div class="meta">
      对标对象 {E(nick)} · 样本来源 {E("收藏/指定" if not followers or followers == "—" else f"粉丝 {followers}")}<br>
      实测样本 {len(works)} 条（赞中位 {med_digg}）· {date_str}
    </div>
  </div>

  <div class="box" style="background:#fff; border-left:7px solid #c8102e;">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <span class="pill {pill_cls(r.get('verdict'))}" style="font-size:20px;">{E(r.get("verdict", "待核实"))}</span>
      <span style="font-size:17px; color:#666; font-family:'SF Mono',Menlo;">{E(r.get("sample_scope", data.get("sample_note", "")[:46]))}</span>
    </div>
    <div style="font-size:26px; font-weight:800; line-height:1.35;">{E(r.get("verdict_one_liner", ""))}</div>
  </div>

  <div class="box" style="padding:14px 22px;">
    <div class="sec-hd"><span><span class="num">5 GATES</span>商业与可观察度五重过滤</span></div>
    <table style="width:100%; border-collapse:collapse; font-size:20px; line-height:1.42;">
      {rows_html}
    </table>
  </div>

  <div class="box" style="padding:16px 22px;">
    <div class="sec-hd"><span><span class="num">VALUE CHAIN</span>变现主干链条（看不懂处标待拆解）</span></div>
    <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
      <div style="background:#efeadd; padding:12px; border-top:3px solid #1a1b1e;">
        <div style="font-size:16px; font-weight:800; color:#c8102e; margin-bottom:4px;">01 获客</div>
        <div style="font-size:18px; line-height:1.42;">{E(ch.get("acquire", ""))}</div>
      </div>
      <div style="background:#efeadd; padding:12px; border-top:3px solid #1a1b1e;">
        <div style="font-size:16px; font-weight:800; color:#c8102e; margin-bottom:4px;">02 转化</div>
        <div style="font-size:18px; line-height:1.42;">{E(ch.get("convert", ""))}</div>
      </div>
      <div style="background:#efeadd; padding:12px; border-top:3px solid #1a1b1e;">
        <div style="font-size:16px; font-weight:800; color:#c8102e; margin-bottom:4px;">03 交付</div>
        <div style="font-size:18px; line-height:1.42;">{E(ch.get("deliver", ""))}</div>
      </div>
      <div style="background:#efeadd; padding:12px; border-top:3px solid #1a1b1e;">
        <div style="font-size:16px; font-weight:800; color:#c8102e; margin-bottom:4px;">04 复购</div>
        <div style="font-size:18px; line-height:1.42;">{E(ch.get("repurchase", ""))}</div>
      </div>
    </div>
  </div>

  <div class="box" style="background:#efeadd;">
    <div style="font-size:18px; font-weight:800; color:#555; margin-bottom:4px;">决策噪音清理（排除「不适合我/太卷」借口）</div>
    <div style="font-size:20px; line-height:1.45;">{E(r.get("noise_cleaned", ""))}</div>
  </div>

  <div class="box" style="background:#1a1b1e; color:#f6f3eb; border-color:#1a1b1e; padding-right:175px;">
    <div style="font-size:17px; color:#ff7b89; font-weight:800; letter-spacing:1.5px; margin-bottom:5px;">FIRST ALIGNMENT · 第一步对齐动作（文案画面自己重做）</div>
    <div style="font-size:22px; line-height:1.45; font-weight:600;">{E(r.get("first_step", ""))}</div>
  </div>

  <div class="stamp">{stamp_txt}</div>
  <div class="ft">
    <span>口径：仅按实测链接或接触样本，非全量；估算标推测</span>
    <span>{FOOTER}</span>
  </div>
</div>
<style>td{{padding:11px 6px; border-bottom:1px dashed #c8c1b0; vertical-align:top;}} tr:last-child td{{border-bottom:none;}}</style>"""


def render_review(data, r):
    nick = data.get("nickname") or "当前账号"
    api_n = data.get("作品数_接口", "—")
    home_n = data.get("作品数_主页", "—")
    fans = fmt_num(data.get("粉丝"))
    med_digg = fmt_num(data.get("点赞中位数"))
    med_coll = f"{round((data.get('收藏率_占赞中位') or 0) * 100, 1)}%"
    med_comm = f"{round((data.get('评论率_占赞中位') or 0) * 100, 1)}%"
    top3 = f"{round((data.get('头部3条占总赞') or 0) * 100, 1)}%"
    ws = r.get("work_stats") or {}
    wd = ws.get("digg") or 0
    date_str = dt.date.today().strftime("%Y.%m.%d")

    locked_lis = "".join(f'<li>{E(x)}</li>' for x in (r.get("keep_locked") or [])[:4])
    stamp_txt = "<br>".join([E(r.get("stamp", "变量已锁")[:2]), E(r.get("stamp", "变量已锁")[2:4] or "")])

    return f"""<div class="card">
  <div class="topbar">
    <div>
      <div class="brand-kicker">SINGLE-VARIABLE REVIEW · 03</div>
      <div class="h1">单变量复盘单</div>
    </div>
    <div class="meta">
      账号 {E(nick)} · 粉丝 {fans}<br>
      接口样本 {api_n}/{home_n} 条 · {date_str}
    </div>
  </div>

  <div class="metrics">
    <div class="m-item"><div class="m-lbl">全号赞中位数</div><div class="m-val">{med_digg}</div><div class="m-sub">基线锚点</div></div>
    <div class="m-item"><div class="m-lbl">收藏/赞中位</div><div class="m-val">{med_coll}</div><div class="m-sub">干货留存</div></div>
    <div class="m-item"><div class="m-lbl">评论/赞中位</div><div class="m-val">{med_comm}</div><div class="m-sub">讨论密度</div></div>
    <div class="m-item"><div class="m-lbl">头部3条占比</div><div class="m-val">{top3}</div><div class="m-sub">爆款集中度</div></div>
  </div>

  <div class="box" style="background:#fff;">
    <div class="sec-hd">
      <span><span class="num">TARGET</span>本次复盘样本（{E(r.get("work_date", ""))}）</span>
      <span>
        <span class="pill {pill_cls(r.get('evidence_status'))}">{E(r.get("evidence_status", "双侧齐备"))}</span>
        <span class="pill {pill_cls(r.get('bucket'))}" style="margin-left:6px;">{E(r.get("bucket", "待归因"))}</span>
      </span>
    </div>
    <div style="font-size:25px; font-weight:800; line-height:1.35; margin-bottom:10px;">{E(r.get("work_title", ""))}</div>
    <div style="display:flex; gap:24px; font-family:'SF Mono',Menlo; font-size:20px; background:#f2ede2; padding:10px 14px;">
      <span>赞 <b>{fmt_num(wd)}</b></span>
      <span>藏 <b>{fmt_num(ws.get('collect'))}</b> ({fmt_pct(ws.get('collect'), wd)})</span>
      <span>评 <b>{fmt_num(ws.get('comment'))}</b> ({fmt_pct(ws.get('comment'), wd)})</span>
      <span>转 <b>{fmt_num(ws.get('share'))}</b> ({fmt_pct(ws.get('share'), wd)})</span>
    </div>
    <div style="font-size:18px; color:#555; margin-top:8px;"><b>发前押注：</b>{E(r.get("pre_hypothesis", ""))}</div>
  </div>

  <div class="box">
    <div class="sec-hd"><span><span class="num">DIAGNOSIS</span>双证据归因（原文 × 互动比值）</span></div>
    <div class="body-txt">{E(r.get("diagnosis", ""))}</div>
  </div>

  <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:16px;">
    <div class="box" style="margin-bottom:0; border:2px solid #1b5e3a; background:#f0f7f3;">
      <div style="font-size:20px; font-weight:800; color:#1b5e3a; margin-bottom:10px;">🔒 锁死不动：做对了什么</div>
      <ul style="margin:0; padding-left:22px; font-size:20px; line-height:1.55; color:#1a1b1e;">{locked_lis}</ul>
    </div>
    <div class="box" style="margin-bottom:0; border:2px solid #c8102e; background:#fdf3f4;">
      <div style="font-size:20px; font-weight:800; color:#c8102e; margin-bottom:10px;">🎯 下条唯一改动变量（只动1处）</div>
      <div style="font-size:21px; font-weight:700; line-height:1.5; color:#1a1b1e; margin-bottom:10px;">{E(r.get("next_single_var", ""))}</div>
      <div style="font-size:17px; color:#555; border-top:1px dashed #d8b5b9; padding-top:8px;">
        <b>其余严禁改动：</b>{E(r.get("frozen_vars", ""))}
      </div>
    </div>
  </div>

  <div class="box" style="background:#1a1b1e; color:#f6f3eb; border-color:#1a1b1e; padding-right:170px;">
    <div style="font-size:16px; color:#a8a59e; font-family:'SF Mono',Menlo; margin-bottom:4px;">EXPERIMENT LEDGER · 跨次沉淀</div>
    <div style="font-size:21px; line-height:1.45;">{E(r.get("ledger_note", "已写入本地 review_ledger.jsonl"))}</div>
  </div>

  <div class="stamp">{stamp_txt}</div>
  <div class="ft">
    <span>口径：官方 CLI 仅返四项互动，无播放与完播</span>
    <span>{FOOTER}</span>
  </div>
</div>"""


def bars(hours, color="#c8102e", bg="#d5cebe", h=128):
    m = max(hours) or 1
    cells = "".join(
        f'<div style="flex:1; display:flex; flex-direction:column; justify-content:flex-end; align-items:center">'
        f'<div style="width:72%; height:{max(v / m * h, 2):.0f}px; background:{color if v == m and v > 0 else bg}; border-radius:2px 2px 0 0"></div>'
        f'</div>' for v in hours
    )
    ticks = "".join(f'<div style="flex:1; text-align:center">{i if i % 6 == 0 else ""}</div>' for i in range(24))
    return f'<div style="display:flex; height:{h}px; gap:2px">{cells}</div><div style="display:flex; font-size:17px; color:#666; margin-top:4px; font-family:\'SF Mono\',Menlo;">{ticks}</div>'


def render_checkup(s, r):
    c = s["counts"]
    h = s["hours"]
    w0 = max(range(24), key=lambda i: h[i] + h[(i + 1) % 24])
    peakwin = f"{w0}–{(w0 + 2) % 24}点"
    like_div = round(1 / s["like_rate"]) if s.get("like_rate") else "∞"
    days = s.get("window_days") or 30
    name = (s.get("me") or {}).get("nickname") or "抖音用户"
    date_str = dt.date.fromtimestamp(s.get("collected_at") or dt.datetime.now().timestamp()).strftime("%Y.%m.%d")

    rows = [
        ("近30天观看", f"{c['watched']} 条", f"活跃 {s['per_day']['active_days']} 天"),
        ("刷屏高峰窗口", peakwin, "2小时峰值"),
        ("点赞吝啬度", f"每 {like_div} 条赞 1 次", "偏高冷" if like_div != "∞" and like_div >= 12 else "互动正常"),
        ("凌晨0–5点观看", f"{s['late_night']['count']} 条", f"{len(s['late_night']['nights'])} 个深夜"),
        ("关注未刷到", f"{s['followed_never_watched']['count']} / {c['following']}", f"占比 {int(s['followed_never_watched']['ratio'] * 100)}%"),
    ]
    trs = "".join(
        f'<tr><td style="font-weight:700;">{E(a)}</td><td style="font-family:\'SF Mono\',Menlo; font-weight:800;">{E(b)}</td><td style="color:#c8102e; font-weight:700;">{E(flag)}</td></tr>'
        for a, b, flag in rows
    )
    lis = "".join(f'<li style="margin-bottom:8px;">{E(x)}</li>' for x in (r.get("contrasts") or [])[:5])

    return f"""<div class="card">
  <div class="topbar">
    <div>
      <div class="brand-kicker">DOUYIN ALGORITHM CHECK-UP · 04</div>
      <div class="h1">抖音算法体检报告</div>
    </div>
    <div class="meta">
      受检者 {E(name)}<br>
      报告日期 {date_str} · {E(s.get("timezone", "本机时区"))}
    </div>
  </div>

  <div class="box" style="background:#fff; border-left:7px solid #c8102e;">
    <span class="pill pill-red" style="margin-right:12px;">算法诊断</span>
    <span style="font-size:32px; font-weight:800; vertical-align:middle;">{E(r.get("persona", ""))}</span>
  </div>

  <div class="box" style="padding:12px 22px;">
    <table style="width:100%; border-collapse:collapse; font-size:24px;">
      <tr style="border-bottom:1.5px solid #1a1b1e; font-size:17px; color:#666;">
        <th style="text-align:left; padding-bottom:6px;">检验项目</th>
        <th style="text-align:left; padding-bottom:6px;">实测数据</th>
        <th style="text-align:left; padding-bottom:6px;">提示</th>
      </tr>
      {trs}
    </table>
  </div>

  <div class="box" style="padding:14px 22px;">
    <div class="sec-hd"><span><span class="num">24H</span>一天内你在什么时候刷</span></div>
    {bars(h)}
  </div>

  <div class="box" style="padding:16px 22px;">
    <div class="sec-hd"><span><span class="num">FINDINGS</span>临床所见（反差真相）</span></div>
    <ol style="margin:0; padding-left:28px; font-size:23px; line-height:1.45;">{lis}</ol>
  </div>

  <div class="box" style="background:#1a1b1e; color:#f6f3eb; border-color:#1a1b1e; padding-right:170px;">
    <div style="font-size:16px; color:#ff7b89; font-weight:800; margin-bottom:4px;">OBSERVATION · 清醒观察</div>
    <div style="font-size:23px; line-height:1.45;">{E(r.get("note", ""))}</div>
  </div>

  <div class="stamp">算法<br>已确诊</div>
  <div class="ft">
    <span>口径：观看近{days}天，赞藏关为历史样本；无搜索词接口</span>
    <span>{FOOTER}</span>
  </div>
</div>
<style>td{{padding:10px 4px; border-bottom:1px dashed #c8c1b0;}} tr:last-child td{{border-bottom:none;}}</style>"""


RENDERERS = {
    "breakdown": render_breakdown,
    "benchmark": render_benchmark,
    "review": render_review,
    "checkup": render_checkup,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--type", required=True, choices=list(RENDERERS))
    ap.add_argument("data_json", help="由 breakdown.py / account.py / works.py / mirror_stats.py 产出的事实 JSON")
    ap.add_argument("report_json", help="由 Agent 按方法论写出的结构化结论 JSON")
    ap.add_argument("out_png", help="输出 PNG 文件路径")
    a = ap.parse_args()

    data = json.load(open(a.data_json, encoding="utf-8"))
    report = json.load(open(a.report_json, encoding="utf-8"))
    body = RENDERERS[a.type](data, report)
    page = f'<!doctype html><html><head><meta charset="utf-8"><style>{base_css()}</style></head><body>{body}</body></html>'

    os.makedirs(os.path.dirname(os.path.abspath(a.out_png)), exist_ok=True)
    from playwright.sync_api import sync_playwright
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as f:
        f.write(page)
        tmp = f.name
    try:
        with sync_playwright() as p:
            b = launch_browser(p)
            pg = b.new_page(viewport={"width": 1080, "height": 1440}, device_scale_factor=1)
            pg.goto("file://" + tmp)
            pg.wait_for_timeout(250)
            pg.screenshot(path=a.out_png)
            b.close()
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)
    print(a.out_png)


if __name__ == "__main__":
    main()
