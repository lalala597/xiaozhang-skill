#!/usr/bin/env python3
"""把当前授权抖音账号的「自我数据」一次拉全，存成一个本地 JSON（只读，已适配 douyin-open-cli 1.0.10）。
Adapted from alchaincyf/huashu-douyin-kit (MIT License).

用法：
    python3 collect.py OUT.json [--days 30] [--max-pages 10]
"""
import json, os, shutil, subprocess, sys, time

BIN = shutil.which("douyin-open-cli") or os.path.expanduser("~/.local/bin/douyin-open-cli")


def call(*args, retries=1):
    last_err = None
    for attempt in range(retries + 1):
        p = subprocess.run([BIN, *args], capture_output=True, text=True, timeout=180)
        try:
            d = json.loads(p.stdout)
        except Exception:
            last_err = RuntimeError(f"{args[:2]} 输出不是 JSON：{p.stdout[:200]} {p.stderr[-200:]}")
            continue
        if d.get("ok"):
            data = d.get("data") or {}
            return data.get("data", data) if isinstance(data.get("data"), dict) else data
        err = d.get("error") or {}
        last_err = RuntimeError(f"{args[:2]} 失败：{err.get('code')} {str(err.get('message'))[:200]}")
        if err.get("code") == "REQUEST_TIMEOUT" and attempt < retries:
            time.sleep(0.8)
            continue
        break
    raise last_err


def item(it, when=None):
    """提取作品列表单条分析字段。"""
    info = it.get("ItemInfo", it)
    b = info.get("BaseInfo", {})
    st = info.get("StatisticsInfo", {})
    author = {}
    for u in (it.get("RelatedUserInfo") or {}).values():
        ub = u.get("BaseInfo", u)
        author = {"nickname": ub.get("Nickname"), "open_id": ub.get("OpenUserId") or ub.get("OpenUid")}
        break
    return {
        "id": str(b.get("Id")),
        "title": b.get("ItemTitle") or "",
        "desc": b.get("Desc") or "",
        "create_time": b.get("CreateTime"),
        "author": author,
        "digg": st.get("DiggCountI64"),
        "comment": st.get("CommentCountI64"),
        "share": st.get("ShareCountI64"),
        "collect": st.get("CollectCount"),
        "i_liked": (info.get("StatusInfo") or {}).get("IsUserDigged"),
        "i_collected": (info.get("MarkerInfo") or {}).get("IsCollected"),
        "url": (info.get("ShareInfo") or {}).get("Url"),
        "when": when,
    }


def timeline(cmd, list_key, time_key, unit, max_pages=10, notes=None):
    """按 Cursor→--max-time 串行翻页；单页超时重跑一次后若仍失败则保留已拉页数继续。"""
    out, cur = [], None
    for page in range(max_pages):
        args = [*cmd, "--count", "30"] + (["--max-time", str(cur)] if cur else [])
        try:
            d = call(*args, retries=1)
        except RuntimeError as e:
            if notes is not None:
                notes.append(f"{' '.join(cmd)} 第 {page + 1} 页截断（已保留前 {len(out)} 条）：{str(e)[:100]}")
            break
        tmap = d.get(time_key) or {}
        for it in d.get(list_key) or []:
            iid = str((it.get("ItemInfo") or {}).get("BaseInfo", {}).get("Id"))
            t = tmap.get(iid)
            out.append(item(it, t / unit if t else None))
        cur = d.get("Cursor")
        if not d.get("HasMore") or not cur:
            break
    return out


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    out_path = args[0]
    days = int(args[args.index("--days") + 1]) if "--days" in args else 30
    max_pages = int(args[args.index("--max-pages") + 1]) if "--max-pages" in args else 10
    now = int(time.time())
    notes = ["douyin-open-cli 1.0.10 已下线搜索历史接口（history search），搜索记录置空"]
    data = {"collected_at": now, "days": days, "notes": notes}

    p = call("user", "profile").get("UserInfo", {})
    data["me"] = {
        k: p.get(k)
        for k in ["Nickname", "Signature", "FollowerCount", "FollowingCount", "AwemeCount", "TotalFavorited", "Province", "City"]
    }

    data["watched"] = timeline(["history", "video"], "AwemeList", "ItemDateMap", 1000, max_pages=max_pages, notes=notes)
    data["liked"] = timeline(["user", "likes"], "AwemeList", "ItemTimeMap", 1000, max_pages=max_pages, notes=notes)
    data["collected"] = timeline(["user", "favorites"], "Items", "ItemTimeMap", 1_000_000, max_pages=max_pages, notes=notes)

    try:
        c = call("history", "comment", "--start-time", str(now - days * 86400), "--end-time", str(now))
        data["comments"] = [
            {"text": x.get("text"), "time": x.get("create_time"), "aweme_id": str(x.get("aweme_id")), "digg": x.get("digg_count")}
            for x in c.get("comments") or []
        ]
    except RuntimeError as e:
        data["comments"] = []
        notes.append(f"history comment 读取跳过：{str(e)[:100]}")

    data["searches"] = []

    fol, cur = [], 0
    for page in range(max_pages):
        try:
            d = call("user", "following", "--count", "30", *(["--max-time", str(cur)] if cur else []))
        except RuntimeError as e:
            notes.append(f"user following 第 {page + 1} 页截断：{str(e)[:100]}")
            break
        for u, ct in zip(d.get("Users") or [], d.get("CreateTimeList") or []):
            ub = (u.get("UserInfo") or u).get("BaseInfo", u.get("UserInfo") or u)
            fol.append({
                "nickname": ub.get("Nickname"),
                "open_id": ub.get("OpenId") or ub.get("OpenUserId") or ub.get("OpenUid"),
                "followed_at": ct,
            })
        cur = d.get("Cursor")
        if not d.get("HasMore") or not cur:
            break
    data["following"] = fol

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(json.dumps({k: len(v) for k, v in data.items() if isinstance(v, list)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
