#!/usr/bin/env python3
"""对标账号数据聚合（适配 douyin-open-cli 1.0.10，不依赖已下线的 search 接口）：
支持两种真实可用方式：
  模式 A（推荐）：给定对标博主的多条作品链接/口令/ID，批量调用 video get + video text + comment list 算齐四项互动比值与文稿开头；
    python3 account.py --name "博主昵称" --links <链接或ID...> [--comments 20] > ACCOUNT.json
  模式 B：从本机 collect.py 拉出的 ME.json（favorites/liked/watched）按作者聚合，并用 video get/text 补齐文稿；
    python3 account.py --from-me ME.json [--author "昵称"] [--enrich 5] > ACCOUNT.json
"""
import argparse, collections, json, statistics as st, sys, time
from breakdown import resolve, strip_urls
from collect import call


def ratio(a, b):
    return round((a or 0) / b, 4) if b else None


def fetch_work(vid, fetch_comments=0):
    g = call("video", "get", "--video-id", vid)
    info = (g.get("VideoInfo") or {}).get(vid, {}).get("ItemInfo", {})
    if not info:
        return None
    b = info.get("BaseInfo", {})
    s = info.get("StatisticsInfo", {})
    related = (g.get("VideoInfo") or {}).get(vid, {}).get("RelatedUserInfo") or {}
    nick = ""
    for u in related.values():
        nick = (u.get("BaseInfo") or u).get("Nickname") or ""
        if nick:
            break
    text = ""
    try:
        text = call("video", "text", "--video-id", vid).get("high_quality_text", "") or ""
    except RuntimeError:
        pass
    digg = s.get("DiggCountI64") or 0
    coll = s.get("CollectCount") or 0
    comm = s.get("CommentCountI64") or 0
    share = s.get("ShareCountI64") or 0
    clean = strip_urls(text)
    return {
        "id": vid,
        "author": nick,
        "title": (b.get("ItemTitle") or b.get("Desc") or "").split("\n")[0][:80],
        "digg": digg,
        "collect": coll,
        "comment": comm,
        "share": share,
        "collect_per_digg": ratio(coll, digg),
        "comment_per_digg": ratio(comm, digg),
        "share_per_digg": ratio(share, digg),
        "duration_s": round((b.get("Duration") or 0) / 1000) if b.get("Duration") else None,
        "create_time": b.get("CreateTime"),
        "has_text": bool(clean),
        "text_head": clean[:600],
        "url": (info.get("ShareInfo") or {}).get("Url") or f"https://www.douyin.com/video/{vid}",
    }


def summarize(target_name, works, sample_note, profile=None, candidates=None):
    works.sort(key=lambda x: -(x.get("digg") or 0))
    diggs = [w["digg"] or 0 for w in works]
    colls = [w["collect_per_digg"] for w in works if w.get("collect_per_digg") is not None]
    comms = [w["comment_per_digg"] for w in works if w.get("comment_per_digg") is not None]
    return {
        "target_name": target_name,
        "profile": profile or {"nickname": target_name},
        "profile_candidates": candidates or [],
        "works": works,
        "digg_median": st.median(diggs) if diggs else 0,
        "collect_ratio_median": round(st.median(colls), 4) if colls else None,
        "comment_ratio_median": round(st.median(comms), 4) if comms else None,
        "sample_note": sample_note,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", default="", help="对标账号昵称")
    ap.add_argument("--links", nargs="*", default=[], help="多条作品链接/分享口令/纯数字ID")
    ap.add_argument("--from-me", help="从 collect.py 生成的 ME.json 聚合候选对标")
    ap.add_argument("--author", default="", help="搭配 --from-me 时指定作者昵称；不传则自动列出收藏/点赞里出现最多的外部作者")
    ap.add_argument("--enrich", type=int, default=5, help="对前 N 条样本补调 video text 拉文稿开头")
    a = ap.parse_args()

    if a.links:
        vids = []
        for raw in a.links:
            vid = resolve(raw)
            if vid not in vids:
                vids.append(vid)
        works = []
        for vid in vids:
            w = fetch_work(vid)
            if w:
                works.append(w)
            time.sleep(0.25)
        name = a.name or (collections.Counter(w["author"] for w in works if w.get("author")).most_common(1) or [("指定对标", 0)])[0][0]
        out = summarize(
            name, works,
            f"由用户提供的 {len(works)} 条真实作品直连 CLI video get/text 抓取，含四项完整互动比值与文稿开头；不代表该账号全部作品",
        )
        print(json.dumps(out, ensure_ascii=False, indent=1))
        return

    if a.from_me:
        me = json.load(open(a.from_me, encoding="utf-8"))
        my_name = (me.get("me") or {}).get("Nickname") or ""
        pool = []
        for bucket in ("collected", "liked", "watched"):
            for it in me.get(bucket) or []:
                nick = (it.get("author") or {}).get("nickname") or ""
                if nick and nick != my_name and nick != "?":
                    pool.append((bucket, nick, it))

        author = a.author
        if not author:
            cnt = collections.Counter(nick for _, nick, _ in pool)
            top = cnt.most_common(1)
            if not top:
                raise SystemExit("ME.json 中没有可用的外部作者样本")
            author = top[0][0]

        seen = {}
        for _, nick, it in pool:
            if nick == author and it.get("id") not in seen:
                digg = it.get("digg") or 0
                coll = it.get("collect") or 0
                comm = it.get("comment") or 0
                share = it.get("share") or 0
                seen[it["id"]] = {
                    "id": it["id"],
                    "author": nick,
                    "title": (it.get("title") or it.get("desc") or "").split("\n")[0][:80],
                    "digg": digg,
                    "collect": coll,
                    "comment": comm,
                    "share": share,
                    "collect_per_digg": ratio(coll, digg),
                    "comment_per_digg": ratio(comm, digg),
                    "share_per_digg": ratio(share, digg),
                    "duration_s": None,
                    "create_time": it.get("create_time"),
                    "has_text": False,
                    "text_head": "",
                    "url": it.get("url") or f"https://www.douyin.com/video/{it['id']}",
                }
        works = sorted(seen.values(), key=lambda x: -(x["digg"] or 0))
        for i in range(min(a.enrich, len(works))):
            w = fetch_work(works[i]["id"])
            if w:
                works[i] = w
            time.sleep(0.25)

        out = summarize(
            author, works,
            f"从本机收藏/点赞/观看记录聚合「{author}」的 {len(works)} 条样本（并补全前 {min(a.enrich, len(works))} 条文稿）；属已接触样本，非账号全部作品",
        )
        print(json.dumps(out, ensure_ascii=False, indent=1))
        return

    raise SystemExit("请传 --links <作品链接/ID...> 或 --from-me ME.json（CLI 1.0.10 已下线按昵称搜索接口）")


if __name__ == "__main__":
    main()
