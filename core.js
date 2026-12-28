/* Pure scoring and progress helpers. Existing version-1 high-yield progress stays valid. */
(function (root) {
  'use strict';
  // Optional additions to the original version-1 progress record.
  function studyState(raw={},data){
    const s={pages:{},stars:{},dates:{},first:{},reading:{},films:{},journal:{},fast:{},runs:{},editions:{},results:{},resume:''};
    if(!raw||!data)return s;
    const qm=new Map([...data.lessons.flatMap(l=>l.checks),...(data.originals||[]),...(data.transfer||[])].map(q=>[q.id,q]));
    const keys=new Set([...qm.keys(),...data.lessons.flatMap(l=>[l.id,l.id+'-recap',...l.steps.map(a=>a.id)]),...data.highlightScreens||[]]);
    for(const [k,v] of Object.entries(raw.pages||{}))if(keys.has(k)&&typeof v==='string'&&v.trim())s.pages[k]=v.slice(0,10000);
    for(const [k,v] of Object.entries(raw.stars||{}))if(keys.has(k)&&v===true)s.stars[k]=true;
    for(const [k,v] of Object.entries(raw.dates||{}))if(qm.has(k)&&Number.isFinite(v)&&v>0)s.dates[k]=v;
    for(const [k,v] of Object.entries(raw.first||{}))if(qm.has(k)&&typeof v==='boolean')s.first[k]=v;
    for(const [k,v] of Object.entries(raw.reading||{}))if(/^(read|apply|recall)-[a-zA-Z0-9-]{1,18}$/.test(k)&&v===true)s.reading[k]=true;
    for(const [k,v] of Object.entries(raw.films||{}))if(/^(youtube|vimeo)-[\w-]+$/.test(k)&&['saved','watched'].includes(v))s.films[k]=v;
    for(const [k,v] of Object.entries(raw.fast||{}))if(keys.has(k)&&v===true)s.fast[k]=true;
    for(const [k,v] of Object.entries(raw.journal||{}))if(/^[a-zA-Z0-9_-]+$/.test(k)&&!Object.hasOwn(Object.prototype,k)&&v&&typeof v.text==='string'){
      s.journal[k]={text:v.text.slice(0,10000),date:Number.isFinite(v.date)?v.date:0,question:qm.has(v.question)?v.question:''};
    }
    for(const [id,v] of Object.entries(raw.editions||{}))if(qm.get(id+'-v2')?.original===id&&['v1','v2'].includes(v))s.editions[id]=v;
    const allowedRun=id=>/^(A|B|CASE[0-4](?:v2)?|ECGCARE(?:v2)?|matrix(?:v2)?|matching|multiple|order|pairs|TA|TB|TC)$/.test(id);
    for(const [id,v] of Object.entries(raw.results||{}))if(allowedRun(id)&&v&&[v.first,v.latest,v.total,v.count].every(Number.isSafeInteger)&&v.count>=1&&v.total>0&&v.first>=0&&v.first<=v.total&&v.latest>=0&&v.latest<=v.total)s.results[id]={first:v.first,latest:v.latest,total:v.total,count:v.count};
    const ordered=new Map(data.lessons.flatMap(l=>l.steps.filter(s=>s.flow).map(s=>[s.id,{fmt:'O',choices:s.flow}])));
    for(const [k,v] of Object.entries(raw.runs||{}))if(allowedRun(k)&&v&&typeof v==='object'){
      const r=s.runs[k]={done:v.done===true,at:Math.max(0,Math.min(100,parseInt(v.at)||0)),answers:{},flags:{}};
      for(const [id,a] of Object.entries(v.answers||{})){
        const q=k==='order'?ordered.get(id):qm.get(id);
        if(q&&Array.isArray(a)&&a.length<100&&(custom(q)?clinicalDraft(q,a):a.every(x=>q.fmt==='X'?Array.isArray(x)&&x.every(y=>validIndex(y,q)):x===null||validIndex(x,q))))r.answers[id]=a;
      }
      for(const [id,b] of Object.entries(v.flags||{}))if((k==='order'?ordered:qm).has(id)&&b===true)r.flags[id]=true;
    }
    if(typeof raw.resume==='string'&&/^(fast|test)\/[\w-]+\/\d{1,3}$/.test(raw.resume))s.resume=raw.resume;
    return s;
  }

  const fresh = () => ({study:studyState(),version:1,layout:2,last:null,pathLast:{},read:{},attempts:{},drafts:{},completed:{},missed:[],review:null,highlights:{},ecg:{},reflection:{},confidence:{},notes:{}});
  const highlightColors=['yellow','green','blue','pink'];
  const highlightStyles=[...highlightColors,'underline','strike'];
  const highlightStyle=h=>h.style||'yellow';
  const highlightKind=h=>['underline','strike'].includes(highlightStyle(h))?highlightStyle(h):'color';
  const highlightColor=h=>highlightKind(h)==='color'?highlightStyle(h):(h.color||null);
  const highlightVariant=h=>highlightStyle(h)+':'+(h.color||'');
  const validHighlight = h => h && typeof h==='object' && typeof h.block==='string' && /^[a-z][a-z0-9:-]{0,80}$/.test(h.block) && Number.isInteger(h.start) && Number.isInteger(h.end) && h.start>=0 && h.end>h.start && h.end<=100000 && typeof h.quote==='string' && h.quote.length===h.end-h.start && h.quote.length<=10000 && (h.style===undefined||highlightStyles.includes(h.style)) && (h.color===undefined||(highlightKind(h)!=='color'&&highlightColors.includes(h.color)));
  const sliceHighlight=(h,start,end)=>({...h,start,end,quote:h.quote.slice(start-h.start,end-h.start)});
  function subtractHighlight(h,cut){
    const start=Math.max(h.start,cut.start),end=Math.min(h.end,cut.end);
    if(h.block!==cut.block||end<=start||h.quote.slice(start-h.start,end-h.start)!==cut.quote.slice(start-cut.start,end-cut.start))return[h];
    return [...(h.start<start?[sliceHighlight(h,h.start,start)]:[]),...(h.end>end?[sliceHighlight(h,end,h.end)]:[])];
  }
  function highlightRanges(entries){
    let resolved=[];
    for(const {block,start,end,quote,style,color} of (Array.isArray(entries)?entries:[]).filter(validHighlight)){
      const h={block,start,end,quote,...(style&&style!=='yellow'?{style}:{}),...(color?{color}:{})};
      // Later color choices replace only their overlap. Underline and strike
      // are independent layers, so they can coexist with a colored highlight.
      resolved=resolved.flatMap(previous=>highlightKind(previous)===highlightKind(h)&&highlightVariant(previous)!==highlightVariant(h)?subtractHighlight(previous,h):[previous]);
      resolved.push(h);
    }
    const sorted=resolved.sort((a,b)=>a.block.localeCompare(b.block)||highlightVariant(a).localeCompare(highlightVariant(b))||a.start-b.start||a.end-b.end);
    const merged=[];
    for(const h of sorted){
      const previous=merged[merged.length-1];
      const overlap=previous?Math.min(previous.end,h.end)-h.start:-1;
      if(previous && previous.block===h.block && highlightVariant(previous)===highlightVariant(h) && overlap>=0 && previous.quote.slice(h.start-previous.start,h.start-previous.start+overlap)===h.quote.slice(0,overlap)){
        if(h.end>previous.end){previous.quote+=h.quote.slice(previous.end-h.start);previous.end=h.end;}
      }else merged.push(h);
    }
    return merged.sort((a,b)=>a.block.localeCompare(b.block)||a.start-b.start||a.end-b.end||highlightStyle(a).localeCompare(highlightStyle(b)));
  }
  function formatHighlights(entries,items,style,remove=false,color){
    if((style!==null&&!highlightStyles.includes(style))||(color!==undefined&&!highlightColors.includes(color)))return highlightRanges(entries);
    let next=highlightRanges(entries);
    for(const item of (Array.isArray(items)?items:[]).filter(validHighlight)){
      const h={block:item.block,start:item.start,end:item.end,quote:item.quote,...(style&&style!=='yellow'?{style}:{}),...(['underline','strike'].includes(style)&&color?{color}:{})};
      next=next.flatMap(previous=>style===null||highlightKind(previous)===highlightKind(h)?subtractHighlight(previous,h):[previous]);
      if(style!==null&&!remove)next.push(h);
    }
    return highlightRanges(next);
  }
  function reanchorHighlight(h,text){
    if(text.slice(h.start,h.end)===h.quote)return h;
    // Reattach after case, spacing, or punctuation copyedits only when the
    // same characters identify one unambiguous passage in the original block.
    // Keep punctuation next to digits so decimal values and ranges stay distinct.
    const ignored=(s,i)=>/[,\s]/.test(s[i])||(/[.:;!?-]/.test(s[i])&&!/[0-9]/.test((s[i-1]||'')+(s[i+1]||'')));
    const fold=c=>c.replace(/[A-Z]/g,c=>c.toLowerCase());
    let quote='';
    for(let i=0;i<h.quote.length;i++)if(!ignored(h.quote,i))quote+=fold(h.quote[i]);
    if(!quote.trim())return h;
    const offsets=[],characters=[];
    for(let i=0;i<text.length;i++)if(!ignored(text,i)){offsets.push(i);characters.push(fold(text[i]));}
    const plain=characters.join(''),at=plain.indexOf(quote);
    if(at<0||plain.indexOf(quote,at+1)!==-1)return h;
    let start=offsets[at],end=offsets[at+quote.length-1]+1;
    if(/^[,.:;!?-]/.test(h.quote)&&/[,.:;!?-]/.test(text[start-1]||''))start--;
    if(/[,.:;!?-]$/.test(h.quote)&&/[,.:;!?-]/.test(text[end]||''))end++;
    return {...h,start,end,quote:text.slice(start,end)};
  }
  function mergeHighlights(a={},b={}){
    const merged={};
    for(const id of new Set([...Object.keys(a),...Object.keys(b)])){
      const ranges=highlightRanges([...(Array.isArray(a[id])?a[id]:[]),...(Array.isArray(b[id])?b[id]:[])]);
      if(ranges.length)merged[id]=ranges;
    }
    return merged;
  }
  const validIndex=(v,q)=>Number.isInteger(v)&&v>=0&&v<q.choices.length;
  const uniqueValid=(v,q)=>Array.isArray(v)&&new Set(v).size===v.length&&v.every(x=>validIndex(x,q));

  const custom=q=>q.groups||q.fmt==='N';
  function clinicalDraft(q,a){
    if(!Array.isArray(a))return false;
    if(q.fmt==='N')return a.length===1&&typeof a[0]==='string'&&a[0].length<=24;
    return a.length===q.groups.length&&a.every((r,i)=>uniqueValid(r,q.groups[i])&&r.length<=q.groups[i].key.length);
  }
  function clinicalReady(q,a){
    if(!clinicalDraft(q,a))return false;
    if(q.fmt==='N'){
      const s=a[0].trim().replace(',','.');
      return /^(?:\d{1,9}(?:\.\d{1,5})?|\.\d{1,5})$/.test(s)&&
        (s.split('.')[1]||'').replace(/0+$/,'').length<=(q.key[0].split('.')[1]||'').length;
    }
    return a.every((r,i)=>r.length===q.groups[i].key.length);
  }
  function clinicalScore(q,a){
    if(q.fmt==='N')return Number(a[0].trim().replace(',','.'))===Number(q.key[0]);
    return q.groups.every((g,i)=>sameSet(a[i],g.key));
  }



  function ready(q,value){
    if(custom(q))return clinicalReady(q,value);
    if(!Array.isArray(value))return false;
    if(q.fmt==='X')return value.length===q.rows.length&&value.every(row=>uniqueValid(row,q)&&(q.exclusive?row.length===1:row.length>0));
    if(q.fmt==='M')return value.length===q.pairs.length&&value.every(v=>validIndex(v,q));
    if(q.fmt==='O')return value.length===q.choices.length&&uniqueValid(value,q);
    if(!uniqueValid(value,q))return false;
    return q.fmt==='A'?value.length>0:value.length===q.key.length;
  }
  const sameSet=(a,b)=>a.length===b.length&&b.every(v=>a.includes(v));
  function score(q,value){
    if(!ready(q,value))return false;
    if(custom(q))return clinicalScore(q,value);
    if(q.fmt==='X')return q.key.every((row,i)=>sameSet(value[i],row));
    return ['M','O'].includes(q.fmt)?q.key.every((v,i)=>v===value[i]):sameSet(value,q.key);
  }
  function progress(lesson,state){const ideas=lesson.steps.filter(s=>state.read[s.id]).length,checks=lesson.checks.filter(q=>state.attempts[q.id]||(q.original&&state.attempts[q.original])).length;return {ideas,checks,done:ideas+checks,total:lesson.steps.length+lesson.checks.length};}
  function lessonComplete(lesson,state){const p=progress(lesson,state);return p.done===p.total;}
  function normalize(raw,data){
    if(!raw||raw.version!==1)return fresh();
    const state=fresh(),lessons=new Map(data.lessons.map(l=>[l.id,l])),steps=new Set([...data.lessons.flatMap(l=>l.steps.map(s=>s.id)),...data.lessons.map(l=>l.id+"-recap"),...(data.highlightScreens||[])]),questions=new Map([...data.lessons.flatMap(l=>l.checks),...(data.originals||[])].map(q=>[q.id,q]));
    if(raw.layout!==2){
      const move=loc=>{
        if(loc?.mode!=='lesson'||!Number.isInteger(loc.index))return loc;
        const l=lessons.get(loc.lesson),id=l?.legacy?.[loc.index];
        if(!id)return loc;
        const index=[...l.steps,...l.checks,{id:'recap'}].findIndex(x=>x.id===id||x.original===id);
        return index<0?loc:{...loc,index};
      };
      raw={...raw,last:move(raw.last),pathLast:Object.fromEntries(Object.entries(raw.pathLast||{}).map(([k,v])=>[k,move(v)])),review:raw.review?{...raw.review,returnTo:move(raw.review.returnTo)}:raw.review};
    }
    for(const [id,entries] of Object.entries(raw.highlights||{})){
      if(steps.has(id)||questions.has(id)){const ranges=highlightRanges(entries);if(ranges.length)state.highlights[id]=ranges;}
    }
    const validLocation=x=>x?.mode==='lesson'&&lessons.has(x.lesson)&&Number.isInteger(x.index)&&x.index>=0&&x.index<=lessons.get(x.lesson).steps.length+lessons.get(x.lesson).checks.length;
    function draft(q,v){
      if(custom(q))return clinicalDraft(q,v);
      if(!Array.isArray(v))return false;
      if(q.fmt==='X')return v.length===q.rows.length&&v.every(r=>uniqueValid(r,q)&&(!q.exclusive||r.length<=1));
      return v.length<=(['M','O'].includes(q.fmt)?q.key.length:q.choices.length)&&v.every(x=>x===null||validIndex(x,q));
    }
    for(const id of steps)if(raw.read?.[id]===true)state.read[id]=true;
    for(const [id,q] of questions){
      const a=raw.attempts?.[id];if(a&&ready(q,a.value))state.attempts[id]={value:a.value,correct:score(q,a.value),count:Math.max(1,Number(a.count)||1)};
      if(draft(q,raw.drafts?.[id]))state.drafts[id]=raw.drafts[id];
    }
    state.missed=[...new Set(Array.isArray(raw.missed)?raw.missed:[])].filter(id=>questions.has(id));
    const rv=raw.review;
    if(rv&&Array.isArray(rv.queue)){
      const queue=[...new Set(rv.queue)].filter(id=>questions.has(id));
      if(queue.length&&Number.isInteger(rv.index)&&rv.index>=0&&rv.index<queue.length){
        state.review={queue,index:rv.index,drafts:{},answers:{}};
        if(validLocation(rv.returnTo))state.review.returnTo=rv.returnTo;
        for(const id of queue){const q=questions.get(id);if(draft(q,rv.drafts?.[id]))state.review.drafts[id]=rv.drafts[id];const a=rv.answers?.[id];if(a&&ready(q,a.value))state.review.answers[id]={value:a.value,correct:score(q,a.value)};}
      }
    }
    for(const l of data.lessons)if(lessonComplete(l,state))state.completed[l.id]=true;
    if(validLocation(raw.last))state.last=raw.last;else if(raw.last?.mode==='review'&&state.review)state.last={mode:'review'};
    for(const [id,loc] of Object.entries(raw.pathLast||{}))if(validLocation(loc)&&lessons.get(loc.lesson).path===id)state.pathLast[id]=loc;
    if(state.last?.mode==='lesson'){const p=lessons.get(state.last.lesson).path;if(p)state.pathLast[p]=state.last;}
    for(const [id,a] of Object.entries(raw.ecg||{}))if(/^ECG(?:[1-9]|1[0-2])$/.test(id)&&a&&typeof a==='object')state.ecg[id]={text:typeof a.text==='string'?a.text.slice(0,10000):'',revealed:a.revealed===true,status:['understood','review'].includes(a.status)?a.status:''};
    for(const key of ['question','clue','action','date'])if(typeof raw.reflection?.[key]==='string')state.reflection[key]=raw.reflection[key].slice(0,10000);
    for(const [id,text] of Object.entries(raw.notes||{}))if((lessons.has(id)||(data.highlightScreens||[]).includes(id))&&typeof text==='string'&&text.length)state.notes[id]=text.slice(0,10000);
    for(const [id,value] of Object.entries(raw.confidence||{}))if(questions.has(id)&&['confident','guessed',''].includes(value))state.confidence[id]=value;
    if(raw.last?.mode==='ecg'&&Number.isInteger(raw.last.index)&&raw.last.index>=0&&raw.last.index<12)state.last=raw.last;
    state.study=studyState(raw.study,data);
    return state;
  }
  root.StudyCore={fresh,ready,score,progress,lessonComplete,normalize,validHighlight,highlightStyle,highlightColor,highlightRanges,formatHighlights,reanchorHighlight,mergeHighlights};
  if(typeof module!=='undefined')module.exports=root.StudyCore;
})(typeof window!=='undefined'?window:globalThis);
