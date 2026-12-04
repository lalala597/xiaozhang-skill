#!/usr/bin/env python3
"""爆款解剖原料抓取：元数据 + 四项互动 + 完整文稿（含去URL字数统计）+ 高赞评论（只读）。
Adapted from alchaincyf/huashu-douyin-kit (MIT License).

用法：
    python3 breakdown.py '<链接或分享文案或纯数字ID>' [--comments 80] > BD.json
"""
import json, re, subprocess, sys, urllib.request, urllib.error
from collect import BIN, call


def resolve(s):
    s = s.strip()
    if re.fullmatch(r"\d{15,20}", s):
        return s
    m = re.search(r"https?://[^\s，。]+", s)
    url = m.group(0) if m else s
    for pat in (r"/(?:video|note|share/video|share/note)/(\d{15,20})", r"modal_id=(\d{15,20})", r"item_ids?=(\d{15,20})"):
        if (mm := re.search(pat, url)):
            return mm.group(1)
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "Mozilla/5.0"})

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None

    opener = urllib.request.build_opener(NoRedirect)
    try:
        opener.open(req, timeout=15)
    except urllib.error.HTTPError as e:
        loc = e.headers.get("Location", "")
        for pat in (r"/(?:video|note)/(\d{15,20})", r"modal_id=(\d{15,20})"):
            if (mm := re.search(pat, loc)):
                return mm.group(1)
    raise SystemExit(f"认不出作品ID：{s[:80]}")


def strip_urls(text):
    return re.sub(r"https?://\S+", "", text or "").strip()


def ratio(a, b):
    return round((a or 0) / b, 4) if b else None


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    vid = resolve(sys.argv[1])
    n = int(sys.argv[sys.argv.index("--comments") + 1]) if "--comments" in sys.argv else 80
    g = call("video", "get", "--video-id", vid)
    info = (g.get("VideoInfo") or {}).get(vid, {}).get("ItemInfo", {})
    if not info:
        raise SystemExit(f"作品不存在或不可访问：{vid} {g.get('NotExistVideos')}")
    b, st = info.get("BaseInfo", {}), info.get("StatisticsInfo", {})
    author_nick = ""
    related = (g.get("VideoInfo") or {}).get(vid, {}).get("RelatedUserInfo") or {}
    for u in related.values():
        author_nick = (u.get("BaseInfo") or u).get("Nickname") or ""
        if author_nick:
            break

    try:
        text = call("video", "text", "--video-id", vid).get("high_quality_text", "") or ""
    except RuntimeError as e:
        text = ""
        print(f"[文稿] {e}", file=sys.stderr)
    if not text.strip():
        print(f"[注意] {vid} 没有文稿：平台仅对约八成公开视频生成文稿，CLI 不提供原视频下载，只能按标题/简介/评论推测", file=sys.stderr)

    comments, token = [], "0"
    while len(comments) < n:
        r = subprocess.run(
            [BIN, "comment", "list", "--video-id", vid, "--page-size", "50", "--page-token", token],
            capture_output=True, text=True, timeout=120,
        )
        try:
            d = json.loads(r.stdout or "{}").get("data", {})
        except Exception:
            break
        body = d.get("result") or {}
        body = body.get("data", body) if isinstance(body, dict) else {}
        if not body.get("comments"):
            for h in d.get("http_responses") or []:
                bb = h.get("body") or {}
                if isinstance(bb, dict) and bb.get("data", {}).get("comments"):
                    body = bb["data"]
        cs = body.get("comments") or []
        comments += [
            {"text": c.get("text"), "digg": c.get("digg_count"), "replies": c.get("reply_comment_total"), "time": c.get("create_time")}
            for c in cs
        ]
        if not body.get("has_more") or not cs:
            break
        token = str(body.get("cursor"))

    comments.sort(key=lambda c: -(c["digg"] or 0))
    digg = st.get("DiggCountI64") or 0
    coll = st.get("CollectCount") or 0
    comm = st.get("CommentCountI64") or 0
    share = st.get("ShareCountI64") or 0
    clean_text = strip_urls(text)

    out = {
        "id": vid,
        "author": author_nick,
        "title": b.get("ItemTitle") or "",
        "desc": b.get("Desc") or "",
        "create_time": b.get("CreateTime"),
        "duration_s": round((b.get("Duration") or 0) / 1000) if b.get("Duration") else None,
        "stats": {"digg": digg, "comment": comm, "share": share, "collect": coll},
        "ratios": {
            "collect_per_digg": ratio(coll, digg),
            "comment_per_digg": ratio(comm, digg),
            "share_per_digg": ratio(share, digg),
        },
        "url": (info.get("ShareInfo") or {}).get("Url") or f"https://www.douyin.com/video/{vid}",
        "transcript": text,
        "clean_transcript_chars": len(clean_text),
        "transcript_status": "ok" if text.strip() else "missing: 平台未生成文稿，严禁假装读过，只能基于标题、简介和评论推测",
        "comments_sampled": len(comments),
        "top_comments": comments[:40],
    }
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
