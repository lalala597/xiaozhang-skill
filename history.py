"""Read local transcripts only after the corresponding switch is supplied."""
from collections import defaultdict
import datetime as dt
import hashlib, json, os, re
from pathlib import Path

def roots(codex, claude):
    if codex:
        base = Path(os.getenv("CODEX_HOME", Path.home()/".codex"))
        for name in ("sessions", "archived_sessions"):
            yield "Codex", base / name
    if claude:
        yield "Claude Code", Path.home()/".claude/projects"

def parse(file, source, tid, lo, hi, include):
    rows=[]
    seq=0
    with file.open("rb") as f:
        for i,line in enumerate(f,1):
            if len(line)>2_000_000: continue
            try:
                item=json.loads(line)
                if not isinstance(item,dict):continue
                if source=='Codex':
                    if item.get('type')!='response_item': continue
                    p=item.get('payload',{})
                    if p.get('type')!='message':continue
                else:
                    if item.get('isMeta') or item.get('isSidechain'):continue
                    p=item.get('message',{})
                role=p.get('role')
                if role not in ('user','assistant') or (role=='assistant' and not include):continue
                at=dt.datetime.fromisoformat(item['timestamp'].replace('Z','+00:00')).astimezone()
                if not lo<=at.date().isoformat()<=hi:continue
                parts=p.get('content',[])
                text=parts if isinstance(parts,str) else '\n'.join(b['text'] for b in parts if b.get('type') in ('input_text','output_text','text'))
                text=text.strip()
                if not text or text.startswith(('<','# AGENTS.md','[Request interrupted','You are Codex')):continue
                if re.search(r'PRIVATE KEY-----|(?:token|password|secret|api[_-]?key)\s*[:=]\s*\S+|sk-[\w-]{18,}|gh[pousr]_\w{24,}',text,re.I):continue
                if role=='user':seq+=1
                row=_message(tid,source,(at,i,role,p.get('phase',''),text,i),seq,0,i)
                row['src']=source+' 对话'
                rows.append(row)
            except (AttributeError,KeyError,TypeError,ValueError):continue
    for r in rows:r['totalUser']=seq
    return rows

def read(sources,route,x):
    wanted=x.get('tid') if route=='thread' else None
    lo,hi='0001-01-01','9999-12-31'
    if route=='recent':
        lo=x.get('start') or (dt.date.today()-dt.timedelta(days=4)).isoformat()
        hi=(dt.date.fromisoformat(lo)+dt.timedelta(days=4)).isoformat()
    if route=='chat-search' and x.get('start'):lo,hi=x['start'],x['end']
    terms=str(x.get('query','')).casefold().split()
    threads={};out=[];miss=0
    for source,root in sources:
        for file in root.rglob('*.jsonl'):
            if file.is_symlink() or file.parent.name=='subagents':continue
            tid=hashlib.sha256((source+file.name).encode()).hexdigest()[:28]
            if wanted and tid!=wanted:continue
            try:
                if dt.date.fromtimestamp(file.stat().st_mtime).isoformat()<lo:continue
                if source=='Codex' and file.name.startswith('rollout-') and file.name[8:18]>hi:continue
                rows=parse(file,source,tid,lo,hi,route!='chat-search' or bool(x.get('includeAi')))
            except OSError:
                miss+=1
                continue
            if not rows:continue
            users=[r for r in rows if r['role']=='user']
            days=day_cards(users)
            title=next((g['title'] for g in days.values()),source)
            for r in rows:r['threadTitle']=title
            meta=dict(tid=tid,title=title,originalTitle=source,days=days,totalUser=len(users),totalAi=len(rows)-len(users),
                      inWindowUser=len(users),firstTime=rows[0]['time'],lastTime=rows[-1]['time'],partial=False,filteredOut=0)
            if route=='thread':return dict(**meta,ok=True,messages=rows if x.get('includeAi') else users,includeAi=bool(x.get('includeAi')))
            threads[tid]=meta
            out.extend(r for r in (users if route=='recent' else rows) if all(t in r['full'].casefold() for t in terms))
    if route=='thread':return dict(ok=False,missing=True,error='未找到本地对话')
    if route=='chat-search':
        out.sort(key=lambda r:r['time'],reverse=True)
        return dict(ok=True,items=out[:300],total=len(out),miss=miss,truncated=len(out)>300)
    return dict(utterances=out,threads=threads,miss=miss)

def _message(tid,title,m,seq,total,turn):
    ts,line,role,phase,text,original=m
    user=role=='user'
    key='u'+hashlib.sha256(f'{tid}:{line}:{role}'.encode()).hexdigest()[:18]
    return dict(id=key,time=ts.strftime('%Y-%m-%d %H:%M'),by='我' if user else 'AI 原答',
                role=role,phase=phase,tid=tid,line=line,sourceLine=original,process=user and _step(text),seq=seq if user else None,
                turnSeq=turn,totalUser=total,threadTitle=title,full=text[:40000 if user else 20000],
                src='Codex 对话' if user else 'Codex 原答')

# Extract only verbatim passages. A weak match stays visible. No model or background tasks.
_STEP=re.compile(r'^(?:继续|然后呢|现在呢|可以了?|好的?|是的|对|嗯+|搞定了?|打开了(?:已经)?|OK|再来一次|重试|收到|执行|开始吧|看一下|再试试)[\s，,。.!?？!！～]*$',re.I)
_TASK=re.compile(r'安装|更新|部署|配置|重启|重试|修复|查一下|不能|不了|不行|不小心|点到|卡住|没反应|调试|审查一下|看一下|打开|下载|卸载|升级|调试|构建|改一下|检查|接上|连上|测试|运行|报错|恢复|执行|卡死|超时|失败|故障|断网|检测|再试|bug|error\b',re.I)
_TOOL=re.compile(r'软件|设备|平板|电脑|手机|切换|网页|浏览器|插件|版本|网络|登录|账号|连接|连上|同步|脚本|工程|安装包|设置|模型|接口|进程|服务|环境|后台|无响应|报错|崩溃|卡死|断网|开机|延迟|屏幕|客户端|apk\b|app\b|adb\b|wifi|usb|tailscale|token|api\b|skill\b',re.I)
_THOUGHT=re.compile(r'我发现|我认为|我的感受|我意识到|我去想|令我|我在想|为什么|意味着|反过来|真正|我想表达|我好奇|启发|感悟|我相信|我害怕|道理|人生|成就|焦虑|我愿意|我的观点|如果我们')
_LEAD=re.compile(r'^(?:嗯+|好的?|所以|然后|那个|其实|就是|你看(?!到)|比如说?|那|可是|但是|我觉得|我认为|我想说的是|你会发现|我发现)[，, ]*')
_GENERIC=re.compile(r'^(?:我有(?:个|一个)问题|我想问|我看到一|我刚刚|我们来|我给你|我跟你|上面是|我需要你|你看一下|能不能|帮我|你先|你直接|你现在|你也能|下面是|这[个件]事|有一个|上一[个次]|我不知道你|你能看到|我现在|你可以|关于这|我们再|好的|对吧|是这样|第[一二三]|我准备|我刚才|今天我|你应该|你要|你能不能|你把|请你|这里面|我看到|我前面|先把|我之前|#|/|https?://|<)',re.I)

def _step(text):
    if _STEP.fullmatch(text):return True
    if re.fullmatch(r'.{0,10}(?:修复|重试|重启|装上|安装|重新跑|升级|检查|继续|更新|运行)(?:一下|吧|啊|了|没|了吗|好了吗|就行)?[。？?！! ]*',text):return True
    if re.fullmatch(r'审查一下[，, 。]*.{0,10}',text):return True
    if len(text)>160 or re.search('我发现|我在想|感受|反过来|真正|我想表达|观点|意义|其实我',text):return False
    return bool(_TASK.search(text) and _TOOL.search(text)) or bool(re.search(r'点到屏幕|它老会切换|不小心点到|老是报错|没连上|登录不进|找不到版本号',text))

def _focus(rows):
    material=[m for m in rows if not m['process']]
    choices=[];quotes=[]
    for m in (material or rows):
        text=m['full'].split('## My request for Codex:')[-1].strip()
        for i,match in enumerate(re.finditer(r'[^。！？!?\n]+[。！？!?]?',text)):
            sent=match[0].strip()
            if len(sent)<4 or 'file://' in sent or '/Users/' in sent or 'http' in sent or sent.startswith(('#','<')):continue
            if _step(sent) and material:continue
            is_task=bool(_TASK.search(sent) and _TOOL.search(sent))
            if 12<=len(sent)<=66:
                points=(3 if _THOUGHT.search(sent) else 0)+(4 if re.search('但|却|反而|居然|而是|其实|原来',sent) else 0)
                points+=2 if sent.startswith(('我','如果','当','为什么','你会发现')) else 0
                points+=2 if 18<=len(sent)<=40 else 0
                if re.search(r'我.{1,15}[，,]但.{1,19}(却|居然|不是|反而)',sent):points+=4
                if sent.startswith(('但','然后','所以','因为')):points-=2
                if len(sent)>48:points-=3
                if sent.count('我')>=2 and re.search('但|却|反而|原来|居然',sent):points+=3
                if sent.endswith(('的','我','一','就','问题','就是')):points-=2
                points-=5 if _GENERIC.match(sent) or is_task else 0
                quotes.append((points,sent,m['line']))
            for piece in re.split('[，,；;：:。！？!?]',sent):
                piece=piece.strip()
                if not 5<=len(piece)<=66:continue
                trimmed=_LEAD.sub('',piece).strip()
                if len(trimmed)>=6 and not trimmed.startswith(('到','一下','是不是')):piece=trimmed
                piece=re.sub(r'^\d+\\?[.]\s*','',piece)
                if piece.startswith('你看到我') and len(piece)>12:piece=piece[3:]
                if '://' in piece or piece.count('/')>1:continue
                score=(4 if 7<=len(piece)<=17 else 1 if len(piece)<=22 else -1)
                if i<2:score+=2
                if re.search('为什么|如何|怎样|到底|凭什么|能不能|意味着|是什么|怎么才能',piece):score+=5
                if _THOUGHT.search(piece):score+=2
                if re.search('我|你|他|它|这|那',piece[:1]) and len(piece)<9:score-=2
                if re.match('问.{0,3}(?:如何|为什么|怎样|怎么)',piece):score+=4
                if is_task or _GENERIC.match(piece):score-=6
                if piece.endswith(('这个','一些','就是','那个','东西','了吧','对吧','什么的','一下','的话')):score-=3
                choices.append((score,piece,m['line']))
    lead=(material or rows)[0]
    _,title,line=max(choices,key=lambda x:x[0],default=(0,lead['full'][:17],lead['line']))
    if len(title)>18:title=title[:17]+'…'
    q=next((x for x in sorted(quotes,key=lambda x:-x[0]) if x[0]>=2 and title.rstrip('…') not in x[1]),None)
    draft=any(re.search('我自己写的|我的草稿|我的原文|我写的(这|一|文)|这是我的初稿',m['full']) for m in material)
    return dict(title=title,quote=q[1] if q else '',line=q[2] if q else line,process=not bool(material),draft=draft)

def day_cards(rows):
    grouped=defaultdict(list)
    for m in rows:grouped[m['time'][:10]].append(m)
    return {day:_focus(group) for day,group in grouped.items()}

