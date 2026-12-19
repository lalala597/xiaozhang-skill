"""Xiaozhang Studio. No cloud account or network listener by default."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import argparse,datetime,ipaddress,json,os,secrets,ssl,subprocess,threading,webbrowser
import canvas_api,history,reading

ROOT=Path(__file__).resolve().parent
DATA=Path(os.getenv("STUDIO_DATA",Path.home()/".xiaozhang-studio")).resolve()
DB=DATA/'canvas.db'
FILES={'/':'index.html',**{'/'+s:s for s in ('index.html','style.css','desk.js','ink.js','board.js','board.css')}}
LOCAL='127.0.0.1:19385'
lock=threading.Lock()
def book(x=None):
    with lock:
        file=DATA/'book.json'
        d=json.loads(file.read_text(encoding='utf8')) if file.exists() else dict(rev=0,data=dict(docs=[],plans=[],links={},picks=[],extra={}))
        if x is None:
            return dict(today=datetime.date.today().isoformat(),grid=[[],[],[],[]],cards={},**d)
        if d['rev']!=x['rev']:return dict(conflict=True)
        if not isinstance(x['data'],dict):raise ValueError()
        dest=file.with_suffix('.tmp')
        dest.write_text(json.dumps(dict(rev=d['rev']+1,data=x['data']),ensure_ascii=False),encoding='utf8')
        dest.replace(file)
        return dict(rev=d['rev']+1)

def api(route,x):
    if route=='open':return book()
    if route=='save':return book(x)
    if route=='canvas':return canvas_api.read_space(DB,x)
    if route=='canvas-save':return canvas_api.write_space(DB,x)
    if route=='canvas-history':return dict(ok=True,ops=canvas_api.get_board_ops(DB,x.get('boardId','main'),60))
    if route=='canvas-presence':return dict(ok=True)
    if route in ('thread','recent','chat-search'):return history.read(SOURCES,route,x)
    if route=='reading':return reading.read(DATA,x)
    raise NotImplementedError()

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,d,status=200,mime='application/json'):
        if not isinstance(d,bytes):d=json.dumps(d,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(d)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
        self.end_headers()
        self.wfile.write(d)
    def do_GET(self):
        f=FILES.get(urlsplit(self.path).path)
        if self.server.remote or self.headers.get('Host')!=LOCAL or not f:
            return self.reply({},404)
        typ={'js':'text/javascript','css':'text/css','html':'text/html'}[f.split('.')[-1]]
        self.reply((ROOT/f).read_bytes(),mime=typ)
    def do_POST(self):
        if self.server.remote:
            ok=secrets.compare_digest(self.headers.get('Authorization','').encode(),self.server.auth)
        else:
            ok=(self.headers.get('Host')==LOCAL and self.headers.get('Origin') in (None,'http://'+LOCAL)
                and self.headers.get('X-Studio')=='1')
        if not ok or self.headers.get_content_type()!='application/json':return self.reply({},403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=25_000_000:raise ValueError()
            x=json.loads(self.rfile.read(n))
            if not isinstance(x,dict):raise ValueError()
            d=api(self.path[1:],x)
        except NotImplementedError:return self.reply(dict(error='此功能需要另行配置个人服务。'),400)
        except Exception as e:
            print('请求未完成',type(e).__name__,flush=True)
            return self.reply(dict(error='操作未完成，请检查文件或重试。'),400)
        self.reply(d)

def share(ip):
    # Explicit pairing, short address allowlist, self-signed TLS trusted by the paired app.
    addr=ipaddress.IPv4Address(ip)
    if not any(addr in ipaddress.ip_network(net) for net in ['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','100.64.0.0/10']):
        raise ValueError('请选择本机的局域网或个人组网 IPv4 地址')
    sec=DATA/'private'
    sec.mkdir(mode=0o700,exist_ok=True)
    cert=sec/'cert.pem';key=sec/'key.pem';file=sec/'pair.json'
    if not file.exists():
        conf=sec/'tls.cnf'
        conf.write_text('[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=Studio\n[ext]\nsubjectAltName=IP:'+ip+'\nbasicConstraints=CA:false\nextendedKeyUsage=serverAuth\n',encoding='ascii')
        subprocess.run(['openssl','req','-new','-x509','-newkey','rsa:3072','-sha256','-days','730','-nodes',
                        '-config',str(conf),'-keyout',str(key),'-out',str(cert)],check=True,stderr=subprocess.DEVNULL)
        file.write_text(json.dumps(dict(format='xiaozhang-pair-v1',ip=ip,cert=cert.read_text(),token=secrets.token_hex(32))),encoding='utf8')
    pair=json.loads(file.read_text(encoding='utf8'))
    if pair['ip']!=ip:raise ValueError('配对地址已更改。请备份画板后重新配对。')
    http=ThreadingHTTPServer((ip,19386),Handler)
    http.remote=True
    http.auth=('Bearer '+pair['token']).encode()
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert,key)
    http.socket=ctx.wrap_socket(http.socket,server_side=True)
    threading.Thread(target=http.serve_forever,daemon=True).start()
    print('仅将以下文件传给自己的平板，切勿公开',file,flush=True)
    return http

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--codex',action='store_true')
    parser.add_argument('--claude',action='store_true')
    parser.add_argument('--share',metavar='PRIVATE_IP')
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    os.umask(0o077)
    DATA.mkdir(parents=True,exist_ok=True,mode=0o700)
    (DATA/'clippings').mkdir(exist_ok=True)
    SOURCES=list(history.roots(args.codex,args.claude))
    http=ThreadingHTTPServer(('127.0.0.1',19385),Handler)
    http.remote=False
    if args.share:share(args.share)
    print('http://'+LOCAL+'   关闭服务请按 Ctrl+C',flush=True)
    if not args.no_browser:webbrowser.open('http://'+LOCAL)
    try:http.serve_forever()
    except KeyboardInterrupt:pass
    finally:http.server_close()

