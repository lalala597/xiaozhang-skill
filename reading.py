"""Manual RSS/Atom updates and local text clippings, grouped by author."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date,datetime
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
import json,hashlib,re,threading,urllib.request,xml.etree.ElementTree as ET
from urllib.parse import urlsplit

DEFAULT=[
 ['陶哲轩','博客','https://terrytao.wordpress.com/feed/','authors'],
 ['Dan Koe','Newsletter','https://letters.thedankoe.com/feed','authors'],
 ['山姆·奥特曼','博客','https://blog.samaltman.com/posts.atom','authors'],
 ['纳瓦尔','访谈和文章','https://nav.al/feed','authors'],
 ['OpenAI','研究','https://openai.com/news/rss.xml','world']]
lock=threading.Lock()
def key(s):return hashlib.sha256(s.encode()).hexdigest()[:20]
class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts=[]
    def handle_starttag(self,tag,attrs):
        if tag in ('br','p','li','div','h2','blockquote'):self.parts.append('\n')
    def handle_data(self,s):self.parts.append(s)
def plain(s):
    t=Text();t.feed(s)
    return '\n'.join(x.strip() for x in ''.join(t.parts).splitlines() if x.strip())
def doc(author,kind,title,body,day,group,url=''):
    return dict(id='w'+key(author+kind+(url or title)),version=key(title+body),author=author,kind=kind,
                title=title,day=day,group=group,url=url,blocks=[dict(by=author,text=x.strip()) for x in body.splitlines() if x.strip()])
def fetch(src):
    a,k,url,g=src
    try:
        if urlsplit(url).scheme!='https':return []
        req=urllib.request.Request(url,headers={'User-Agent':'XiaozhangStudio/1.0 RSS'})
        with urllib.request.urlopen(req,timeout=10) as r:
            xml=r.read(4_000_000)
        if b'<!ENTITY' in xml.upper():return []
        out=[]
        for e in ET.fromstring(xml).iter():
            if e.tag.split('}')[-1] not in ('entry','item'):continue
            fields={c.tag.split('}')[-1]:(c.text or c.get('href','')).strip() for c in e}
            title=plain(fields.get('title',''))
            if not title:continue
            url=fields.get('link','')
            if urlsplit(url).scheme not in ('http','https'):url=''
            body=plain(max([fields.get(x,'') for x in ('encoded','content','description','summary')],key=len))[:60000]
            day=fields.get('published') or fields.get('updated') or fields.get('pubDate','')
            try:day=parsedate_to_datetime(day).date().isoformat()
            except (TypeError,ValueError,OverflowError):day=day[:10] if re.match(r'^\d{4}-',day) else ''
            out.append(doc(a,k,title,body,day,g,url))
            if len(out)>=8:break
        return out
    except Exception:return []
def read(root,x):
    with lock:
        base=root/'reading'
        base.mkdir(exist_ok=True)
        feeds=root/'feeds.json'
        if not feeds.exists():feeds.write_text(json.dumps(DEFAULT,ensure_ascii=False,indent=2),encoding='utf8')
        sources=json.loads(feeds.read_text(encoding='utf8'))
        state=base/'index.json'
        d=json.loads(state.read_text(encoding='utf8')) if state.exists() else dict(items={},off=[],recent=[])
        def save():
            tmp=state.with_suffix('.tmp')
            tmp.write_text(json.dumps(d,ensure_ascii=False),encoding='utf8')
            tmp.replace(state)
        def remember(v):
            meta={k:m for k,m in v.items() if k!='blocks'}
            d['items'][v['id']]=meta
            f=base/(v['id']+'-'+v['version']+'.json')
            if not f.exists():f.write_text(json.dumps(v,ensure_ascii=False),encoding='utf8')
        if x.get('id'):
            ident=x['id'];ver=x.get('version') or d['items'][ident]['version']
            if not re.fullmatch('w[a-f0-9]{20}-[a-f0-9]{20}',ident+'-'+ver):raise ValueError()
            v=json.loads((base/(ident+'-'+ver+'.json')).read_text(encoding='utf8'))
            d['recent']=([ident]+[i for i in d['recent'] if i!=ident])[:30];save()
            return v
        def label(src):return ' · '.join(src[:2])
        note=''
        if x.get('op')=='toggle':
            off=set(d['off'])
            (off.discard if x.get('enabled') else off.add)(x['name'])
            d['off']=list(off)
        if x.get('op')=='refresh':
            srcs=[s for s in sources if label(s) not in d['off'] and s[3]==x.get('group','authors')]
            with ThreadPoolExecutor(max_workers=4) as pool:
                batches=list(pool.map(fetch,srcs))
            for batch in batches:
                for v in batch:remember(v)
            note='读取成功 %d / %d 个来源，保留此前读本'%(sum(bool(b) for b in batches),len(srcs))
            d['updated']=datetime.now().isoformat()
        folder=root/'clippings'
        folder.mkdir(exist_ok=True)
        for p in folder.glob('*/*.txt'):
            if p.is_symlink() or p.parent.is_symlink() or p.stat().st_size>500000:continue
            title,_,body=p.read_text(encoding='utf-8-sig',errors='replace').partition('\n')
            if title:remember(doc(p.parent.name,p.stem,title,body,date.fromtimestamp(p.stat().st_mtime).isoformat(),'authors'))
        save()
        rows=[v for v in d['items'].values() if v['author']+' · '+v['kind'] not in d['off']]
        if not rows and not note:note='点右上角刷新，读取你开启的订阅。'
        return dict(items=sorted(rows,key=lambda i:i['day'],reverse=True),note=note,topics={},updated=d.get('updated'),
                    recent=[d['items'][i] for i in d['recent']],sources=[dict(name=label(s),section=s[3],enabled=label(s) not in d['off']) for s in sources])

