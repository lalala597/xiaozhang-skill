import datetime as dt,hashlib,json,re,sqlite3,threading,time,uuid
from pathlib import Path
_db_lock=threading.Lock()
ID_RE=re.compile(r'^[a-z0-9_-]{1,40}$')
def uid(s):
 return hashlib.sha256(s.encode()).hexdigest()[:18]
def _clean_id(val):
 if val is None or val=='':return 'main'
 if not isinstance(val,str) or not ID_RE.match(val):raise ValueError('invalid board id')
 return val
def _clean_title(val,fallback='新画布'):
 t=re.sub(r'\s+',' ',str(val or '')).strip()[:40]
 return t if t else fallback
def _open_db(dbfile):
 db=sqlite3.connect(str(dbfile),timeout=10,isolation_level=None)
 db.execute('PRAGMA busy_timeout=10000')
 try:
  mode=db.execute('PRAGMA journal_mode').fetchone()
  if not mode or str(mode[0]).lower()!='wal':db.execute('PRAGMA journal_mode=WAL')
 except sqlite3.OperationalError:pass
 return db
def _ensure_schema(db):
 db.execute('create table if not exists mapbook(id integer primary key, updated real, doc text)')
 db.execute('create table if not exists boards(id TEXT PRIMARY KEY, title TEXT NOT NULL, created REAL NOT NULL, updated REAL NOT NULL, rev INTEGER NOT NULL DEFAULT 0, nodes_count INTEGER NOT NULL DEFAULT 0, strokes_count INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0)')
 db.execute('create table if not exists board_revs(board_id TEXT NOT NULL, rev INTEGER NOT NULL, updated REAL NOT NULL, doc TEXT NOT NULL, PRIMARY KEY (board_id, rev))')
 db.execute('create table if not exists board_ops(op_id TEXT PRIMARY KEY, board_id TEXT NOT NULL, ts REAL NOT NULL, rev_before INTEGER, rev_after INTEGER, actor_agent TEXT NOT NULL, actor_device TEXT NOT NULL, actor_entry TEXT NOT NULL, actor_session TEXT NOT NULL, summary TEXT NOT NULL, actions_json TEXT NOT NULL, changes_json TEXT NOT NULL, inverse_json TEXT NOT NULL, undone_by TEXT, undone_at REAL)')
 db.execute('create index if not exists idx_board_ops_board_ts on board_ops(board_id, ts desc)')
 if db.execute('SELECT 1 FROM boards LIMIT 1').fetchone():return
 db.execute('BEGIN IMMEDIATE')
 try:
  if not db.execute('SELECT 1 FROM boards LIMIT 1').fetchone():
   rec=db.execute('SELECT id, updated, doc FROM mapbook ORDER BY id DESC LIMIT 1').fetchone()
   if rec:
    rev=int(rec[0])
    updated=float(rec[1] if rec[1] is not None else time.time())
    doc=rec[2]
    try:
     d=json.loads(doc)
     nc=len(d.get('nodes',[])) if isinstance(d.get('nodes'),list) else 0
     sc=len(d.get('strokes',[])) if isinstance(d.get('strokes'),list) else 0
    except Exception:nc,sc=0,0
    db.execute('INSERT INTO boards(id, title, created, updated, rev, nodes_count, strokes_count, deleted) VALUES(?,?,?,?,?,?,?,0)',('main','默认画板',updated,updated,rev,nc,sc))
    db.execute('INSERT OR REPLACE INTO board_revs(board_id, rev, updated, doc) VALUES(?,?,?,?)',('main',rev,updated,doc))
   else:
    now=time.time()
    db.execute('INSERT INTO boards(id, title, created, updated, rev, nodes_count, strokes_count, deleted) VALUES(?,?,?,?,0,0,0,0)',('main','默认画板',now,now))
  db.execute('COMMIT')
 except Exception:
  try:db.execute('ROLLBACK')
  except sqlite3.Error:pass
  raise
def _list_boards(db):
 rows=db.execute('SELECT id, title, created, updated, rev, nodes_count, strokes_count FROM boards WHERE deleted=0 ORDER BY updated DESC, created DESC, id ASC').fetchall()
 return [dict(id=r[0],title=r[1],created=r[2],updated=r[3],rev=r[4],nodes=r[5],strokes=r[6]) for r in rows]
def _list_deleted(db):
 return [r[0] for r in db.execute('SELECT id FROM boards WHERE deleted=1').fetchall()]
def _valid_board(b):
 if not isinstance(b,dict) or not all(isinstance(b.get(k),list) for k in ('nodes','edges','strokes')):raise ValueError('invalid board')
def read_space(dbfile,x=None):
 x=x if isinstance(x,dict) else {}
 bid=_clean_id(x.get('id'))
 with _db_lock:
  db=_open_db(dbfile)
  try:
   _ensure_schema(db)
   row=db.execute('SELECT id, title, rev, deleted FROM boards WHERE id=?',(bid,)).fetchone()
   boards=_list_boards(db)
   deleted_ids=_list_deleted(db)
   if not row:
    res=dict(id=bid,missing=True,boards=boards,deletedIds=deleted_ids)
   elif row[3]==1:
    res=dict(id=bid,deleted=True,boards=boards,deletedIds=deleted_ids)
   else:
    rev=row[2]
    rec=db.execute('SELECT doc FROM board_revs WHERE board_id=? AND rev=?',(bid,rev)).fetchone() if rev>0 else None
    board=json.loads(rec[0]) if rec else None
    res=dict(id=bid,title=row[1],rev=rev,board=board,boards=boards,deletedIds=deleted_ids)
  finally:
   db.close()
 res.update(catalog())
 return res
def _op_to_dict(r):
 return dict(opId=r[0],boardId=r[1],ts=r[2],revBefore=r[3],revAfter=r[4],actor=dict(agent=r[5],device=r[6],entry=r[7],sessionId=r[8]),summary=r[9],actions=json.loads(r[10]),changes=json.loads(r[11]),inverse=json.loads(r[12]),undoneBy=r[13],undoneAt=r[14])
def insert_ops(db,ops,allowed_device=None,allowed_agents=None):
 if not isinstance(ops,list):return
 undos=[]
 for op in ops:
  if not isinstance(op,dict):continue
  op_id=str(op.get('opId') or '').strip()[:80]
  if not op_id:continue
  try:bid=_clean_id(op.get('boardId') or 'main')
  except ValueError:continue
  ts=float(op.get('ts') or time.time())
  actor=op.get('actor') if isinstance(op.get('actor'),dict) else {}
  agent=str(actor.get('agent') or 'user')[:40]
  if allowed_agents and agent not in allowed_agents:agent=allowed_agents[0]
  device=allowed_device or str(actor.get('device') or 'unknown')[:40]
  entry=str(actor.get('entry') or 'tablet')[:40]
  session=str(actor.get('sessionId') or actor.get('session') or '')[:80]
  summary=str(op.get('summary') or '')[:200]
  rev_b=op.get('revBefore')
  rev_a=op.get('revAfter')
  inserted=db.execute('INSERT OR IGNORE INTO board_ops(op_id,board_id,ts,rev_before,rev_after,actor_agent,actor_device,actor_entry,actor_session,summary,actions_json,changes_json,inverse_json,undone_by,undone_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)',(op_id,bid,ts,rev_b,rev_a,agent,device,entry,session,summary,json.dumps(op.get('actions') or [],ensure_ascii=False),json.dumps(op.get('changes') or {},ensure_ascii=False),json.dumps(op.get('inverse') or [],ensure_ascii=False)))
  undo_of=str(op.get('undoOf') or '').strip()[:80]
  if inserted.rowcount and undo_of and undo_of!=op_id:
   undos.append((op_id,ts,undo_of,bid))
 # Offline batches are newest first. Link each undo after its target has been inserted.
 if undos:
  db.executemany('UPDATE board_ops SET undone_by=?, undone_at=? WHERE op_id=? AND board_id=? AND undone_by IS NULL',undos)
def get_board_ops(dbfile,board_id='main',limit=40):
 bid=_clean_id(board_id)
 lim=max(1,min(200,int(limit or 40)))
 with _db_lock:
  db=_open_db(dbfile)
  try:
   _ensure_schema(db)
   rows=db.execute('SELECT op_id,board_id,ts,rev_before,rev_after,actor_agent,actor_device,actor_entry,actor_session,summary,actions_json,changes_json,inverse_json,undone_by,undone_at FROM board_ops WHERE board_id=? ORDER BY ts DESC, rowid DESC LIMIT ?',(bid,lim)).fetchall()
   return [_op_to_dict(r) for r in rows]
  finally:
   db.close()
def find_op(dbfile,op_id):
 oid=str(op_id or '').strip()[:80]
 if not oid:return None
 with _db_lock:
  db=_open_db(dbfile)
  try:
   _ensure_schema(db)
   r=db.execute('SELECT op_id,board_id,ts,rev_before,rev_after,actor_agent,actor_device,actor_entry,actor_session,summary,actions_json,changes_json,inverse_json,undone_by,undone_at FROM board_ops WHERE op_id=?',(oid,)).fetchone()
   return _op_to_dict(r) if r else None
  finally:
   db.close()
def _write_tx(db,x,now):
 op=x.get('op','save')
 if op=='save':
  bid=_clean_id(x.get('id'))
  b=x['board']; _valid_board(b)
  expected_rev=int(x['rev'])
  doc_str=json.dumps(b,ensure_ascii=False)
  nc,sc=len(b['nodes']),len(b['strokes'])
  row=db.execute('SELECT title, rev, deleted FROM boards WHERE id=?',(bid,)).fetchone()
  if row and row[2]==1:return dict(deleted=True,id=bid,boards=_list_boards(db),deletedIds=_list_deleted(db))
  if not row:
   if expected_rev>0:return dict(missing=True,id=bid,boards=_list_boards(db),deletedIds=_list_deleted(db))
   title=_clean_title(x.get('title'),'新画布')
   created_val=now
   if x.get('created') is not None:
    try:
     c=float(x['created'])
     if 0<c<now+86400*365:created_val=c
    except Exception:pass
   db.execute('INSERT INTO boards(id, title, created, updated, rev, nodes_count, strokes_count, deleted) VALUES(?,?,?,?,1,?,?,0)',(bid,title,created_val,now,nc,sc))
   db.execute('INSERT INTO board_revs(board_id, rev, updated, doc) VALUES(?,1,?,?)',(bid,now,doc_str))
   if x.get('ops'):insert_ops(db,x['ops'],x.get('_trustedDevice'),x.get('_trustedAgents'))
   return dict(id=bid,rev=1,title=title,boards=_list_boards(db),deletedIds=_list_deleted(db))
  rev=row[1]
  if rev!=expected_rev:return dict(conflict=True,id=bid,rev=rev)
  new_rev=rev+1
  db.execute('UPDATE boards SET updated=?, rev=?, nodes_count=?, strokes_count=? WHERE id=?',(now,new_rev,nc,sc,bid))
  db.execute('INSERT INTO board_revs(board_id, rev, updated, doc) VALUES(?,?,?,?)',(bid,new_rev,now,doc_str))
  db.execute('DELETE FROM board_revs WHERE board_id=? AND rev<=?',(bid,rev-40))
  if x.get('ops'):insert_ops(db,x['ops'],x.get('_trustedDevice'),x.get('_trustedAgents'))
  return dict(id=bid,rev=new_rev,boards=_list_boards(db),deletedIds=_list_deleted(db))
 elif op=='create':
  bid=_clean_id(x['id']) if x.get('id') else 'b-'+uuid.uuid4().hex[:16]
  title=_clean_title(x.get('title'),'新画布')
  b=x.get('board') if x.get('board') is not None else {'nodes':[],'edges':[],'strokes':[],'chats':{}}
  _valid_board(b)
  row=db.execute('SELECT title, rev, deleted FROM boards WHERE id=?',(bid,)).fetchone()
  if row:
   if row[2]==1:return dict(deleted=True,id=bid,boards=_list_boards(db),deletedIds=_list_deleted(db))
   if x.get('requireNew'):return dict(error='画布编号已存在，保留原画布',id=bid)
   return dict(ok=True,id=bid,title=row[0],rev=row[1],boards=_list_boards(db),deletedIds=_list_deleted(db))
  doc_str=json.dumps(b,ensure_ascii=False)
  db.execute('INSERT INTO boards(id, title, created, updated, rev, nodes_count, strokes_count, deleted) VALUES(?,?,?,?,1,?,?,0)',(bid,title,now,now,len(b['nodes']),len(b['strokes'])))
  db.execute('INSERT INTO board_revs(board_id, rev, updated, doc) VALUES(?,1,?,?)',(bid,now,doc_str))
  return dict(ok=True,id=bid,title=title,rev=1,boards=_list_boards(db),deletedIds=_list_deleted(db))
 elif op=='rename':
  bid=_clean_id(x.get('id'))
  title=_clean_title(x.get('title'),'')
  if not title:return dict(error='画布名称不能为空')
  row=db.execute('SELECT deleted FROM boards WHERE id=?',(bid,)).fetchone()
  if not row:return dict(missing=True,id=bid,boards=_list_boards(db),deletedIds=_list_deleted(db))
  if row[0]==1:return dict(deleted=True,id=bid,boards=_list_boards(db),deletedIds=_list_deleted(db))
  db.execute('UPDATE boards SET title=?, updated=? WHERE id=?',(title,now,bid))
  return dict(ok=True,id=bid,title=title,boards=_list_boards(db),deletedIds=_list_deleted(db))
 elif op=='delete':
  bid=_clean_id(x.get('id'))
  row=db.execute('SELECT deleted FROM boards WHERE id=?',(bid,)).fetchone()
  if row and row[0]==0:
   cnt=db.execute('SELECT COUNT(*) FROM boards WHERE deleted=0').fetchone()[0]
   if cnt<=1:return dict(error='至少保留一张画布',lastBoard=True,boards=_list_boards(db),deletedIds=_list_deleted(db))
   db.execute('UPDATE boards SET deleted=1, updated=? WHERE id=?',(now,bid))
   db.execute('DELETE FROM board_revs WHERE board_id=?',(bid,))
  return dict(ok=True,id=bid,boards=_list_boards(db),deletedIds=_list_deleted(db))
 else:raise ValueError('unknown op')
def write_space(dbfile,x):
 if not isinstance(x,dict):raise ValueError()
 now=time.time()
 with _db_lock:
  db=_open_db(dbfile)
  try:
   _ensure_schema(db)
   db.execute('BEGIN IMMEDIATE')
   try:
    res=_write_tx(db,x,now)
    db.execute('COMMIT')
    return res
   except Exception:
    try:db.execute('ROLLBACK')
    except sqlite3.Error:pass
    raise
  finally:
   db.close()
def space(dbfile,x=None):
 return read_space(dbfile) if x is None else write_space(dbfile,x)

def catalog():
 return dict(items=[],unread=0)
