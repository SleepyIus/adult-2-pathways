/* Read earlier Adult II progress without changing its original storage key. */
(function(root){
  function migrate(raw,data,D){
    const state=root.StudyCore.fresh();if(!raw)return state;
    const old=JSON.parse(raw);if(!old||typeof old!=='object')return state;
    const revised=old.contentRevision===D.revision?new Set():new Set(D.revisedQuestions);
    for(const l of data.lessons){
      if(old.done?.[l.id])for(const s of l.steps)if(l.legacy.includes(s.id))state.read[s.id]=true;
      for(const q of l.checks.map(x=>(data.originals||[]).find(y=>y.id===x.original)||x)){
        const a=old.answers?.[q.id];if(!a||revised.has(q.id)||!Array.isArray(a.value))continue;
        const value=q.fmt==='X'?a.value.map(v=>v===null?[]:[v]):a.value;
        if(a.submitted&&root.StudyCore.ready(q,value)){
          const correct=root.StudyCore.score(q,value);state.attempts[q.id]={value,correct,count:1};
          if(!correct||a.confidence==='guessed')state.missed.push(q.id);
        }else state.drafts[q.id]=value;
        if(a.confidence)state.confidence[q.id]=a.confidence;
      }
    }
    state.ecg=old.ecg||{};state.reflection=old.reflection||{};
    const p=String(old.place||'').replace(/^#/,'').split('/');
    if(p[0]==='lesson'){state.layout=1;state.last={mode:'lesson',lesson:p[1],index:Number(p[2])||0};}
    if(p[0]==='case'){const l=data.lessons.find(l=>l.id==='CASE'+p[1]);if(l)state.last={mode:'lesson',lesson:l.id,index:l.steps.length+(p[2]==='done'?l.checks.length:Number(p[2])||0)};}
    if(p[0]==='ecgcare')state.last={mode:'lesson',lesson:'ECGCARE',index:p[1]==='done'?3:Number(p[1])||0};
    if(p[0]==='ecgstrip')state.last={mode:'ecg',index:Number(p[1])};
    return root.StudyCore.normalize(state,data);
  }
  root.AdultMigration={migrate};
})(typeof window!=='undefined'?window:globalThis);
