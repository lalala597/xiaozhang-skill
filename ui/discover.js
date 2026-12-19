// 同一张卡只在本机找候选，返回原句和它所属的那一段话。
const ignore=new Set('我觉得 其实 但是 就是 感觉 所以 我们 这个 那个 这种 时候 可以 是不 是一 不是 能不 一个 的话 为什么 知道 东西 然后 有一 可能 还是 因为 就是 需要 如果 自己 现在 什么 这样 怎么 你们 觉得 回来 很多 比如 到底 是我 里面 一些 这样 我想 把它'.split(' '))
const stop=/怎么怎么样|怎么|突然发现|第一反应|为什么|怎么做|我觉得|我感觉|我发现|这个问题|也就是|应该|知道|什么|自己|一些|现在|一样|可以|想要|如何|我们|他们|你们|那个|这种|就是|一个|觉得|感觉|首先|东西|的|地|得|了|着|这个|因为|所以|比如|但是|然后|还是|时候|过来|有没有|不会|没有|这样|需要|那么|的话|里面|其实|问题|方法|是|就|都|很多|不能|不是|非常|我|你|它|他|想|让|把|会|不|有|去|那|来|在|很|一下|自己|之前|觉得|到底|比较|特别|根据|确实|一直|为什么|一点|还有|出来|应该|可能|当时|对于|这样|才能|如果|这么|好像|我要|更好|再去|想法|已经|很多|真正|了|一直|直接/g
const terms=t=>{
 const acc=new Set()
 for(let word of t.toLowerCase().replace(stop,' ').match(/[\u3400-\u9fff]+|[a-z0-9]{2,}/g)||[]){
  if(/[a-z0-9]/.test(word)){acc.add(word);continue}
  for(let n=2;n<=4;n++)for(let i=0;i<=word.length-n;i++){
   const s=word.slice(i,i+n)
   if(!ignore.has(s))acc.add(s)
  }
 }
 return acc
}
export function related(d,proof,pool){
 const skip=new Set(proof.map(r=>r.text).filter(Boolean))
 const used=new Set(proof.map(r=>r.tid).filter(Boolean))
 const w=new Map(),df=new Map()
 for(let [phrase,weight] of [[d.title,6],[d.note,2],...proof.map(r=>[r.text,1])]){
  for(let t of terms(phrase||''))w.set(t,Math.max(w.get(t)||0,weight))
 }
 const candidates=[]
 for(let c of pool){
  if(!c.full||skip.has(c.full)||c.by!=='我')continue
  skip.add(c.full)
  for(let m of c.full.matchAll(/[^。？！\n!?]+[。？！?!]*/g)){
   const text=m[0].trim()
   if(text.length<8||text.length>420||skip.has(text)&&text!==c.full)continue
   if(proof.some(r=>r.text.includes(text)||text.includes(r.text)&&r.text.length>=15))continue
   const hits=[...terms(text)].filter(t=>w.has(t))
   if(!hits.length)continue
   for(let t of hits)df.set(t,(df.get(t)||0)+1)
   candidates.push({c,text,hits})
  }
 }
 for(let a of candidates){
  const value=a.hits.reduce((v,t)=>v+(w.get(t)**1.6)*Math.min(5,(t.length-1)**1.35)*Math.log(1+candidates.length/(1+df.get(t))),0)
  a.score=value/(1+a.text.length/85)*(used.has(a.c.tid)?.78:1)
 }
 let top=[],count=new Map,usedTexts=new Set
 for(let {c,text,score} of candidates.sort((a,b)=>b.score-a.score)){
  const thread=c.tid||c.id
  if(score<1.5||(count.get(thread)||0)>=5||usedTexts.has(text))continue
  usedTexts.add(text);count.set(thread,1+(count.get(thread)||0))
  top.push({...c,q:text,key:c.id+':'+c.full.indexOf(text)+'-'+text.length})
  if(top.length>=36)break
 }
 return top
}
