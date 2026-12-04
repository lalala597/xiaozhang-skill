#!/usr/bin/env python3
"""作品复盘与实验账本：拉取自己账号可见作品，算互动结构、保存快照并支持本地 review_ledger.jsonl。
Adapted from alchaincyf/huashu-douyin-kit (MIT License).

用法：
    python3 works.py OUT_DIR [--ledger OUT_DIR/review_ledger.jsonl]
    python3 works.py --append-ledger OUT_DIR/review_ledger.jsonl --entry-json ENTRY.json

说明：官方接口只返回点赞/评论/分享/收藏，没有播放、完播与涨粉；接口样本数可能少于主页展示数。
"""
import csv, datetime as dt, json, os, re, statistics as st, sys
from collect import call, timeline

TAG = re.compile(r"#([^\s#@]{1,20})")


def ratio(a, b):
    return round(a / b, 3) if b else None


def kind(w):
    """按互动特征粗分：收藏/赞≥40%→资料型；评论/赞≥6%→讨论型；分享/赞≥15%→转发型；其余情绪/观点型。"""
    d = w["digg"] or 0
    if not d:
        return "低互动样本"
    if (w["collect"] or 0) / d >= 0.40:
        return "资料型"
    if (w["comment"] or 0) / d >= 0.06:
        return "讨论型"
    if (w["share"] or 0) / d >= 0.15:
        return "转发型"
    return "观点/情绪型"


def append_ledger(ledger_path, entry_path):
    entry = json.load(open(entry_path, encoding="utf-8"))
    entry.setdefault("logged_at", dt.datetime.now().isoformat(timespec="seconds"))
    os.makedirs(os.path.dirname(os.path.abspath(ledger_path)), exist_ok=True)
    with open(ledger_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    print(json.dumps({"appended_to": ledger_path, "entry": entry}, ensure_ascii=False, indent=1))


def read_ledger_tail(ledger_path, limit=5):
    if not ledger_path or not os.path.exists(ledger_path):
        return []
    lines = [ln.strip() for ln in open(ledger_path, encoding="utf-8") if ln.strip()]
    out = []
    for ln in lines[-limit:]:
        try:
            out.append(json.loads(ln))
        except Exception:
            pass
    return out


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    if "--append-ledger" in args:
        lp = args[args.index("--append-ledger") + 1]
        ep = args[args.index("--entry-json") + 1]
        append_ledger(lp, ep)
        return

    out = args[0]
    ledger_path = args[args.index("--ledger") + 1] if "--ledger" in args else os.path.join(out, "review_ledger.jsonl")
    os.makedirs(os.path.join(out, "snapshots"), exist_ok=True)
    today = dt.date.today().strftime("%Y%m%d")

    works = timeline(["video", "list"], "AwemeList", "__none__", 1, max_pages=60)
    profile = call("user", "profile").get("UserInfo", {})

    rows = []
    for w in works:
        t = dt.datetime.fromtimestamp(w["create_time"]) if w.get("create_time") else None
        rows.append({
            "id": w["id"],
            "发布日期": t.strftime("%Y-%m-%d") if t else "",
            "发布时": t.hour if t else "",
            "星期": "一二三四五六日"[t.weekday()] if t else "",
            "标题": (w["title"] or w["desc"].split("#")[0]).strip().replace("\n", " ")[:60],
            "点赞": w["digg"] or 0,
            "评论": w["comment"] or 0,
            "分享": w["share"] or 0,
            "收藏": w["collect"] or 0,
            "收藏/点赞": ratio(w["collect"] or 0, w["digg"] or 0),
            "评论/点赞": ratio(w["comment"] or 0, w["digg"] or 0),
            "分享/点赞": ratio(w["share"] or 0, w["digg"] or 0),
            "类型": kind(w),
            "话题": " ".join(TAG.findall(w["desc"] or ""))[:80],
            "链接": w.get("url") or "",
        })
    rows.sort(key=lambda r: r["发布日期"], reverse=True)

    csv_path = os.path.join(out, f"works-{today}.csv")
    fieldnames = ["id", "发布日期", "发布时", "星期", "标题", "点赞", "评论", "分享", "收藏", "收藏/点赞", "评论/点赞", "分享/点赞", "类型", "话题", "链接"]
    with open(csv_path, "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.DictWriter(f, fieldnames=fieldnames)
        wr.writeheader()
        if rows:
            wr.writerows(rows)

    digg = [r["点赞"] or 0 for r in rows]
    by_kind = {}
    for r in rows:
        by_kind.setdefault(r["类型"], []).append(r["点赞"] or 0)

    collect_ratios = [r["收藏/点赞"] for r in rows if r["收藏/点赞"] is not None]
    comment_ratios = [r["评论/点赞"] for r in rows if r["评论/点赞"] is not None]
    share_ratios = [r["分享/点赞"] for r in rows if r["分享/点赞"] is not None]

    summary = {
        "nickname": profile.get("Nickname") or "",
        "date": today,
        "作品数_接口": len(rows),
        "作品数_主页": profile.get("AwemeCount"),
        "粉丝": profile.get("FollowerCount"),
        "获赞总数_主页": profile.get("TotalFavorited"),
        "点赞中位数": st.median(digg) if digg else 0,
        "点赞均值": round(st.mean(digg)) if digg else 0,
        "收藏率_占赞中位": round(st.median(collect_ratios), 3) if collect_ratios else 0,
        "评论率_占赞中位": round(st.median(comment_ratios), 3) if comment_ratios else 0,
        "分享率_占赞中位": round(st.median(share_ratios), 3) if share_ratios else 0,
        "头部3条占总赞": round(sum(sorted(digg)[-3:]) / max(sum(digg), 1), 3) if digg else 0,
        "头部": [
            {k: r[k] for k in ("id", "发布日期", "标题", "点赞", "收藏", "评论", "分享", "收藏/点赞", "类型")}
            for r in sorted(rows, key=lambda r: -(r["点赞"] or 0))[:5]
        ],
        "最近10条": [
            {k: r[k] for k in ("id", "发布日期", "标题", "点赞", "收藏", "评论", "分享", "收藏/点赞", "类型")}
            for r in rows[:10]
        ],
        "分型": {k: {"条数": len(v), "点赞中位数": st.median(v)} for k, v in by_kind.items()},
        "近10条中位数": st.median(digg[:10]) if len(digg) >= 10 else None,
        "近10条之前中位数": st.median(digg[10:]) if len(digg) > 10 else None,
        "recent_ledger": read_ledger_tail(ledger_path, limit=5),
        "口径": "接口只返回点赞/评论/分享/收藏，无播放/完播/涨粉；分型阈值：收藏/赞≥40%资料型，评论/赞≥6%讨论型，分享/赞≥15%转发型，其余观点/情绪型",
    }

    with open(os.path.join(out, f"summary-{today}.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)
    with open(os.path.join(out, "snapshots", f"{today}.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "date": today,
                "profile": {k: profile.get(k) for k in ("FollowerCount", "TotalFavorited", "AwemeCount")},
                "works": {r["id"]: [r["点赞"], r["评论"], r["分享"], r["收藏"]] for r in rows},
            },
            f,
            ensure_ascii=False,
        )
    print(json.dumps(summary, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
