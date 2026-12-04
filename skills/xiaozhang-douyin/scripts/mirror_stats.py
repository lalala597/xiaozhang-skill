#!/usr/bin/env python3
"""算法体检统计：把 collect.py 拉回的本机数据算成客观数字层（适配 douyin-open-cli 1.0.10）。
Adapted from alchaincyf/huashu-douyin-kit (MIT License).

用法：
    python3 mirror_stats.py ME.json [--tz-offsets TZ.json] > STATS.json
"""
import datetime as dt, json, re, sys
from collections import Counter

TAG = re.compile(r"#([^\s#@]{1,20})")
NOISE = {"抖音", "dou上热门", "上热门", "热门", "推荐", "抖音小助手", "我要上热门", "dou+小助手", "fyp"}
TZMAP = None


def tags(items):
    c = Counter()
    for x in items:
        for t in set(TAG.findall((x.get("desc") or "") + " " + (x.get("title") or ""))):
            t = t.strip().lower()
            if t and t not in NOISE:
                c[t] += 1
    return c


def label(x):
    return ((x.get("title") or x.get("desc") or "").split("#")[0].strip().replace("\n", " "))[:30]


def local(sec):
    if not TZMAP:
        return dt.datetime.fromtimestamp(sec)
    u = dt.datetime.fromtimestamp(sec, dt.timezone.utc).replace(tzinfo=None)
    for until, off in TZMAP:
        if u.date() <= dt.date.fromisoformat(until):
            return u + dt.timedelta(hours=off)
    return u + dt.timedelta(hours=TZMAP[-1][1])


def main():
    global TZMAP
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    if "--tz-offsets" in sys.argv:
        TZMAP = json.load(open(sys.argv[sys.argv.index("--tz-offsets") + 1], encoding="utf-8"))
    d = json.load(open(sys.argv[1], encoding="utf-8"))
    me = d.get("me") or {}
    myname = me.get("Nickname") or ""
    w = [x for x in d.get("watched", []) if x.get("when")]
    liked, coll = d.get("liked", []), d.get("collected", [])
    fol = d.get("following", [])
    ts = lambda x: local(x["when"])

    hours = Counter(ts(x).hour for x in w)
    days = Counter(ts(x).date() for x in w)
    wd = Counter(ts(x).weekday() for x in w)
    late = [x for x in w if ts(x).hour < 5]
    authors = Counter(x["author"].get("nickname") or "?" for x in w)
    followed = {f.get("nickname") for f in fol}
    watched_authors = set(authors)
    liked_ids = {x["id"] for x in liked}
    coll_ids = {x["id"] for x in coll}

    tw, tl, tc = tags(w), tags(liked), tags(coll)
    n = max(len(w), 1)
    gap = sorted(((t, c, tl.get(t, 0)) for t, c in tw.items() if c >= 3), key=lambda r: (r[2] / r[1], -r[1]))[:8]

    out = {
        "window_days": d.get("days"),
        "collected_at": d.get("collected_at"),
        "me": {"nickname": myname, "followers": me.get("FollowerCount"), "following": me.get("FollowingCount")},
        "counts": {
            "watched": len(w), "liked": len(liked), "collected": len(coll),
            "comments": len(d.get("comments", [])), "searches": len(d.get("searches", [])), "following": len(fol),
        },
        "per_day": {
            "active_days": len(days),
            "avg": round(len(w) / max(len(days), 1), 1),
            "max_day": [str(k) for k, _ in days.most_common(1)] + [days.most_common(1)[0][1] if days else 0],
        },
        "hours": [hours.get(h, 0) for h in range(24)],
        "peak_hour": hours.most_common(1)[0][0] if hours else None,
        "weekday": [wd.get(i, 0) for i in range(7)],
        "late_night": {
            "count": len(late),
            "samples": [label(x) for x in late[:8]],
            "nights": Counter(ts(x).strftime("%m-%d") for x in late).most_common(),
        },
        "top_authors": authors.most_common(10),
        "self_watch": authors.get(myname, 0),
        "watched_not_followed": [(a, c) for a, c in authors.most_common(30) if a not in followed and a != myname][:6],
        "followed_never_watched": {
            "count": len(followed - watched_authors),
            "ratio": round(len(followed - watched_authors) / max(len(followed), 1), 2),
        },
        "like_rate": round(sum(1 for x in w if x["id"] in liked_ids or x.get("i_liked")) / n, 3),
        "collect_rate": round(sum(1 for x in w if x["id"] in coll_ids or x.get("i_collected")) / n, 3),
        "tags_watched": tw.most_common(15),
        "tags_liked": tl.most_common(10),
        "tags_collected": tc.most_common(10),
        "watched_but_never_liked_tags": [{"tag": t, "watched": c, "liked": l} for t, c, l in gap],
        "most_popular_watched": [
            {"t": label(x), "author": x["author"].get("nickname"), "digg": x.get("digg")}
            for x in sorted(w, key=lambda x: -(x.get("digg") or 0))[:3]
        ],
        "least_popular_watched": [
            {"t": label(x), "author": x["author"].get("nickname"), "digg": x.get("digg")}
            for x in sorted(w, key=lambda x: (x.get("digg") or 0))[:3]
        ],
        "my_comments": [c.get("text") for c in d.get("comments", [])][:10],
        "timezone": "按行程分段" if TZMAP else "本机时区",
        "notes": d.get("notes", []),
        "caveats": [
            "观看、评论为近30天（受页数上限限制时在 notes 标明）；点赞、收藏、关注为历史拉取样本",
            "CLI 1.0.10 已下线搜索历史（history search）接口",
            "话题统计依赖标题里的#标签，未打标签的视频不计入",
            "时段分布受本机或 --tz-offsets 时区设定影响",
            "关注未刷到按昵称比对，对方改过昵称可能出现偏差",
        ],
    }
    print(json.dumps(out, ensure_ascii=False, indent=1, default=str))


if __name__ == "__main__":
    main()
