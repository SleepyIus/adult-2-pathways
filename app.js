(function () {
  'use strict';
  const core = window.StudyCore;
  const presentation = window.StudyPresentation;
  const data=window.STUDY_DATA;
  const D=window.ADULT_DATA;
  const paths=data.paths;
  const pathMap=new Map(paths.map(p=>[p.id,p]));
  // A versioned, site-specific key isolates this site's progress from other study apps.
  const STORAGE_KEY = 'nur2261-adult2-guided-v1';
  const main = document.querySelector('#main');
  const dialog = document.querySelector('#sources-dialog');
  const warning = document.querySelector('#storage-warning');
  const lessonMap = new Map(data.lessons.map(l => [l.id, l]));
  const questionMap = new Map(data.lessons.flatMap(l => l.checks.map(q => [q.id, {lesson:l, question:q}])));

  const prior=new Map(data.originals.map(q=>[q.id,q]));
  const original=q=>prior.get(q.original)||q,slot=q=>q.original||q.id;
  const position=(l,q)=>l.checks.findIndex(x=>slot(x)===slot(q));
  const credit=q=>q.original&&!state.attempts[q.id]&&state.attempts[q.original]?original(q):q;
  const versions=q=>q.original?[q,original(q)]:[q];
  for(const [id,question] of prior)questionMap.set(id,{question,lesson:questionMap.get(id+'-v2').lesson});
  const hasRecord=id=>state.attempts[id]||state.drafts[id]||state.confidence[id]||state.highlights[id]||state.study.pages[id]||state.study.stars[id]||state.review?.queue.includes(id)||state.missed.includes(id);
  function chosenQuestion(l,q){
    if(!q.original)return q;
    const old=original(q),pref=routePieces[3];
    if(pref==='v1'||pref==='v2'){
      state.study.editions[old.id]=pref;
      save();
    }
    const edition=state.study.editions[old.id];
    if(edition)return edition==='v1'?old:q;
    if(hasRecord(q.id))return q;
    const oldCase=l.path==='CJ'&&l.checks.some(x=>x.original&&hasRecord(x.original));
    return hasRecord(old.id)||oldCase?old:q;
  }
  function switchEdition(l,q,review){
    if(review)return '';
    const id=slot(q),old=!q.original;
    if(!prior.has(id)||(!old&&!hasRecord(id)&&!state.study.editions[id]))return '';
    const url=lessonHref(l.id,l.steps.length+position(l,q))+(old?'/v2':'/v1');
    return `<div class="version-note"><span>${old?'Previous edition':'Revised check'} · Each answer is saved separately. Lesson credit counts once.</span> <a href="${url}">${old?'Open revised check':'View previous edition'}</a></div>`;
  }
  const customLabel=q=>({N:'Numeric entry',H:'Chart cues',L:'Linked choices',B:'Bow-tie'})[q.fmt];
  const clinicalHelp=q=>q.fmt==='N'?'Enter a number only. Equivalent trailing zeros are accepted.':q.fmt==='L'?'Choose one answer in each field.':q.fmt==='B'?'Choose two actions, one condition and two measures.':'Choose the requested number of entries.';
  function citation(q){
    const ref=data.sourcesV2[q.ref];
    return ref?`<p class="clinical-ref"><a target="_blank" rel="noopener noreferrer" href="${esc(ref[1])}">${esc(ref[0])} ↗</a></p>`:'';
  }
  function clinicalFields(q,value){
    if(q.fmt==='N')return `<label class="number-answer"><span>Answer</span><input type="text" maxlength="24" inputmode="decimal" autocomplete="off" data-number value="${esc(value[0]??'')}" aria-label="Answer in ${esc(q.unit)}"><b>${esc(q.unit)}</b></label>`;
    return `<div class="clinical-groups kind-${q.fmt}">${q.groups.map((g,i)=>{
      const sel=value[i]||[],n=g.key.length;
      if(q.fmt==='L')return `<label class="clinical-slot"><span>${i+1}. ${esc(g.label)}</span><select data-group="${i}"><option value="">Choose…</option>${g.choices.map((s,j)=>`<option value="${j}" ${sel.includes(j)?'selected':''}>${esc(s)}</option>`).join('')}</select></label>`;
      return `<fieldset class="clinical-group"><legend>${esc(g.label)} · Choose ${n}</legend>${g.choices.map((s,j)=>`<label><input type="${n===1?'radio':'checkbox'}" name="group-${i}" data-group="${i}" value="${j}" ${sel.includes(j)?'checked':n>1&&sel.length>=n?'disabled':''}><span data-highlight-block="clinical-${i}-${j}">${esc(s)}</span></label>`).join('')}</fieldset>`;
    }).join('')}</div>`;
  }
  function readClinical(form,q){
    if(q.fmt==='N')return [form.querySelector('[data-number]')?.value??''];
    return q.groups.map((g,i)=>{
      const fields=[...form.querySelectorAll('[data-group="'+i+'"]')];
      if(q.fmt==='L')return !fields[0]?.value?[]:[+fields[0].value];
      const selected=fields.filter(x=>x.checked).map(x=>+x.value);
      if(g.key.length>1)for(const x of fields)x.disabled=!x.checked&&selected.length>=g.key.length;
      return selected;
    });
  }
  function clinicalStatus(q,a){
    if(q.fmt==='N')return q.key[0].includes('.')?'Use a number with at most one decimal place.':'Enter a whole number without units.';
    return q.groups.map((g,i)=>(a?.[i]?.length||0)+' of '+g.key.length).join(' · ')+ ' selected';
  }
  function clinicalFeedback(q,r){
    const body=q.fmt==='N'?`<p>Your answer <b>${esc(r.value[0])} ${esc(q.unit)}</b> · Correct answer <b>${esc(q.key[0])} ${esc(q.unit)}</b></p><ol>${q.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:
      q.groups.map((g,i)=>`<section class="rationale"><h4>${esc(g.label)} · ${g.key.every(v=>r.value[i].includes(v))?'Correct':'Review'}</h4>${g.choices.map((s,j)=>`<p><strong>${esc(s)}</strong> · ${g.key.includes(j)?'Correct choice':'Alternative'}${r.value[i].includes(j)?' · You selected this':''}<br>${esc(g.reasons[j])}</p>`).join('')}</section>`).join('');
    return `<div class="feedback" id="answer-feedback" tabindex="-1" aria-label="Answer feedback"><h3>${r.correct?'Correct':'Review your answer'}</h3>${body}${citation(q)}<p><a href="${lessonHref(q.review)}">Revisit the related lesson · ${esc(q.review)}</a></p></div>`;
  }


  // Canonical positions follow the lesson flow even if its options are shuffled.
  const flowFeedback={
    '03A-learn1':['A fall in effective ventilation reduces removal of carbon dioxide.','Retained CO₂ increases dissolved carbonic acid.','Added hydrogen ions lower pH before renal compensation can take effect.'],
    '05B-learn2':['Fresh dialysate must enter before exchange can occur.','Contact time allows solute and water exchange across the peritoneum.','Drain after the dwell to remove waste and inspect clarity and volume.'],
    '09A-learn2':['An ulcer extends deeper through the protective tissue.','Full-thickness injury creates an opening through which contents can escape.','Escaped contents irritate the peritoneum and can cause sudden severe pain.'],
    '15A-learn1':['A clot can break free from a deep leg vein.','Venous return carries the embolus to the right atrium and ventricle.','Right ventricular outflow carries it into the pulmonary arterial tree, where it may obstruct flow.'],
    '19A-learn1':['Scarring raises resistance to blood flowing through the liver.','Pressure rises upstream, diverting blood into collateral veins.','Distended, fragile varices can rupture and cause rapid blood loss.'],
    '21C-learn1':['Excess filtered glucose escapes reabsorption and enters urine.','Glucose retains water in the tubule, increasing urine flow.','Ongoing losses without adequate replacement reduce circulating volume.']
  };



  const subjectMap = new Map(data.subjects.map(s => [s.id, s]));
  let storageOK = true, protectSaved=false;
  let applyingStoredProgress = false;
  let state = core.fresh();
  let current = null;
  let sourceContext = null;
  let activePath = null;
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const letter = i => String.fromCharCode(65+i);
  const lessonHref = (id, index=0) => `#lesson/${id}/${index}`;
  function storageFailure(message) {
    storageOK = false;
    warning.hidden = false;
    warning.textContent = message;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if(raw){
      const stored=JSON.parse(raw);
      state=window.StudyTransfer.validate(stored,data);
      if(!stored.study?.editions&&!localStorage.getItem(STORAGE_KEY+'-before-clinical-v2')){
        try{localStorage.setItem(STORAGE_KEY+'-before-clinical-v2',raw)}catch{}
      }
    }
    else state=window.AdultMigration.migrate(localStorage.getItem('nur2261.ati.paths.v1'),data,D);
  } catch (error) {
    protectSaved=true;storageFailure('The original data is protected. Saving is paused because this browser could not read the previous progress. Use Backup to restore a valid export.');
  }
  function save() {
    // Rendering an incoming update must not echo this tab's position back to
    // other open tabs and trigger a cycle of renders and lost keyboard focus.
    if(applyingStoredProgress||protectSaved)return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      storageOK = true;
      warning.hidden = true;
    } catch (error) {
      storageFailure('This browser cannot save progress right now. Your work stays in this tab until it closes or refreshes. Allow site storage to keep your place.');
    }
  }
  function reconcile() {
    for (const l of data.lessons) if (core.lessonComplete(l, state)) state.completed[l.id] = true;
  }
  function go(hash) {
    if (location.hash === hash) render(); else location.hash = hash;
  }
  function resumeHref() {
    if(state.last?.mode==='ecg')return '#ecgstrip/'+state.last.index;
    if (state.last?.mode === 'review' && state.review) return '#review/'+state.review.index;
    if (state.last?.mode === 'lesson') return lessonHref(state.last.lesson, state.last.index);
    const first = data.lessons.find(l => !state.completed[l.id]) || data.lessons[0];
    return lessonHref(first.id);
  }
  function resumeLabel() {
    if(state.last?.mode==='ecg')return `ECG strip ${state.last.index+1} of 12`;
    if (state.last?.mode === 'review' && state.review) return `Missed-check review · Check ${state.review.index+1} of ${state.review.queue.length}`;
    if (state.last?.mode === 'lesson') {
      const l = lessonMap.get(state.last.lesson), i = state.last.index;
      const part = i < l.steps.length ? `Step ${i+1} of ${l.steps.length}` : i < l.steps.length+l.checks.length ? `Check ${i-l.steps.length+1} of ${l.checks.length}` : 'Lesson recap';
      return `${l.title} · ${part}`;
    }
    return 'Choose a course unit, ongoing skills, or clinical judgment review.';
  }
  function pathLessons(p){return p.lessonIds.map(id=>lessonMap.get(id));}
  function pathHref(p){return '#path/'+p.id;}
  function pathResume(p){const saved=state.pathLast[p.id];if(saved)return lessonHref(saved.lesson,saved.index);const l=pathLessons(p).find(l=>!state.completed[l.id])||pathLessons(p)[0];return lessonHref(l.id,firstUnfinished(l));}
  function pathStats(p){const ls=pathLessons(p),stats=ls.map(l=>core.progress(l,state));return {lessons:ls.length,checks:ls.reduce((n,l)=>n+l.checks.length,0),complete:ls.filter(l=>state.completed[l.id]).length,done:stats.reduce((n,s)=>n+s.done,0),total:stats.reduce((n,s)=>n+s.total,0)};}
  function pathPercent(s){return s.done===s.total?100:Math.min(99,Math.round(s.done/s.total*100));}
  function lessonHeader(){return '';}
  function showPath(id){main.innerHTML=pathPage(pathMap.get(id));}
  function sourceButton() { return '<button type="button" class="text-button local-sources">Sources</button>'; }
  function sourceFooter() { return `<div class="card-bottom"><span class="save-status">${storageOK?'Your place is saved':'Session only · storage unavailable'}</span><span class="card-tools"><button class="text-button highlight-trigger" type="button" title="Select text, then tap Highlight" hidden>Highlight</button>${sourceButton()}</span></div>`; }
  function learningTools(l,s){
    const flow = s.flow ? '<ol class="idea-flow" aria-label="Remember the sequence">'+s.flow.map((word,i)=>'<li><span data-highlight-block="flow-'+i+'">'+esc(word)+'</span></li>').join('')+'</ol>' : '';
    const pause = s.recall ? '<div class="try-it"><strong>Pause and recall</strong><p data-highlight-block="recall-prompt">'+esc(s.recall[0])+'</p><details><summary>Check your reasoning</summary><p data-highlight-block="recall-answer">'+esc(s.recall[1])+'</p></details></div>' : '';
    return flow+pause;
  }
  function termHelp(l,s){
    const annotated=(state.highlights[s.id]||[]).some(h=>/^(term|definition)-/.test(h.block));
    const terms=annotated?l.terms:s.terms;
    if(!terms?.length)return '';
    const order=annotated?terms.map((_,i)=>i):s.termIndices;
    let n=0;
    const defs=presentation.definitions(l,terms).replace(/<div class="definition-card">/g,()=>'<div class="definition-card" data-term-index="'+order[n++]+'">');
    return '<details class="terms"><summary aria-keyshortcuts="e" title="Expand terms (E)">'+(annotated?'Glossary with your highlights':terms.length>1?'Terms in this step':'What does '+esc(terms[0][0])+' mean?')+'</summary>'+defs+'</details>';
  }
  function glossary(l){
    return l.terms?.length?'<details class="outline lesson-glossary"><summary>Lesson glossary · '+l.terms.length+' terms</summary>'+presentation.definitions(l,l.terms)+'</details>':'';
  }
  function outline(){return '';}
  function showLesson(id,index) {
    const l=lessonMap.get(id);
    if (!l || !Number.isInteger(index) || index<0 || index>l.steps.length+l.checks.length) {go('#home');return;}
    current={mode:'lesson',lesson:l,index};sourceContext={lesson:l,index};activePath=pathMap.get(l.path);
    state.last={mode:'lesson',lesson:l.id,index};state.pathLast[l.path]=state.last;save();
    if(index===l.steps.length+l.checks.length){showRecap(l);return;}
    if(index>=l.steps.length){showQuestion(l,chosenQuestion(l,l.checks[index-l.steps.length]),false);return;}
    const s=l.steps[index];
    main.innerHTML=`<div class="lesson-shell">${lessonHeader(l,'Step',index+1,l.steps.length)}<article class="study-card" aria-labelledby="idea-title">${s.kind==='case'?'<div class="case-tag">Apply the idea</div>':''}<h2 id="idea-title">${esc(presentation.title(s))}</h2>${presentation.body(l,s)}${s.figure?figure(s.figure,'Schematic rhythm comparison; not for interval measurement.'):''}${s.comparison?comparisonTable(s.comparison):''}${s.sequence?`<ol class="teaching-sequence">${s.sequence.map(x=>`<li>${presentation.text(l,x)}</li>`).join('')}</ol>`:''}${s.details?presentation.definitions(l,s.details,"teaching-details definition-list"):''}${termHelp(l,s)}${learningTools(l,s)}${s.note?`<aside class="source-note"><h3>${esc(s.note.title)}</h3><p>${presentation.text(l,s.note.body)}</p></aside>`:''}${s.more?`<div class="explain-wrap"><button class="explain-button" aria-expanded="false" aria-controls="explanation" aria-keyshortcuts="e" title="Expand explanation (E)" id="explain-more" type="button">Explain more <span aria-hidden="true">+</span></button><div id="explanation" class="explanation" hidden><h3>${esc(s.more.title)}</h3><p>${presentation.text(l,s.more.body)}</p><p class="muted">From this lesson’s bedside application.</p></div></div>`:''}${s.related?`<p class="related"><a href="${lessonHref(s.related.lesson,s.related.step)}">${esc(s.related.label)}</a></p>`:''}${sourceFooter()}</article><nav class="lesson-nav" aria-label="Lesson navigation"><button class="secondary" id="back-step" type="button">Back</button><button class="primary" id="next-step" type="button">${index===l.steps.length-1?'Start checks':'Next'}</button></nav>${outline(l)}${glossary(l)}</div>`;
    window.AdultVideos?.mountStep(main,l.id,s.id);
    document.querySelector('#back-step').onclick=()=>go(index?lessonHref(l.id,index-1):pathHref(pathMap.get(l.path)));
    document.querySelector('#next-step').onclick=()=>{state.read[s.id]=true;reconcile();save();go(lessonHref(l.id,index+1));};
    const explain=document.querySelector('#explain-more');
    if(explain) explain.onclick=()=>{
      const open=explain.getAttribute('aria-expanded')==='true';
      explain.setAttribute('aria-expanded',String(!open));document.querySelector('#explanation').hidden=open;
      explain.innerHTML=`${open?'Explain more':'Show less'} <span aria-hidden="true">${open?'+':'−'}</span>`;
    };
    bindSources();
  }
  let auxScreen=null;
  const href=(route,label,cls='')=>`<a href="#${route}"${cls?` class="${cls==='button'?'secondary':cls.replace('button ','')}"`:''}>${esc(label)}</a>`;
  const h1=title=>`<h1>${esc(title)}</h1>`;
  const memoryNote=()=>`<p class="muted">${storageOK?'Your answers and notes save on this device and can be included in a progress code.':'Your work is currently kept in this tab.'}</p>`;
  function refsHTML(refs){return refs.map(([code,ch,a,b])=>{const s=D.sources[code];return `<p><strong>${esc(s.title)}</strong> · edition ${s.edition} · chapter ${ch} · ${esc(D.headings[code+ch]||"")}<br>Printed pages ${a}–${b} · PDF viewer pages ${a+s.offset}–${b+s.offset} ${bookRef(code,a+s.offset,'Open reading')}</p>`;}).join('');}
  function extraSources(x){return (x.extraSources||[]).map(([label,url])=>`<p><a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a></p>`).join('');}
  const clinicalRefs=x=>`<details class="outline"><summary>ATI readings and supplemental sources</summary>${refsHTML(x.refs)}${extraSources(x)}</details>`;
  function figure(markup,caption='Six seconds. Small box = 0.04 s; large box = 0.20 s.'){
    return `<div class="ecg-panel"><div class="ecgframe" tabindex="0" role="region" aria-label="Rhythm strip, scroll horizontally if needed">${markup}</div><p class="ecg-caption">${esc(caption)} On a narrow screen, scroll the tracing sideways.</p><button class="secondary" data-zoom aria-pressed="false">Enlarge strip</button></div>`;
  }
  function wireZoom(){for(const btn of main.querySelectorAll('[data-zoom]'))btn.onclick=()=>{const frame=btn.closest('.ecg-panel').querySelector('.ecgframe');const on=frame.classList.toggle('zoomed');btn.setAttribute('aria-pressed',String(on));btn.textContent=on?'Fit strip':'Enlarge strip';};}
  function confidenceField(q,result){return `<label class="confidence" for="confidence">How sure are you?<select id="confidence" ${result?'disabled':''}><option value="" ${!state.confidence[q.id]?'selected':''}>Choose confidence</option><option value="confident" ${state.confidence[q.id]==='confident'?'selected':''}>I can explain my answer</option><option value="guessed" ${state.confidence[q.id]==='guessed'?'selected':''}>Guessed / uncertain — add to review</option></select></label>`;}
  function comparisonTable(topic){const [heads,rows]=D.comparisons[topic];return `<div class="table-scroll" tabindex="0" role="region" aria-label="Compare the patterns"><table><thead><tr>${heads.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((c,i)=>i?`<td>${esc(c)}</td>`:`<th scope="row">${esc(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;}
  function practiceLinks(unit){return `<section class="practice-links"><h2>Apply what you learned</h2><div class="button-row"><a class="secondary" href="#compare/${unit}">Compare the patterns</a><a class="primary" href="#lesson/CASE${unit}/0">Patient case</a>${unit===1?'<a class="secondary" href="#ecg">ECG strip practice</a>':''}</div></section>`;}
  function comparisonView(unit){
    current=null;sourceContext=null;activePath=pathMap.get('U'+unit);
    const topics=[...new Set(D.lessons.filter(l=>l.unit===unit&&D.comparisons[l.topic]).map(l=>l.topic))];
    main.innerHTML=`<a href="#path/U${unit}">${esc(activePath.name)}</a><h1>Compare the patterns</h1>${topics.map(t=>{const l=D.lessons.find(l=>l.topic===t);return `<section class="comparison"><h2>${esc(l.title.split(':')[0])}</h2>${comparisonTable(t)}<a href="${lessonHref(l.id)}">Revisit ${l.id} · ${esc(l.title)}</a></section>`;}).join('')}${practiceLinks(unit)}`;
  }
  function reviewExtras(){return `<section><h2>ECG strips to revisit</h2>${D.ecg.items.map((s,i)=>state.ecg[s.id]?.status==='review'?`<p><a href="#ecgstrip/${i}">Strip ${i+1}</a></p>`:'').join('')||'<p class="muted">No ECG strips are marked for review.</p>'}</section><section class="reflection"><h2>What will you notice next time?</h2><p>Use this reflection space for a missed or uncertain decision.</p>${[['question','Lesson / question / strip','input'],['clue','Finding I missed','textarea'],['action','My next action or reason','textarea'],['date','Retry date','input']].map(([k,label,tag])=>`<label for="reflection-${k}">${label}</label>`+(tag==='textarea'?`<textarea id="reflection-${k}" maxlength="10000">${esc(state.reflection[k]||'')}</textarea>`:`<input id="reflection-${k}" maxlength="10000" ${k==='date'?'type="date"':''} value="${esc(state.reflection[k]||'')}">`)).join('')}<p class="muted">If two options felt right: name the decision the stem asks you to make. Which finding changes the timing? What would make the other action appropriate later?</p></section>`;}
  function wireReflections(){for(const k of ['question','clue','action','date'])document.querySelector('#reflection-'+k).oninput=e=>{state.reflection[k]=e.target.value;save();};}
  function wrapECG(id){
    const item=D.ecg.items.find(s=>s.id===id);
    current=null;activePath=null;sourceContext={lesson:{...D.ecg,title:'ECG strip practice',pdfPage:item?`${item.pdfPractice} (practice), ${item.pdfAnswer} (answer)`:id==='ecg-compare'?D.ecg.comparisonPage:D.ecg.guidePage}};auxScreen=id;
    main.innerHTML='<div class="lesson-shell ecg-shell"><article class="study-card">'+main.innerHTML+sourceFooter()+'</article></div>';
    main.querySelectorAll('.actions,.btnrow').forEach(el=>el.classList.add('button-row'));
    main.querySelectorAll('button:not([class])').forEach(el=>el.classList.add('secondary'));
    const input=main.querySelector('#interpretation');if(input)input.maxLength=10000;
    bindSources();
  }
  function adultRoute(parts){
    const [v,id,step]=parts;
    if(v==='unit'&&pathMap.has('U'+id)){showPath('U'+id);return true;}
    if(v==='case'&&lessonMap.has('CASE'+id)){showLesson('CASE'+id,1+(step==='done'?3:Number(step)||0));return true;}
    if(v==='complete'&&lessonMap.has(id)){const l=lessonMap.get(id);showLesson(id,l.steps.length+l.checks.length);return true;}
    if(v==='ecgcare'){showLesson('ECGCARE',id==='done'?3:Number(id)||0);return true;}
    if(v==='compare'&&pathMap.has('U'+id)){comparisonView(Number(id));return true;}
    if(v==='ecg'){ecgHome();return true;}
    if(v==='ecgcompare'){ecgCompare();return true;}
    if(v==='ecgstrip'&&/^\d+$/.test(id)&&Number(id)<12){ecgStrip(Number(id));return true;}
    return false;
  }

function ecgHome(){
 main.innerHTML=href('path/U1','Renal & cardiovascular')+h1('Read a six-second rhythm strip')+'<p>Original simulated telemetry strips, adapted from the companion study PDF. The time grid stays proportional when you enlarge a strip.</p><article><h2>Find the atrial signal and the ventricular response</h2><p>The P wave is the small bump made when the atria activate. The QRS is the sharper group of waves made when the ventricles activate. The wider, rounded T wave after the QRS marks ventricular recovery.</p>'+figure(D.ecg.guide)+'<h2>1. Measure from the start of P to the start of QRS</h2><p>Each small box spans 0.04 s and each large box spans 0.20 s. On the marked beat, four small boxes span the PR interval: 4 × 0.04 = 0.16 s. The expected adult PR is 0.12–0.20 s, or three to five small boxes.</p><h2>2. Check whether each P leads to a QRS</h2><p>Move across the strip. If a P appears without a QRS, compare the PR intervals on the beats that did conduct. If the P waves and QRS complexes follow independent rhythms, look for AV dissociation.</p><h2>3. Estimate the rate and assess the patient</h2><p>Count QRS complexes within six seconds and multiply by 10 for the approximate ventricular rate. For atrial rate, count P waves. On a regular rhythm, you can also divide 300 by the number of large boxes between R waves. Check the patient’s pulse, blood pressure, breathing and alertness to decide how urgently to respond.</p></article><h2>Practice in order</h2><div class="actions lab-links">'+href('ecgcompare','1 · Compare AV blocks','button')+href('ecgstrip/0','2 · Try the 12 strips','button primary')+href('lesson/ECGCARE/0','3 · Bedside decisions','button')+'</div><details><summary>Choose a practice strip</summary>'+D.ecg.items.map((s,i)=>href('ecgstrip/'+i,'Strip '+(i+1)+(state.ecg[s.id]?.status==='understood'?' · reviewed':state.ecg[s.id]?.status==='review'?' · revisit':''),'lesson')).join('')+'</details>'+clinicalRefs(D.ecg)+memoryNote();wrapECG('ecg-guide');
}
function ecgCompare(){
 main.innerHTML=href('ecg','ECG practice')+h1('Which P wave loses its QRS?')+'<p>Trace the small P waves first. Then follow PR intervals across each pause.</p><article><h2>Mobitz I (Wenckebach)</h2>'+figure(D.ecg.mobitz1)+'<p>The delay grows from four to six to seven small boxes. The next P has no QRS. When conduction resumes, the PR is short again.</p></article><article><h2>Mobitz II</h2>'+figure(D.ecg.mobitz2)+'<p>The PR is four boxes on conducted beats on both sides of the blocked P. Both examples have a pause. What distinguishes them is the timing before and immediately after it.</p></article><article><h2>Three other patterns to recognize</h2><p><strong>First-degree block:</strong> Every P leads to a QRS with PR longer than five small boxes.</p><p><strong>Complete (third-degree) block:</strong> P waves and QRS complexes have independent timing. The apparent PR changes as the signals move past one another.</p><p><strong>2:1 AV block:</strong> Every other P conducts. With no consecutive conducted beats, this strip by itself cannot establish Mobitz I versus II.</p></article>'+clinicalRefs(D.ecg)+'<div class="actions">'+href('ecg','Reading method','button')+href('ecgstrip/0','Try the strips','button primary')+'</div>';wrapECG('ecg-compare');
}
function ecgStrip(n){window.AdultGuides?.unmount?.();
 const s=D.ecg.items[n],a=state.ecg[s.id]||{};state.last={mode:'ecg',index:n};save();
 main.innerHTML=href('ecg','ECG practice')+h1('Identify strip '+(n+1))+'<p class="steps">Strip '+(n+1)+' of 12 · interpret before revealing the answer</p>'+figure(s.blank)+'<p>'+esc(s.prompt)+'</p><label for="interpretation">Your rhythm and the feature that decided it</label><textarea id="interpretation" placeholder="Name the rhythm and describe the P waves, PR behavior, QRS complexes or rate that support it.">'+esc(a.text||'')+'</textarea><p class="note">This written response is self-checked against the annotated answer; it is not automatically graded.</p>'+(a.revealed?'<article><h2 class="answer-title">'+esc(s.name)+'</h2>'+figure(s.marked)+'<p><strong>'+esc(s.clue)+'</strong></p><p>'+esc(s.answer)+'</p><p>Compare the evidence with your response.</p><div class="actions"><button id="understood"'+(a.status==='understood'?' aria-pressed="true"':' aria-pressed="false"')+'>I can explain it</button><button id="revisit"'+(a.status==='review'?' aria-pressed="true"':' aria-pressed="false"')+'>Add to review</button><button id="retry-strip">Try again</button></div><p role="status">'+(a.status==='understood'?'Marked reviewed.':a.status==='review'?'Added to review.':'')+'</p></article>':'<div class="actions"><button id="reveal-strip" class="primary">Show annotated answer</button></div><p id="strip-message" role="status"></p>')+'<div class="btnrow">'+(n?href('ecgstrip/'+(n-1),'Previous strip','button'):href('ecgcompare','Compare blocks','button'))+(a.revealed?href(n===11?'lesson/ECGCARE/0':'ecgstrip/'+(n+1),n===11?'Try bedside decisions':'Next strip','button primary'):'')+'</div>'+clinicalRefs(D.ecg)+memoryNote();
 wrapECG(s.id);
 const input=document.getElementById('interpretation');input.oninput=()=>{state.ecg[s.id]={...state.ecg[s.id],text:input.value};save();};
 document.getElementById('reveal-strip')?.addEventListener('click',()=>{if(!input.value.trim()){document.getElementById('strip-message').textContent='Write your interpretation or the feature you are unsure about first.';return;}state.ecg[s.id]={...state.ecg[s.id],text:input.value,revealed:true};save();ecgStrip(n);wireZoom();});
 for(const [id,status] of [['understood','understood'],['revisit','review']])document.getElementById(id)?.addEventListener('click',()=>{state.ecg[s.id]={...state.ecg[s.id],status};save();ecgStrip(n);wireZoom();});
 document.getElementById('retry-strip')?.addEventListener('click',()=>{state.ecg[s.id]={text:'',revealed:false,status:a.status==='review'?'review':''};save();ecgStrip(n);wireZoom();});
}

  function answerValue(q,review) {
    const answers=review?state.review.answers:state.attempts;
    const drafts=review?state.review.drafts:state.drafts;
    return answers[q.id]?.value || drafts[q.id] || (q.fmt==='X'?q.rows.map(()=>[]):['M','O'].includes(q.fmt)?Array(q.key.length).fill(null):[]);
  }
  function feedback(q,result){
    if(!result)return '';
    if(customLabel(q))return clinicalFeedback(q,result);
    const review=current?.mode==='review';
    const explain = value => presentation.text(questionMap.get(q.id)?.lesson||indexByID.get(q.id).l,value);
    let reasons='';
    if(q.fmt==='M'){
      reasons=q.pairs.map((pair,i)=>`<section class="rationale"><h4>${i+1}. ${esc(pair[0])}</h4>${presentation.optionVerdict(result.value[i]===q.key[i],true)}<p><strong>You chose ${letter(result.value[i])}:</strong> ${esc(q.choices[result.value[i]])}</p><p><strong>Correct match ${letter(q.key[i])}:</strong> ${esc(q.choices[q.key[i]])}</p><p>${explain(pair[2])}</p></section>`).join('');
      const meanings=q.meanings||q.choices.map((c,i)=>q.pairs.find((p,j)=>q.key[j]===i)?.[2]||'');
      reasons+=`<section class="rationale"><h4>Compare every label</h4>${q.choices.map((c,i)=>`<p><strong>${letter(i)}. ${esc(c)}:</strong> ${explain(meanings[i])}</p>`).join('')}</section>`;
    }else if(q.fmt==='X'){
      reasons=q.rows.map((r,i)=>`<section class="rationale"><h4>Row ${i+1}. ${esc(r)}</h4>${q.choices.map((c,j)=>`<div class="rationale-option">${presentation.optionVerdict(q.key[i].includes(j),result.value[i].includes(j))}<p><strong>${letter(j)}. ${esc(c)}:</strong> ${q.key[i].includes(j)?'Select':'Do not select'}${result.value[i].includes(j)?' · You selected this':''}</p></div>`).join('')}<p>${explain(q.reasons[i])}</p></section>`).join('');
    }else if(q.fmt==='O'){
      reasons=q.key.map((v,i)=>`<section class="rationale"><h4>Position ${i+1}: ${letter(v)}. ${esc(q.choices[v])}</h4>${presentation.optionVerdict(result.value[i]===v,true)}<p>You placed ${letter(result.value[i])}. ${esc(q.choices[result.value[i]])} here.</p><p>${explain(q.reasons[v])}</p></section>`).join('');
    }else{
      reasons=q.choices.map((opt,i)=>`<section class="rationale"><h4>${letter(i)}. ${esc(opt)}</h4>${presentation.optionVerdict(q.key.includes(i),result.value.includes(i))}<p>${explain(q.reasons[i])}</p></section>`).join('');
    }
    return `<div class="feedback" id="answer-feedback" tabindex="-1" aria-label="Answer feedback">${presentation.summary(q,{...result,uncertain:state.confidence[q.id]==='guessed'},review)}${q.review?`<p><a href="${lessonHref(q.review)}">Revisit the related lesson · ${esc(q.review)}</a></p>`:''}<h3 class="rationale-heading">Why each option fits or doesn’t</h3>${q.reason?`<p>${explain(q.reason)}</p>`:''}${reasons}${citation(q)}</div>`;
  }
  function questionFields(q,value,result){
    return customLabel(q)?clinicalFields(q,value):presentation.questionFields(q,value,result);
  }
  function showQuestion(l,q,review) {
    const answers=review?state.review.answers:state.attempts;
    const result=answers[q.id],value=answerValue(q,review);
    const n=review?state.review.index+1:position(l,q)+1,total=review?state.review.queue.length:l.checks.length;
    current={...current,question:q};sourceContext={lesson:l,index:l.steps.length+position(l,q)};
    activePath=pathMap.get(l.path);
    const format=customLabel(q)|| (q.exclusive?'Matrix — classify each row':{M:'Matching',S:'Select two',A:'Select all that apply',X:'Matrix — select all that apply in each row',O:'Ordered response',C:'Choose one'}[q.fmt]||'Choose one');
    const help=customLabel(q)?clinicalHelp(q):q.exclusive?'Choose one classification in every row.':{M:'Choose one letter for each row. Follow the directions in the question.',S:'Select exactly two options, then check your answer.',A:'Select every correct option, then check your answer.',X:'Select every supported column in each row. More than one column may apply.',O:'Place every displayed action in order. Use each letter once.'}[q.fmt]||'Select one option, then check your answer.';
    const fields=questionFields(q,value,result);
    main.innerHTML=`<div class="lesson-shell">${lessonHeader(l,'Check',n,total,review)}<article class="study-card">${switchEdition(l,q,review)}<span class="check-format">${format}</span>${q.stage?`<p class="eyebrow">${esc(q.stage)}</p>`:""}${q.story?`<p class="case-story" data-highlight-block="chart">${esc(q.story)}</p>`:""}${q.id==="CASE1-Q1"?figure(D.caseStrip,"Six-second simulated strip. Count each QRS complex once."):""}<h2 id="question-title" class="question-title">${esc(q.stem)}</h2><p class="answer-help">${help}</p><form id="answer-form"><fieldset ${result?'disabled':''}><legend class="sr-only">${esc(q.stem)}</legend>${fields}${confidenceField(q,result)}</fieldset><div class="check-actions" ${result?'hidden':''}><button class="primary" type="submit" id="check-answer" ${core.ready(q,value)?'':'disabled'}>Check answer</button><span class="selection-status" aria-live="polite" id="selection-status"></span></div></form>${feedback(q,result)}${sourceFooter()}</article><nav class="lesson-nav" aria-label="Check navigation"><button class="secondary" id="back-step" type="button">Back</button><button class="primary" id="next-step" type="button" ${result?'':'disabled'}>${n===total?(review?'Finish review':'Finish lesson'):'Next'}</button></nav>${review?'<p class="muted">Your lesson progress is kept while you review.</p>':outline(l)}</div>`;
    const form=document.querySelector('#answer-form');
    function readInputs(){if(customLabel(q))return readClinical(form,q);if(q.fmt==='X')return q.rows.map((_,i)=>[...form.querySelectorAll(`input[data-row="${i}"]:checked`)].map(s=>Number(s.value)));if(['M','O'].includes(q.fmt))return [...form.querySelectorAll('select:not(#confidence)')].map(s=>s.value===''?null:Number(s.value));return [...form.querySelectorAll('input:checked')].map(s=>Number(s.value));}
    function updateSelection(){
      const val=readInputs(),drafts=review?state.review.drafts:state.drafts;
      drafts[q.id]=val;save();
      document.querySelector('#check-answer').disabled=!core.ready(q,val)||(q.confidence&&!state.confidence[q.id]);
      document.querySelector('#selection-status').textContent=q.confidence&&!state.confidence[q.id]?'Choose your confidence before checking.':q.fmt==='S'?`${val.length} of 2 selected`:q.fmt==='A'?`${val.length} selected`:core.ready(q,val)?'Ready to check':customLabel(q)?clinicalStatus(q,val):q.fmt==='O'?'Fill each position with a different letter.':q.fmt==='X'?(q.exclusive?'Choose one classification in every row.':'Choose at least one column in every row.'):'';
    }
    form.addEventListener('change',event=>{if(event.target.id==='confidence')state.confidence[q.id]=event.target.value;updateSelection();});
    if(q.fmt==='N')form.addEventListener('input',updateSelection);
    if(!result)updateSelection();
    form.onsubmit=event=>{
      event.preventDefault();const val=readInputs();
      if((review?state.review.answers:state.attempts)[q.id] || !core.ready(q,val)||(q.confidence&&!state.confidence[q.id]))return;
      const correct=core.score(q,val),a={value:val,correct,count:(state.attempts[q.id]?.count||0)+1};
      trackAnswer(q,a);
      state.attempts[q.id]=a;delete state.drafts[q.id];
      if(review){state.review.answers[q.id]=a;delete state.review.drafts[q.id];}
      state.confidence[q.id]=form.querySelector('#confidence').value;
      if(correct&&state.confidence[q.id]!=='guessed')state.missed=state.missed.filter(id=>id!==q.id);else if(!state.missed.includes(q.id))state.missed.push(q.id);
      reconcile();save();showQuestion(l,q,review);
      document.querySelector('#answer-feedback').focus({preventScroll:true});
      document.querySelector('#answer-feedback').scrollIntoView({block:'start',behavior:'auto'});
    };
    document.querySelector('#back-step').onclick=()=>{
      if(review)go(state.review.index?'#review/'+(state.review.index-1):'#review/missed');
      else go(lessonHref(l.id,current.index-1));
    };
    document.querySelector('#next-step').onclick=()=>{
      if(!(review?state.review.answers:state.attempts)[q.id])return;
      if(review)go(n===total?'#review-done':'#review/'+n);else go(lessonHref(l.id,current.index+1));
    };
    bindSources();
  }
  function firstUnfinished(l){
    const s=l.steps.findIndex(s=>!state.read[s.id]);if(s>=0)return s;
    const q=l.checks.findIndex(q=>!tried(q));return q>=0?l.steps.length+q:l.steps.length+l.checks.length;
  }
  function showRecap(l){reconcile();save();main.innerHTML=recap(l);bindSources();}
  function startReview(queue){
    const returnTo=state.last?.mode==='lesson'?state.last:state.review?.returnTo||null;
    state.review={queue:[...queue],index:0,drafts:{},answers:{},returnTo};state.study.resume='';state.last={mode:'review'};save();go('#review/0');
  }
  function showReview(index){
    if(!state.review || !Number.isInteger(index) || index<0 || index>=state.review.queue.length){go('#missed');return;}
    state.review.index=index;state.last={mode:'review'};save();
    const {lesson:l,question:q}=questionMap.get(state.review.queue[index]);
    current={mode:'review',lesson:l,index};showQuestion(l,q,true);
  }
  function finishReview(){
    if(!state.review){go('#missed');return;}
    const unfinished=state.review.queue.findIndex(id=>!state.review.answers[id]);
    if(unfinished>=0){go('#review/'+unfinished);return;}
    const count=state.review.queue.length,correct=Object.values(state.review.answers).filter(a=>a.correct).length;
    const lastQ=questionMap.get(state.review.queue[state.review.queue.length-1]);
    const returnTo=state.review.returnTo;
    state.review=null;
    const l=data.lessons.find(l=>!state.completed[l.id])||lastQ.lesson;
    state.last=returnTo||{mode:'lesson',lesson:l.id,index:firstUnfinished(l)};save();current=null;sourceContext=null;
    main.innerHTML=`<div class="stack"><section class="study-card box complete-card"><div class="complete-symbol" aria-hidden="true">✓</div><p class="eyebrow">Review complete</p><h1>Keep building on it.</h1><p>${correct} of ${count} ${count===1?'check':'checks'} correct this time.</p><p class="muted">${state.missed.length?`${state.missed.length} ${state.missed.length===1?'check remains':'checks remain'} in your review list.`:'Your missed-check list is clear.'}</p><div class="button-row"><a class="primary" href="${resumeHref()}">Continue studying</a><a class="secondary" href="#home">All paths</a>${state.missed.length?'<a class="secondary" href="#review/missed">Missed</a><a class="secondary" href="#review/guesses">Guessed</a>':''}</div></section></div>`;
  }
  function openSources(){
    const l=sourceContext?.lesson;
    let body='<p class="muted">Teaching and original practice questions follow your assigned ATI materials and the updated Adult II – Guided Learning PDF. Course topics are mapped by subject. Syllabus page numbers can differ from these ATI editions, especially in Mental Health. Simple Nursing is supplemental. Follow your current instructor and clinical protocols.</p>';
    if(l){
      body+=`<section class="source-entry"><h3>${esc(l.title||'ECG practice')}</h3>${l.pages?`<p>Study-path PDF viewer pages: teaching ${l.pages.learn}, practice ${l.pages.practice}, rationales ${l.pages.review}.</p><div class="smallrow">${bookRef('Guide',l.pages.learn,'Teaching')}${bookRef('Guide',l.pages.practice,'Practice')}${bookRef('Guide',l.pages.review,'Rationales')}</div>`:l.pdfPage?`<p>Study-path PDF viewer page ${l.pdfPage}.</p>`:''}${refsHTML(l.refs||[])}${extraSources(l)}</section>`;
    }else{
      body+='<section class="source-entry"><h3>Study-path PDF</h3><p>Adult II - Guided Learning.pdf · 292 pages</p><p>59 lessons, 341 lesson checks, five patient cases, and ECG practice. The cases and ECG bedside practice add 18 graded decisions.</p></section>';
      body+=Object.values(D.sources).map(s=>`<section class="source-entry"><h3>${esc(s.title)}</h3><p>ATI edition ${esc(s.edition)} · ${s.year}. Open a lesson’s Sources for its chapter and both printed and PDF viewer page ranges.</p></section>`).join('');
      body+='<section class="source-entry"><h3>Course map</h3><p>NUR 2261 21229 Adult Nursing II – Simple Syllabus.pdf. Unit groupings follow the syllabus; use the current course schedule for dates and additional clinical requirements.</p></section>';
    }
    body+='<section class="source-entry"><h3>About progress</h3><p>A lesson is complete after you read every teaching step and attempt every check. Review tracks missed or uncertain decisions. ECG written responses are self-checked, not automatically graded. Export progress to move your answers, highlights, lesson notes, ECG notes, and reflection to another device. Your theme stays local.</p></section>';
    const panel=document.querySelector('#sources-body');
    panel.innerHTML=body;
    window.AdultGuides?.appendSources(panel,l,auxScreen);
    dialog.showModal();
  }

  function bindSources(){
    document.querySelectorAll('.local-sources').forEach(b=>b.onclick=openSources);
    const id=auxScreen||current?.question?.id||current?.lesson?.steps[current.index]?.id||(current?.lesson?.id==='ECGCARE'?'ECGCARE-recap':null);
    window.AdultGuides?.mount(main,id);
    decorateCard(id);
    highlighter.mount(main.querySelector('.study-card'),id||screenID());
    readingBar.mount(main.querySelector('.lesson-shell .study-card'));
    wireZoom();

  }
  let address='home',routePieces=[];
  function render(route,reset=true){
    window.AdultGuides?.unmount?.();highlighter.unmount();
    if(modal.open)modal.close();if(dialog.open)dialog.close();
    current=null;activePath=null;sourceContext=null;auxScreen=null;extraID='';
    address=(typeof route==='string'?route:location.hash).replace(/^#/,'')||'home';
    const parts=routePieces=address.split('/'),[k,i,j]=parts;
    const number=x=>/^\d+$/.test(x)?Number(x):0;
    const group=['practice','ecg','ecgcompare','ecgstrip','test','formats'].includes(k)?'practice':['review','missed','review-done','fast'].includes(k)?'review':['library','chapters','compare','help','book'].includes(k)?'library':'home';
    $('#nav').innerHTML=[['home','My pathway','route'],['practice','Practice','clipboard-list'],['review','Review','rotate-ccw'],['library','Library','library-big']].map(([key,t,img])=>link(key,ic(img,17)+t,key===group?'active':'',key===group?'aria-current="page"':'')).join('');
    if(['lesson','case','complete','ecgcare','ecgstrip','review-done'].includes(k)||k==='review'&&/^\d+$/.test(i))state.study.resume='';
    if(k==='compare'){main.innerHTML=comparisonViewNew(i);wireTables(main);}
    else if(adultRoute(parts)){}
    else if(k==='lesson')showLesson(i,number(j));
    else if(k==='path')showPath(i);
    else if(k==='progress')main.innerHTML=checklist();
    else if(k==='chapters')main.innerHTML=chapterDirectory();
    else if(k==='practice'||k==='formats')main.innerHTML=practiceHome();
    else if(k==='fast')main.innerHTML=fastView(i,number(j));
    else if(k==='test')main.innerHTML=examView(i,number(j));
    else if(k==='review'&&/^\d+$/.test(i))showReview(+i);
    else if(k==='review-done')finishReview();
    else if(k==='review'||k==='missed')main.innerHTML=reviewPage(k==='missed'?'missed':Object.hasOwn(reviewTabs,i)?i:'missed',k==='missed'?i:j);
    else if(k==='book'){main.innerHTML=library('pages');openBooks('Guide',number(i)||1);}
    else if(k==='library'){main.innerHTML=library(Object.hasOwn(libTabs,i)?i:'index',j);mountLibrary();}
    else if(k==='help')main.innerHTML=guide();
    else main.innerHTML=dashboard();
    if(k==='test'||k==='fast'){
      const actions=main.querySelectorAll('.lesson-nav>a,.lesson-nav>button');
      if(actions.length===2){actions[0].id='back-step';actions[1].id='next-step';}
    }
    if(extraID){highlighter.mount(main.querySelector('.study-card'),extraID);wireZoom();}
    const filter=main.querySelector('[data-search="filter"]');if(filter?.value)filterItems(filter);
    document.body.classList.toggle('study-mode',!!main.querySelector('.lesson-shell'));
    if(reset){main.focus({preventScroll:true});window.scrollTo(0,0);}
    readingBar.mount(main.querySelector('.lesson-shell .study-card'),{reset});
    document.title=(main.querySelector('h1')?.textContent||'Adult Nursing II')+' · NUR 2261 Study Paths';
  }

  document.querySelector('#global-sources').onclick=openSources;
  document.querySelector('#refresh-app').onclick=()=>{
    save();if(!storageOK)return;
    const url=new URL(location.href);url.searchParams.set('refresh',String(Date.now()));
    location.replace(url.href);
  };
  document.querySelector('.skip').onclick=event=>{event.preventDefault();main.focus();};
  document.querySelector('#close-sources').onclick=()=>dialog.close();
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return;
    const key=event.key.toLowerCase();
    if(key!=='r' && key!=='e')return;
    const target=event.target instanceof Element?event.target:document.activeElement;
    if(target?.closest('input,select,textarea,[contenteditable],[role="textbox"],[role="combobox"],[role="listbox"],[role="menu"],[role="toolbar"],dialog'))return;
    if(document.querySelector('dialog[open]') || window.getSelection()?.toString())return;
    if(!main.querySelector('.lesson-shell'))return;
    if(key==='r'){
      const toggle=document.querySelector('#reading-bar-toggle');
      if(toggle.hidden || !toggle.getClientRects().length)return;
      event.preventDefault();
      const wasEnabled=toggle.getAttribute('aria-pressed')==='true';
      toggle.click();
      if(wasEnabled)toggle.focus({preventScroll:true});
    }else{
      const terms=main.querySelector('.study-card details.terms');
      const explain=main.querySelector('.study-card #explain-more');
      const hasTerms=terms && terms.getClientRects().length;
      const hasExplanation=explain && explain.getClientRects().length;
      if(!hasTerms && !hasExplanation)return;
      event.preventDefault();
      // Expand without moving focus away from the reading bar or collapsing
      // sections that are already open. High-yield slides use Explain more.
      if(hasTerms)terms.open=true;
      if(hasExplanation && explain.getAttribute('aria-expanded')!=='true')explain.click();
    }
  });
  window.addEventListener('hashchange',render);
  window.addEventListener('storage',event=>{
    if(event.key===STORAGE_KEY){
      try{
        const incoming=window.StudyTransfer.validate(JSON.parse(event.newValue),data);
        applyingStoredProgress=true;state=incoming;render();
      }catch(error){/* Keep this tab's valid state if another writer is malformed. */}
      finally{applyingStoredProgress=false;}
    }
  });
const icons={"apple":"<path d=\"M12 6.528V3a1 1 0 0 1 1-1h0\"/><path d=\"M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21\"/>","search":"<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>","moon":"<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\"/>","sun":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2\"/><path d=\"M12 20v2\"/><path d=\"m4.93 4.93 1.41 1.41\"/><path d=\"m17.66 17.66 1.41 1.41\"/><path d=\"M2 12h2\"/><path d=\"M20 12h2\"/><path d=\"m6.34 17.66-1.41 1.41\"/><path d=\"m19.07 4.93-1.41 1.41\"/>","settings-2":"<path d=\"M14 17H5\"/><path d=\"M19 7h-9\"/><circle cx=\"17\" cy=\"17\" r=\"3\"/><circle cx=\"7\" cy=\"7\" r=\"3\"/>","arrow-right":"<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>","arrow-left":"<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>","chevron-right":"<path d=\"m9 18 6-6-6-6\"/>","chevron-left":"<path d=\"m15 18-6-6 6-6\"/>","chevron-down":"<path d=\"m6 9 6 6 6-6\"/>","chevron-up":"<path d=\"m18 15-6-6-6 6\"/>","check":"<path d=\"M20 6 9 17l-5-5\"/>","circle-check":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m9 12 2 2 4-4\"/>","check-check":"<path d=\"M18 6 7 17l-5-5\"/><path d=\"m22 10-7.5 7.5L13 16\"/>","circle":"<circle cx=\"12\" cy=\"12\" r=\"10\"/>","circle-dot":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>","bookmark":"<path d=\"M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z\"/>","bookmark-check":"<path d=\"M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z\"/><path d=\"m9 10 2 2 4-4\"/>","flag":"<path d=\"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528\"/>","info":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4\"/><path d=\"M12 8h.01\"/>","notebook-pen":"<path d=\"M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4\"/><path d=\"M2 6h4\"/><path d=\"M2 10h4\"/><path d=\"M2 14h4\"/><path d=\"M2 18h4\"/><path d=\"M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z\"/>","list-filter":"<path d=\"M2 5h20\"/><path d=\"M6 12h12\"/><path d=\"M9 19h6\"/>","star":"<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>","book-open":"<path d=\"M12 7v14\"/><path d=\"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z\"/>","book-open-check":"<path d=\"M12 21V7\"/><path d=\"m16 12 2 2 4-4\"/><path d=\"M22 6V4a1 1 0 0 0-1-1h-5a4 4 0 0 0-4 4 4 4 0 0 0-4-4H3a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6a1 1 0 0 0 1-1v-1.3\"/>","library-big":"<rect width=\"8\" height=\"18\" x=\"3\" y=\"3\" rx=\"1\"/><path d=\"M7 3v18\"/><path d=\"M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z\"/>","graduation-cap":"<path d=\"M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z\"/><path d=\"M22 10v6\"/><path d=\"M6 12.5V16a6 3 0 0 0 12 0v-3.5\"/>","stethoscope":"<path d=\"M11 2v2\"/><path d=\"M5 2v2\"/><path d=\"M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1\"/><path d=\"M8 15a6 6 0 0 0 12 0v-3\"/><circle cx=\"20\" cy=\"10\" r=\"2\"/>","notepad-text":"<path d=\"M8 2v4\"/><path d=\"M12 2v4\"/><path d=\"M16 2v4\"/><rect width=\"16\" height=\"18\" x=\"4\" y=\"4\" rx=\"2\"/><path d=\"M8 10h6\"/><path d=\"M8 14h8\"/><path d=\"M8 18h5\"/>","clipboard-list":"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"M12 11h4\"/><path d=\"M12 16h4\"/><path d=\"M8 11h.01\"/><path d=\"M8 16h.01\"/>","layers":"<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>","target":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"6\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>","chart-no-axes-column":"<path d=\"M5 21v-6\"/><path d=\"M12 21V3\"/><path d=\"M19 21V9\"/>","chart-pie":"<path d=\"M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z\"/><path d=\"M21.21 15.89A10 10 0 1 1 8 2.83\"/>","file-text":"<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>","pencil-line":"<path d=\"M13 21h8\"/><path d=\"m15 5 4 4\"/><path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/>","panel-left":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M9 3v18\"/>","menu":"<path d=\"M4 5h16\"/><path d=\"M4 12h16\"/><path d=\"M4 19h16\"/>","arrow-up-right":"<path d=\"M7 7h10v10\"/><path d=\"M7 17 17 7\"/>","circle-play":"<path d=\"M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z\"/><circle cx=\"12\" cy=\"12\" r=\"10\"/>","triangle-alert":"<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>","octagon-alert":"<path d=\"M12 16h.01\"/><path d=\"M12 8v4\"/><path d=\"M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z\"/>","eye":"<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","eye-off":"<path d=\"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49\"/><path d=\"M14.084 14.158a3 3 0 0 1-4.242-4.242\"/><path d=\"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143\"/><path d=\"m2 2 20 20\"/>","play":"<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>","x":"<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>","plus":"<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>","minus":"<path d=\"M5 12h14\"/>","refresh-cw":"<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>","rotate-ccw":"<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/><path d=\"M3 3v5h5\"/>","repeat-2":"<path d=\"m2 9 3-3 3 3\"/><path d=\"M13 18H7a2 2 0 0 1-2-2V6\"/><path d=\"m22 15-3 3-3-3\"/><path d=\"M11 6h6a2 2 0 0 1 2 2v10\"/>","download":"<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>","upload":"<path d=\"M12 3v12\"/><path d=\"m17 8-5-5-5 5\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/>","copy":"<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>","circle-alert":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"12\" x2=\"12\" y1=\"8\" y2=\"12\"/><line x1=\"12\" x2=\"12.01\" y1=\"16\" y2=\"16\"/>","calendar":"<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/>","clock-3":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6h4\"/>","timer":"<line x1=\"10\" x2=\"14\" y1=\"2\" y2=\"2\"/><line x1=\"12\" x2=\"15\" y1=\"14\" y2=\"11\"/><circle cx=\"12\" cy=\"14\" r=\"8\"/>","highlighter":"<path d=\"m9 11-6 6v3h9l3-3\"/><path d=\"m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4\"/>","message-square":"<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"/>","quote":"<path d=\"M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z\"/><path d=\"M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z\"/>","monitor":"<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>","smartphone":"<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>","heart-pulse":"<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/><path d=\"M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27\"/>","brain":"<path d=\"M12 18V5\"/><path d=\"M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4\"/><path d=\"M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5\"/><path d=\"M17.997 5.125a4 4 0 0 1 2.526 5.77\"/><path d=\"M18 18a4 4 0 0 0 2-7.464\"/><path d=\"M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517\"/><path d=\"M6 18a4 4 0 0 1-2-7.464\"/><path d=\"M6.003 5.125a4 4 0 0 0-2.526 5.77\"/>","pill":"<path d=\"m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z\"/><path d=\"m8.5 8.5 7 7\"/>","pill-bottle":"<path d=\"M18 11h-4a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h4\"/><path d=\"M6 7v13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7\"/><rect width=\"16\" height=\"5\" x=\"4\" y=\"2\" rx=\"1\"/>","shield-check":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>","syringe":"<path d=\"m18 2 4 4\"/><path d=\"m17 7 3-3\"/><path d=\"M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5\"/><path d=\"m9 11 4 4\"/><path d=\"m5 19-3 3\"/><path d=\"m14 4 6 6\"/>","bone":"<path d=\"M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5l-7 7c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z\"/>","venus":"<path d=\"M12 15v7\"/><path d=\"M9 19h6\"/><circle cx=\"12\" cy=\"9\" r=\"6\"/>","leaf":"<path d=\"M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z\"/><path d=\"M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12\"/>","droplet":"<path d=\"M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z\"/>","shield-plus":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"M9 12h6\"/><path d=\"M12 9v6\"/>","activity":"<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\"/>","dna":"<path d=\"m10 16 1.5 1.5\"/><path d=\"m14 8-1.5-1.5\"/><path d=\"M15 2c-1.798 1.998-2.518 3.995-2.807 5.993\"/><path d=\"m16.5 10.5 1 1\"/><path d=\"m17 6-2.891-2.891\"/><path d=\"M2 15c6.667-6 13.333 0 20-6\"/><path d=\"m20 9 .891.891\"/><path d=\"M3.109 14.109 4 15\"/><path d=\"m6.5 12.5 1 1\"/><path d=\"m7 18 2.891 2.891\"/><path d=\"M9 22c1.798-1.998 2.518-3.995 2.807-5.993\"/>","microscope":"<path d=\"M6 18h8\"/><path d=\"M3 22h18\"/><path d=\"M14 22a7 7 0 1 0 0-14h-1\"/><path d=\"M9 14h2\"/><path d=\"M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z\"/><path d=\"M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3\"/>","hand-heart":"<path d=\"M11 14h2a2 2 0 0 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16\"/><path d=\"m14.45 13.39 5.05-4.694C20.196 8 21 6.85 21 5.75a2.75 2.75 0 0 0-4.797-1.837.276.276 0 0 1-.406 0A2.75 2.75 0 0 0 11 5.75c0 1.2.802 2.248 1.5 2.946L16 11.95\"/><path d=\"m2 15 6 6\"/><path d=\"m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a1 1 0 0 0-2.75-2.91\"/>","wind":"<path d=\"M12.8 19.6A2 2 0 1 0 14 16H2\"/><path d=\"M17.5 8a2.5 2.5 0 1 1 2 4H2\"/><path d=\"M9.8 4.4A2 2 0 1 1 11 8H2\"/>","flask-conical":"<path d=\"M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2\"/><path d=\"M6.453 15h11.094\"/><path d=\"M8.5 2h7\"/>","zap":"<path d=\"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z\"/>","lightbulb":"<path d=\"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5\"/><path d=\"M9 18h6\"/><path d=\"M10 22h4\"/>","hospital":"<path d=\"M12 7v4\"/><path d=\"M14 21v-3a2 2 0 0 0-4 0v3\"/><path d=\"M14 9h-4\"/><path d=\"M18 11h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2\"/><path d=\"M18 21V5a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16\"/>","clipboard-check":"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"m9 14 2 2 4-4\"/>","file-down":"<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M12 18v-6\"/><path d=\"m9 15 3 3 3-3\"/>","list-checks":"<path d=\"M13 5h8\"/><path d=\"M13 12h8\"/><path d=\"M13 19h8\"/><path d=\"m3 17 2 2 4-4\"/><path d=\"m3 7 2 2 4-4\"/>","list-ordered":"<path d=\"M11 5h10\"/><path d=\"M11 12h10\"/><path d=\"M11 19h10\"/><path d=\"M4 4h1v5\"/><path d=\"M4 9h2\"/><path d=\"M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02\"/>","headphones":"<path d=\"M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3\"/>","square-pen":"<path d=\"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7\"/><path d=\"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z\"/>","pen-line":"<path d=\"M13 21h8\"/><path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/>","map":"<path d=\"M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z\"/><path d=\"M15 5.764v15\"/><path d=\"M9 3.236v15\"/>","route":"<circle cx=\"6\" cy=\"19\" r=\"3\"/><path d=\"M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15\"/><circle cx=\"18\" cy=\"5\" r=\"3\"/>","book-marked":"<path d=\"M10 2v8l3-3 3 3V2\"/><path d=\"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20\"/>","layout-grid":"<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\"/>","audio-lines":"<path d=\"M2 10v3\"/><path d=\"M6 6v11\"/><path d=\"M10 3v18\"/><path d=\"M14 8v7\"/><path d=\"M18 5v13\"/><path d=\"M22 10v3\"/>","folders":"<path d=\"M20 5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h2.5a1.5 1.5 0 0 1 1.2.6l.6.8a1.5 1.5 0 0 0 1.2.6z\"/><path d=\"M3 8.268a2 2 0 0 0-1 1.738V19a2 2 0 0 0 2 2h11a2 2 0 0 0 1.732-1\"/>","chevrons-up-down":"<path d=\"m7 15 5 5 5-5\"/><path d=\"m7 9 5-5 5 5\"/>","video":"<path d=\"m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5\"/><rect x=\"2\" y=\"6\" width=\"14\" height=\"12\" rx=\"2\"/>","heart":"<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/>","expand":"<path d=\"m15 15 6 6\"/><path d=\"m15 9 6-6\"/><path d=\"M21 16v5h-5\"/><path d=\"M21 8V3h-5\"/><path d=\"M3 16v5h5\"/><path d=\"m3 21 6-6\"/><path d=\"M3 8V3h5\"/><path d=\"M9 9 3 3\"/>","shrink":"<path d=\"m15 15 6 6m-6-6v4.8m0-4.8h4.8\"/><path d=\"M9 19.8V15m0 0H4.2M9 15l-6 6\"/><path d=\"M15 4.2V9m0 0h4.8M15 9l6-6\"/><path d=\"M9 4.2V9m0 0H4.2M9 9 3 3\"/>","settings":"<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","external-link":"<path d=\"M15 3h6v6\"/><path d=\"M10 14 21 3\"/><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/>","badge-check":"<path d=\"M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z\"/><path d=\"m9 12 2 2 4-4\"/>","folder-open":"<path d=\"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2\"/>","circle-x":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m15 9-6 6\"/><path d=\"m9 9 6 6\"/>","calendar-check":"<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/><path d=\"m9 16 2 2 4-4\"/>","chevrons-down":"<path d=\"m7 6 5 5 5-5\"/><path d=\"m7 13 5 5 5-5\"/>","chevrons-up":"<path d=\"m17 11-5-5-5 5\"/><path d=\"m17 18-5-5-5 5\"/>","arrow-down":"<path d=\"M12 5v14\"/><path d=\"m19 12-7 7-7-7\"/>","toggle-right":"<circle cx=\"15\" cy=\"12\" r=\"3\"/><rect width=\"20\" height=\"14\" x=\"2\" y=\"5\" rx=\"7\"/>"};
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)],modal=$('#modal');
  const h=v=>esc(v??''),text=v=>h(v).replace(/\n/g,'<br>'),pad=n=>String(n).padStart(2,'0');
  const ic=(n,w=18)=>`<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[n]||icons['book-open']}</svg>`;
  const link=(r,t,c='',attrs='')=>`<a class="${c}" href="#${h(r)}" ${attrs}>${t}</a>`;
  const act=(r,t,c='btn',attrs='')=>`<button type="button" class="${c}" data-action="${h(r)}" ${attrs}>${t}</button>`;
  const count=(items,fn)=>items.filter(fn).length, pct=(a,b)=>b?Math.round(100*a/b):0;
  const meter=(n,t)=>`<span class="meter"><i style="width:${pct(n,t)}%"></i></span>`;
  const head=(over,title,sub='')=>`<div class="pagehead"><div class="over">${h(over)}</div><h1>${h(title)}</h1>${sub?`<p>${h(sub)}</p>`:''}</div>`;
  const arrow=(r,title,sub='',icon='book-open',mark='')=>link(r,`<span class="badgeicon">${ic(icon,20)}</span><span class="flex"><strong>${text(title)}</strong>${sub?`<small>${text(sub)}</small>`:''}</span>${mark}${ic('chevron-right',17)}`,'item');
  const box=(title,body,extra='')=>`<section class="box ${extra}"><h2>${h(title)}</h2>${body}</section>`;
  const detail=(title,body,open=false)=>`<details ${open?'open':''}><summary>${title}</summary><div class="inside">${body}</div></details>`;
  const back=(route,label)=>link(route,ic('arrow-left',16)+' '+h(label),'crumb');
  const tabs=(map,key,path)=>`<div class="tabs">${Object.entries(map).map(([id,t])=>link(path+'/'+id,h(t),id===key?'active':'',id===key?'aria-current="page"':'')).join('')}</div>`;
  const ls=paths.flatMap(pathLessons), classes=ls.filter(l=>l.path!=='CJ'), clinical=ls.filter(l=>l.path==='CJ'), qs=ls.flatMap(l=>l.checks);
  const study=()=>state.study, done=l=>core.lessonComplete(l,state), tried=q=>!!state.attempts[credit(q).id];
  const here=(l,i=0)=>'lesson/'+l.id+'/'+i, resume=l=>here(l,firstUnfinished(l)), label=(l,i)=>l.steps[i]?presentation.title(l.steps[i]):l.checks[i-l.steps.length]?'Check '+(i-l.steps.length+1):'Lesson summary';
  const indexByID=new Map(), chapters=new Map(),sections=[], allTerms=[];
  const sectionIcons=['heart-pulse','brain','wind','shield-plus','syringe','stethoscope'];
  const topicNames=['','Fluid volume','Potassium','Acid–base balance','Kidney dysfunction','Dialysis and transplant','ECG and rhythm recognition','Coronary ischemia','Heart failure',
    'GI bleeding, motility and inflammation','Blood disorders, transfusions and anemia','Stroke and neurologic protection','Psychosis and antipsychotic care',
    'Substance use and withdrawal','Breathing, chest drainage and COPD','Respiratory emergencies','Limb injuries and orthopedic care','HIV and autoimmunity',
    'Shock, sepsis and MODS','Hepatic and biliary disorders','Diabetes insipidus and SIADH','Thyroid, adrenal and hyperglycemic emergencies','Burns and recovery',
    'Emergency and disaster triage','Medication and infusion calculations','Delegation','Bedside procedures and IV care'];
  for(const [p,path] of paths.entries()){
    const groups=[];
    for(const l of pathLessons(path)){
      const id=l.path==='CJ'?l.id:l.id.slice(0,2);
      let g=groups.find(a=>a.id===id);
      if(!g){
        g={id,path,number:groups.length+1,lessons:[],title:topicNames[+id]||l.title.split(':')[0]};
        groups.push(g);sections.push(g);
      }
      g.lessons.push(l);
      indexByID.set(l.id,{l,i:0,route:here(l),title:l.title});
      [...l.steps,...l.checks,{id:l.id+'-recap'}].forEach((item,i)=>indexByID.set(item.id,{l,i,route:here(l,i),title:l.title+' · '+label(l,i)}));
      for(const row of l.refs||[]){
        const [code,num,a,b]=row,id=code+num;
        if(!chapters.has(id))chapters.set(id,{id,code,num,title:D.headings[id]||D.sources[code]?.title||code,refs:[]});
        chapters.get(id).refs.push({l,a,b});
      }
      for(const [word,meaning]of l.terms||[])allTerms.push({word,meaning,l});
    }
    path.groups=groups;path.n=p+1;
  }
  for(const q of qs.filter(q=>q.original)){
    const prev=indexByID.get(q.id);
    indexByID.set(q.original,{...prev,route:prev.route+'/v1',title:prev.title+' · Previous edition'});
    indexByID.set(q.id,{...prev,route:prev.route+'/v2'});
  }
  for(const q of data.transfer){
    const id=q.id.slice(0,2),n=Number(q.id.slice(2));
    indexByID.set(q.id,{l:lessonMap.get(q.review),i:0,route:'test/'+id+'/'+(n-1),title:({TA:'Transfer A',TB:'Transfer B',TC:'Unfolding case'})[id]+' · Decision '+n});
  }
  const groupOf=l=>sections.find(g=>g.lessons.includes(l));
  const groupDone=g=>g.lessons.every(done);
  const shortName=l=>l.id+' · '+l.title;
  const groupFirst=g=>g.lessons.find(l=>!done(l))||g.lessons[0];
  for(const [i,x] of D.ecg.items.entries())indexByID.set(x.id,{route:'ecgstrip/'+i,title:'ECG practice · Strip '+(i+1)});
  indexByID.set('ecg-guide',{route:'ecg',title:'ECG interpretation guide'});
  indexByID.set('ecg-compare',{route:'ecgcompare',title:'Compare heart blocks'});
  const firstStep=()=>resume(ls.find(l=>!done(l))||ls[0]);
  const progressRow=l=>{
    const p=core.progress(l,state);
    return arrow(done(l)?here(l):resume(l),shortName(l),p.ideas+' / '+l.steps.length+' steps · '+p.checks+' / '+l.checks.length+' checks',done(l)?'circle-check':'book-open');
  };
  function pathCards(){
    const active=lessonMap.get(state.last?.lesson)?.path||ls.find(l=>!done(l))?.path;
    return `<section class="courses"><div class="split sectionhead"><h2>Learning paths</h2><div class="row">${link('chapters',ic('book-open',16)+' ATI chapter index','plain')}${link('progress',ic('list-checks',16)+' Full path checklist','plain')}</div></div>
    <div class="courses-list">${paths.map((p,i)=>{
      const stats=pathStats(p),finished=count(p.groups,groupDone),items=pathLessons(p);
      return link('path/'+p.id,`<span class="unitico">${ic(finished===p.groups.length?'circle-check':sectionIcons[i],24)}</span><span class="flex"><span class="over">Path ${pad(i+1)}${p.id===active?' · Current':''}</span><strong>${h(p.name)}</strong><span class="path-aim">${h(p.description)}</span><span class="path-stat">${finished} / ${p.groups.length} sections · ${count(items,done)} / ${items.length} ${p.id==='CJ'?'activities':'lessons'}</span>${meter(stats.done,stats.total)}</span>${ic('chevron-right',19)}`,'box unit pathway color'+(i%5)+(p.id===active?' current-path':''));
    }).join('')}</div></section>`;
  }
  function dashboard(){
    const total=count(classes,done),answered=qs.map(credit).filter(tried),misses=qs.flatMap(versions).filter(q=>state.attempts[q.id]&&!state.attempts[q.id].correct),first=answered.map(q=>q.original&&state.attempts[q.original]?original(q):q).filter(q=>Object.hasOwn(study().first,q.id)||state.attempts[q.id].count===1);
    const firstCorrect=count(first,q=>study().first[q.id]??state.attempts[q.id].correct);
    const stat=(k,v,r)=>r?link(r,`<span>${k}</span><b>${v} ${ic('chevron-right',15)}</b>`,'stat'):`<div class="stat"><span>${k}</span><b>${v}</b></div>`;
    const saved=study().resume||resumeHref().slice(1),started=!!(study().resume||state.last);
    const where=study().resume?specialLabel(study().resume):state.last?resumeLabel():'Path 1 · '+paths[0].name;
    const audit=location.protocol==='file:'?'Adult%20II%20-%20Coverage%20and%20Sources.html':'audit.html';
    return `<div class="hero"><div class="hero-text"><div class="hero-over"><i></i> NUR 2261 · Guided study</div>
      <h1>Adult Nursing II</h1><div class="hero-sub">6 paths <i></i> 59 guided lessons <i></i> 359 checks</div>
      <div class="row hero-action">${link(started?saved:firstStep(),(started?'Continue studying':'Start studying')+ic('arrow-right',19),'btn gold')}<span>${h(where)}</span></div></div>${$('#hero').innerHTML}</div>
      ${!started&&!answered.length&&(window.navigator?.standalone||window.matchMedia?.('(display-mode: standalone)').matches)?`<div class="home-transfer"><b>Already studying in Safari?</b> This Home Screen app can have separate progress. In your original copy, use Settings and progress to save a backup first. <br>${act('settings','Move progress','plain')}</div>`:''}
      <div class="homepage">${pathCards()}<aside class="home-side"><div class="box progress"><div class="split"><h2>Your progress</h2>${ic('chart-no-axes-column',20)}</div>
      <div class="ringrow"><div class="ring" style="--deg:${360*total/classes.length}deg"><b>${pct(total,classes.length)}%</b></div><div><strong>${total} <span>/ 59</span></strong><small>Lessons complete</small></div></div>
      ${stat('Sections studied',count(sections,groupDone)+' / '+sections.length,'progress')}
      ${stat('Checks answered',answered.length+' / '+qs.length)}
      ${stat('First-try accuracy',first.length?pct(firstCorrect,first.length)+'%':'—')}
      ${stat('Missed checks',misses.length,'review/missed')}</div>
      <div class="box shortcuts"><h2>Study tools</h2><a class="item" href="${audit}" target="_blank" rel="noopener"><span class="badgeicon">${ic('list-checks',20)}</span><span class="flex"><strong>Teaching audit</strong><small>Coverage by lesson and source</small></span>${ic('arrow-up-right',16)}</a>
      ${arrow('review/connections','Cumulative checks','Mix questions across paths','rotate-ccw')}
      ${arrow('review/decisions','Path decisions','Clinical judgment and patient cases','route')}
      ${arrow('review/notes','My notes',(Object.keys(state.notes).length+Object.keys(study().pages).length)+' saved','notebook-pen')}
      ${arrow('review/highlights','Highlights',Object.keys(state.highlights).length+' screens','highlighter')}
      ${arrow('compare','Compare lessons','Cover columns and test recall','layers')}
      ${arrow('review/journal','Reflection log','Missed cues and next steps','notebook-pen')}
      ${arrow('library/coverage','ATI reading log',count([...chapters.keys()],k=>study().reading['read-'+k])+' / '+chapters.size+' chapters read','book-open-check')}
      ${arrow('fast','Fast review','Recall prompts by path','zap')}
      ${arrow('library/index','Topic index','Browse concepts and skills','book-open')}
      ${arrow('practice','Mixed practice','Two blocks, five cases and ECGs','clipboard-list')}
      ${filmProgress()}${arrow('help','How to study','Coverage and study tools','circle-help')}</div>
      <div class="fine">NUR 2261 · Independent study. ${link('library/coverage','ATI editions and coverage','inline')}</div></aside></div>`;
  }
  function pathPage(p){
    if(!p)return dashboard();
    const items=pathLessons(p),open=items.find(l=>!done(l)),saved=state.pathLast[p.id],next=open?resume(open):here(items[0]),target=saved?here(lessonMap.get(saved.lesson),saved.index):next;
    const st=pathStats(p),i=p.n-1,caption=count(p.groups,groupDone)+' / '+p.groups.length+' sections';
    return back('home','All paths')+head('Path '+p.n+' of '+paths.length,p.name,p.description)+`<div class="path-grid"><section class="stack">${p.groups.map(g=>{
      const l=groupFirst(g),finished=groupDone(g),started=g.lessons.some(x=>core.progress(x,state).done);
      return `<div class="box path-section"><div class="over">${p.n}.${g.number} · ${finished?'Studied':started?'In progress':'Not started'}</div><h2>${h(g.title)}</h2><p>${h(g.lessons[0].goal||g.lessons[0].focus||p.description)}</p>
      <div class="smallrow">${link(resume(l),(finished?'Revisit':started?'Continue':'Begin')+ic('arrow-right',16),'btn subtle')}${started?link(here(g.lessons[0]),'From the start','plain'):''}${D.comparisons[g.id]?link('compare/'+g.id,'Compare','plain'):''}</div>
      ${detail('Section outline',g.lessons.map(progressRow).join(''))}</div>`;
    }).join('')}</section><aside class="stack"><div class="box"><h2>${caption}</h2>${meter(st.done,st.total)}<p>${h(lessonMap.get(saved?.lesson)?.title||open?.title||p.name)}</p>
      ${link(target,(saved?'Resume':'Start path')+ic('arrow-right',16),'btn')}
      ${target!==next&&open?link(next,'First unfinished step','plain'):''}${filmProgress(p)}</div>
      <div class="box">${i?arrow('path/'+paths[i-1].id,paths[i-1].name,'Previous path','arrow-left'):''}${paths[i+1]?arrow('path/'+paths[i+1].id,paths[i+1].name,'Next path','arrow-right'):''}
      ${arrow('progress','Full path checklist','Find unfinished steps','list-checks')}${arrow('chapters','ATI chapter index','All assigned chapters')}
      ${p.id==='U1'||p.id==='CJ'?arrow('ecg','ECG strip practice','12 rhythm strips','activity'):''}</div>
      ${p.supplement?.length?box('Course notes',p.supplement.map(x=>`<p>${text(x)}</p>`).join('')):''}</aside></div>`;
  }

  function checklist(){
    return head('Study progress','Full path checklist','Resume the first unfinished step or jump to a lesson. Completion tracks reading and attempts. Accuracy is shown separately.')+
    `<div class="smallrow">${link(firstStep(),'First unfinished step'+ic('arrow-right',16),'btn')}${link('library/coverage','ATI reading log','plain')}</div>
    <div class="box checklist">${paths.map(p=>detail(h(p.name)+' · '+count(pathLessons(p),done)+' / '+p.lessonIds.length,pathLessons(p).map(progressRow).join(''),p.id===(ls.find(l=>!done(l))?.path||paths[0].id))).join('')}</div>`;
  }
  function screenID(){
    const l=current?.lesson;
    return auxScreen||current?.question?.id||l?.steps[current.index]?.id||(l?l.id+'-recap':'');
  }
  const steplink=(route,t,marker,active)=>link(route,`<span>${marker}</span><span class="flex">${h(t)}</span>`,'steplink '+(active?'here':''),active?'aria-current="step"':'');
  function sideList(l,i,review){
    if(review)return `<div class="side-title">Review queue</div>${state.review.queue.map((q,j)=>steplink('review/'+j,'Check '+(j+1),state.review.answers[q]?ic('check',13):j+1,j===i)).join('')}`;
    if(!l)return `<div class="side-title">ECG practice</div>${[...['ecg-guide','ecg-compare'],...D.ecg.items.map(x=>x.id)].map((id,j)=>steplink(indexByID.get(id).route,indexByID.get(id).title.replace('ECG practice · ',''),state.ecg[id]?.status==='understood'?ic('check',13):j+1,auxScreen===id)).join('')}`;
    const prog=core.progress(l,state);
    return `<div class="side-title">Lesson ${l.id}</div>${meter(prog.done,prog.total)}<p class="fine">${prog.done} of ${prog.total} complete</p>
    ${[...l.steps,...l.checks,{id:l.id+'-recap'}].map((s,j)=>steplink(here(l,j),label(l,j),state.read[s.id]||tried(s)||done(l)&&j===prog.total?ic('check',14):j+1,j===i)).join('')}
    <div class="side-links">${l.terms?.length?act('terms',ic('graduation-cap',16)+' Lesson glossary','plain'):''}${D.comparisons[groupOf(l).id]?link('compare/'+groupOf(l).id,ic('layers',16)+' Compare','plain'):''}${link('path/'+l.path,ic('list-ordered',16)+' All lessons','plain')}</div>`;
  }
  function star(id){
    const saved=!!study().stars[id];
    return act('star:'+id,ic(saved?'bookmark-check':'bookmark',17)+(saved?'Saved':'Save'),'plain starmark','aria-pressed="'+saved+'"');
  }
  function decorateCard(id){
    const shell=main.querySelector('.lesson-shell'), card=shell?.querySelector('.study-card');
    if(!card||shell.querySelector('.lessonmain'))return;
    const l=current?.lesson,rev=current?.mode==='review',i=current?.index||0,g=l?groupOf(l):null,p=g?.path;
    const title=l?l.title:indexByID.get(auxScreen)?.title||'ECG practice';
    const meta=rev?'Review '+(i+1)+' of '+state.review.queue.length:!l?'Rhythm practice':i<l.steps.length?'Step '+(i+1)+' of '+l.steps.length:current.question?'Check '+(i+1-l.steps.length)+' of '+l.checks.length:'Recap';
    const crumb=rev?back('review','Review'):l?`<div class="path-crumb">${link('path/'+p.id,ic('route',16)+' Path '+p.n+' · '+h(p.name))}${ic('chevron-right',14)}${link('path/'+p.id,'Section '+g.number+' · '+h(g.title))}</div>`:back('practice','Practice');
    shell.insertAdjacentHTML('beforebegin',crumb+`<div class="studytitle"><div class="split"><h1>${h(title)}</h1><span>${meta}</span></div></div>`);
    const side=document.createElement('aside');side.className='side';side.innerHTML=sideList(l,i,rev);
    const pane=document.createElement('div');pane.className='lessonmain';
    pane.innerHTML=`<div class="mobileline">${act('outline',ic('list-ordered')+' Outline','plain')}<span>${meta}</span></div>`;
    card.classList.add('box');
    if(!l){
      const old=card.querySelector('h1');
      if(old){const title=document.createElement('h2');title.className='ecg-title';title.textContent=old.textContent;old.replaceWith(title);}
    }
    const nav=shell.querySelector('.lesson-nav');
    if(nav){
      nav.querySelectorAll('button,a').forEach((b,n)=>{b.className='btn'+(n?'':' subtle');b.innerHTML=n?h(b.textContent)+ic('arrow-right',17):ic('arrow-left',17)+h(b.textContent);});
    }
    for(const el of [...shell.childNodes])if(el!==nav)pane.append(el);
    shell.append(side,pane);
    if(l&&!current.question&&i<l.steps.length){
      const step=l.steps[i];
      card.insertAdjacentHTML('afterbegin',`<div class="over">${step.kind==='case'?'Apply the idea':i===0?'Learn the idea':'Guided study'} · ${meta}</div>`);
      if(i===0&&l.goal)card.querySelector('#idea-title')?.insertAdjacentHTML('afterend',`<div class="concept-start"><p data-highlight-block="learning-goal">${text(l.goal)}</p></div>`);
      card.querySelector('.case-tag')?.remove();
    }
    if(l&&current.question){
      const q=current.question,r=rev?state.review.answers[q.id]:state.attempts[q.id];
      if(r){
        card.querySelector('#answer-feedback')?.insertAdjacentHTML('beforeend',`<div class="smallrow">${act('retry:'+q.id,ic('rotate-ccw',16)+' Try again','btn subtle')}${act('reflect:'+q.id,ic('notebook-pen',16)+' What tripped me up?','plain')}</div>`);
      }
    }
    const foot=card.querySelector('.card-bottom'),key=id||screenID();
    if(foot){
      foot.className='cardtools';
      foot.innerHTML=`<button type="button" class="plain local-sources">${ic('book-open',16)} Sources</button><button type="button" class="plain highlight-trigger">${ic('highlighter',16)} Highlight</button>
      ${act('note',ic('notebook-pen',16)+(state.notes[l?.id||key]||study().pages[key]?' My notes':' Notes'),'plain')}
      ${l?.terms?.length?act('terms',ic('graduation-cap',17)+' Terms','plain'):''}${star(key)}`;
      foot.querySelector('.local-sources').onclick=openSources;
    }
    for(const video of card.querySelectorAll('.video-card'))enhanceFilm(video);
    if(nav)pane.append(nav);
    if(l&&!rev)pane.insertAdjacentHTML('beforeend',`<div class="lessonrefs fine">${(l.refs||[]).map(([k,c,a,b])=>link('library/coverage/'+k+c,h(k)+' Ch. '+c+' · pp. '+a+'–'+b,'inline')).join(' · ')}${l.pages?bookRef('Guide',current.question?l.pages.practice:i<l.steps.length?l.pages.learn:l.pages.review,current.question?.original?'Guide PDF · print edition':'Guide PDF'):''}</div>`);
    wireTables(card);
  }
  function recap(l){
    const complete=done(l),next=ls[ls.indexOf(l)+1],attempted=l.checks.map(credit).filter(tried),missed=l.checks.flatMap(versions).filter(q=>state.missed.includes(q.id));
    const route=complete?(next?here(next):'review'):resume(l);
    return `<div class="lesson-shell"><article class="study-card"><div class="over">Lesson summary</div>
    <h2>${complete?'Lesson complete':'Continue this lesson'}</h2><p data-highlight-block="goal">${h(l.goal||l.title)}</p>
    <div class="callout"><b>${count(attempted,q=>state.attempts[q.id].correct)} of ${l.checks.length} correct</b><p>${attempted.length} checked · ${missed.length} missed or uncertain</p></div>
    <div class="smallrow">${missed.length?act('retry:'+missed.map(q=>q.id).join(','),'Retry missed checks','btn subtle'):''}${act('reflect:'+l.checks[0].id,'Reflect on this lesson','plain')}</div>
    ${complete&&next?`<div class="path-upnext"><b>Up next</b> · ${h(next.title)}</div>`:''}${sourceFooter()}</article>
    <nav class="lesson-nav">${link(here(l,l.steps.length+l.checks.length-1),'Back','btn subtle','id="back-step"')}${link(route,complete?(next?next.path===l.path?'Next lesson':'Next path':'Review progress'):'First unfinished step','btn','id="next-step"')}</nav></div>`;
  }

  const videos=window.ADULT_VIDEOS.slice().sort((a,b)=>ls.indexOf(lessonMap.get(a.placements[0].lessonId))-ls.indexOf(lessonMap.get(b.placements[0].lessonId)));
  const guides=window.ADULT_GUIDES, sheets=Object.keys(guides.sheets);
  const chapterTitle=c=>c.code+' '+c.num+' · '+c.title.replace(/\b[A-Z]{4,}\b/g,w=>w[0]+w.slice(1).toLowerCase());
  const sheetName=id=>guides.sheets[id].split('/').pop().replace(/\.pdf$/i,'').replace(/^\d+ - /,'');
  const libTabs={index:'Topic index',tracker:'All lessons',videos:'Videos',sheets:'Simple Nursing',terms:'Glossary',refs:'Sources',coverage:'ATI reading log',pages:'PDF pages',safety:'Safety notes'};
  const searchBox=(hint='Search lessons, terms or study tools',kind='filter',value='')=>`<label class="find">${ic('search',20)}<input autocomplete="off" type="search" data-search="${kind}" placeholder="${h(hint)}" aria-label="${h(hint)}" value="${h(value)}"></label>`;
  const item=(html,keywords='')=>`<div class="filter-item" data-more="${h(keywords)}">${html}</div>`;
  const filterList=(body,prompt)=>searchBox(prompt)+`<div class="filtered">${body}</div><p class="fine empty-filter" hidden>No matches. Try another term.</p>`;
  const tabBox=(label,body)=>box(label,filterList(body,'Filter '+label.toLowerCase()));
  function searchDirectory(value){
    const terms=value.trim().toLowerCase().split(/\s+/),match=(...a)=>terms.every(t=>a.join(' ').toLowerCase().includes(t));
    if(!value.trim())return [arrow('library/terms','Glossary','Definitions by lesson','graduation-cap'),arrow('library/sheets','Simple Nursing','All 65 sheets','file-text'),arrow('library/videos','Videos','View by path','video'),arrow('chapters','ATI chapter index','Printed and PDF pages')].join('');
    const results=[];
    for(const l of ls)if(match(l.id,l.title,l.goal,l.focus))results.push(arrow(here(l),shortName(l),l.goal||l.focus));
    for(const {word,meaning,l}of allTerms)if(match(word,meaning))results.push(arrow(here(l),word,meaning+' · '+l.id,'graduation-cap'));
    for(const c of chapters.values())if(match(chapterTitle(c)))results.push(arrow('library/coverage/'+c.id,chapterTitle(c),'ATI reading log','book-open-check'));
    for(const id of sheets)if(match(sheetName(id)))results.push(arrow('library/sheets/'+id,sheetName(id),'Simple Nursing','file-text'));
    for(const v of videos)if(match(v.title,v.focus,v.creator))results.push(arrow('library/videos/'+v.id,v.title,v.creator,'video'));
    for(const l of ls)l.steps.forEach((s,i)=>{if(match(s.title,s.body,s.more?.body,s.sequence?.join(' ')))results.push(arrow(here(l,i),shortName(l),label(l,i),'route'));});
    return results.length?`<p class="fine">${results.length} results</p>${results.join('')}`:'<p>No matches. Try another word or a lesson number.</p>';
  }
  function chapterEntry(c){
    const s=D.sources[c.code],read=study().reading['read-'+c.id],applied=study().reading['apply-'+c.id];
    const check=(id,t,on)=>`<label class="tick"><input type="checkbox" data-log="${id}-${c.id}" ${on?'checked':''}>${t}</label>`;
    return `<div class="chapter-entry"><div class="over">${h(s.title)} · ${h(s.edition)}</div><h3>${h(chapterTitle(c))}</h3>
    <div class="smallrow">${check('read','Read',read)}${check('apply','Applied',applied)}</div>
    ${c.refs.map(({l,a,b})=>link(here(l),h(shortName(l))+`<small>Print ${a}–${b} · PDF ${a+s.offset}–${b+s.offset}</small>`,'item chapter-link')+bookRef(c.code,a+s.offset,'Open reading · PDF '+(a+s.offset))).join('')}</div>`;
  }
  function chapterDirectory(){
    return head('Learning paths','ATI chapter index','Open an assigned reading to see its page ranges and matching lessons.')+tabBox('Chapters',[...chapters.values()].map(c=>item(arrow('library/coverage/'+c.id,chapterTitle(c),D.sources[c.code].title+' · '+c.refs.length+' lesson links','book-open'),c.refs.map(r=>r.l.title).join(' '))).join(''));
  }
  function filmProgress(p){
    const a=p?videos.filter(v=>v.placements.some(x=>p.lessonIds.includes(x.lessonId))):videos;
    if(!a.length)return '';
    return arrow('library/videos'+(p?'/'+p.id:''),'Videos',count(a,v=>study().films[v.id]==='watched')+' / '+a.length+' watched · '+count(a,v=>study().films[v.id]==='saved')+' saved','video');
  }
  function filmControls(v){
    const status=study().films[v.id];
    return `<div class="smallrow film-actions">${act('film:'+v.id+':watched',ic('circle-check',16)+(status==='watched'?'Watched':'Mark watched'),'plain','aria-pressed="'+(status==='watched')+'"')}${act('film:'+v.id+':saved',ic('bookmark',16)+(status==='saved'?'Saved for later':'Save for later'),'plain','aria-pressed="'+(status==='saved')+'"')}</div>`;
  }
  function enhanceFilm(el){
    const v=videos.find(v=>v.id===el.dataset.videoId);
    if(!v||el.querySelector('.film-actions'))return;
    const l=lessonMap.get(v.placements[0].lessonId);
    el.insertAdjacentHTML('beforeend',`<div class="callout"><b>After watching</b><p>${h(l.goal||v.focus)} Name the clue that supports your decision.</p></div>`+filmControls(v));
  }
  function filmLibrary(key){
    const match=videos.find(v=>v.id===key);
    const selected=videos.filter(v=>match?v===match:pathMap.has(key)?v.placements.some(x=>pathMap.get(key).lessonIds.includes(x.lessonId)):key==='saved'||key==='watched'?study().films[v.id]===key:key==='unwatched'?study().films[v.id]!=='watched':true);
    const nav=tabs({all:'All',unwatched:'Unwatched',saved:'Saved',watched:'Watched'},key||'all','library/videos');
    const list=selected.map(v=>item(`<div class="video-entry"><div class="over">${h(pathMap.get(lessonMap.get(v.placements[0].lessonId).path).name)}</div>${window.AdultVideos.card(v)}<div class="smallrow">${v.placements.map(x=>link(indexByID.get(x.stepId).route,ic('route',16)+' '+x.lessonId+' · Step '+x.step,'plain')).join('')}</div></div>`)).join('');
    return box('Videos',nav+`<p class="fine">Optional viewing in lesson order. Watching or saving a video leaves your scores unchanged.</p>`+(list?filterList(list,'Find a video or educator'):'<p>No videos in this list yet.</p>'),'video-library');
  }
  function mountLibrary(){
    const container=main.querySelector('.video-library');
    if(container){window.AdultVideos.wire(container);container.querySelectorAll('.video-card').forEach(enhanceFilm);}
    for(const e of main.querySelectorAll('[data-library-sheet]')){
      const rows=guides.reviews.filter(r=>r.sheet===e.dataset.librarySheet);
      e.prepend(window.AdultGuides.review(rows[0],false));
    }
    wireTables(main);
  }
  function library(tab='index',key=''){
    const top=head('Study tools','Library')+tabs(libTabs,tab,'library');
    if(tab==='tracker')return top+tabBox('All lessons',ls.map(l=>{
      const ref=l.refs?.[0],key='recall-'+l.id;
      const refs=ref?bookRef(ref[0],ref[2]+D.sources[ref[0]].offset,'ATI p. '+ref[2]):'';
      const guide=l.pages?bookRef('Guide',l.pages.learn,'Guide p. '+l.pages.learn)+(l.checks.every(tried)?bookRef('Guide',l.pages.review,'Print key p. '+l.pages.review):''):'';
      return item(`<div class="trackrow">${progressRow(l)}<div class="smallrow">${link(here(l,l.steps.length),'Try checks','plain')}${refs}${guide}<label class="tick"><input type="checkbox" data-log="${key}" ${study().reading[key]?'checked':''}>Delayed recall</label></div></div>`,l.goal);
    }).join(''));
    if(tab==='terms')return top+tabBox('Glossary',allTerms.slice().sort((a,b)=>a.word.localeCompare(b.word)).map(({l,word,meaning})=>item(arrow(here(l),word,meaning+' · '+l.id,'graduation-cap'))).join(''));
    if(tab==='videos')return top+filmLibrary(key);
    if(tab==='sheets'){
      const ids=sheets.filter(k=>!sheets.includes(key)||k===key).sort((a,b)=>sheetName(a).localeCompare(sheetName(b)));
      return top+tabBox('Simple Nursing',ids.map(id=>{
        const rows=guides.reviews.filter(x=>x.sheet===id);
        return item(`<div class="sheet-entry"><h3>${h(sheetName(id))}</h3><div data-library-sheet="${id}"><div class="smallrow">${rows.map(r=>link(indexByID.get(r.screen)?.route||'ecg',ic('route',16)+' '+(r.step?r.lesson+' · Step '+r.step:r.title),'plain')).join('')}</div></div></div>`,guides.sheets[id]);
      }).join(''));
    }
    if(tab==='coverage')return top+tabBox('ATI reading log',[...chapters.values()].filter(c=>!chapters.has(key)||c.id===key).map(c=>item(chapterEntry(c))).join(''));
    if(tab==='refs')return top+tabBox('Sources',ls.map(l=>item(detail(h(shortName(l)),refsHTML(l.refs||[])+extraSources(l)+link(here(l),'Go to lesson','plain')))).join(''));
    if(tab==='pages'){
      const page=n=>bookRef('Guide',n,'p. '+n);
      const entries=ls.filter(l=>l.pages).map(l=>item(`<div class="page-line">${link(here(l),h(shortName(l)),'plain')}<div>Teaching ${page(l.pages.learn)} · Practice ${page(l.pages.practice)} · Rationales ${page(l.pages.review)}</div></div>`)).join('');
      return top+box('PDF pages',`<p>Find your place in the 292-page Adult II Guided Learning PDF. For assigned ATI editions, see ${link('chapters','the chapter index','inline')}.</p>`+searchBox('Lesson or page number','filter',key)+`<div class="filtered">${entries}</div><p class="empty-filter" hidden>No matching page.</p>`);
    }
    if(tab==='safety'){
      const notes=Object.entries(window.AdultGuides.courseNotes).map(([id,body])=>{
        const screens=guides.reviews.filter(r=>r.sheet===id).map(r=>indexByID.get(r.screen)).filter(Boolean);
        return item(`<div class="notebook-entry"><h3>${h(sheetName(id))}</h3><p>${text(body)}</p><div class="smallrow">${screens.map(pos=>link(pos.route,h(pos.title)+' '+ic('arrow-right',16),'plain')).join('')}</div></div>`);
      });
      return top+tabBox('Safety notes',notes.join(''));
    }
    return top+tabBox('Topic index',sections.map(g=>item(detail(h(g.title),g.lessons.map(l=>arrow(here(l),shortName(l),l.goal)).join('')+(D.comparisons[g.id]?link('compare/'+g.id,'Compare patterns','plain'):'')),g.lessons.flatMap(l=>l.terms||[]).join(' '))).join(''));
  }
  function comparisonViewNew(key){
    const top=head('Recall practice','Compare lessons','Cover a column, recall the missing details and reveal it to check your reasoning.');
    const groups=sections.filter(g=>D.comparisons[g.id]&&(!key||key===g.id||key===String(g.path.unit)));
    return top+(key?back('compare','All comparisons'):'')+(key?groups.map(g=>box(g.title,comparisonTable(g.id)+`<div class="smallrow">${g.lessons.map(l=>link(here(l),h(l.title),'plain')).join('')}</div>`)).join(''):tabBox('Topics',groups.map(g=>item(arrow('compare/'+g.id,g.title,g.path.name,'layers'))).join('')));
  }
  function wireTables(root){
    root.querySelectorAll('.table-scroll').forEach(el=>{
      if(el.dataset.wired)return;el.dataset.wired='1';
      const row=document.createElement('div');row.className='smallrow cover';
      el.querySelectorAll('thead th').forEach((th,i)=>{
        if(!i)return;
        const b=document.createElement('button');b.className='plain';b.type='button';
        let hidden=false;const update=()=>{b.textContent=(hidden?'Show ':'Hide ')+th.textContent;b.setAttribute('aria-pressed',String(hidden));};
        update();b.onclick=()=>{
          hidden=!hidden;update();
          el.querySelectorAll('tbody tr').forEach(tr=>{const cell=tr.children[i];if(!cell)return;cell.classList.toggle('covered',hidden);cell.setAttribute('aria-hidden',String(hidden));});
        };row.append(b);
      });el.before(row);
    });
  }

  function trackAnswer(q,a){
    if(!state.attempts[q.id])study().first[q.id]=a.correct;
    else if(!Object.hasOwn(study().first,q.id)&&state.attempts[q.id].count===1)study().first[q.id]=state.attempts[q.id].correct;
    study().dates[q.id]=Date.now();
  }
  const reviewTabs={missed:'Missed',guesses:'Guessed',later:'Spaced review',saved:'Saved',notes:'Notes',highlights:'Highlights',journal:'Reflection log',decisions:'Path decisions',connections:'Cumulative'};
  function notebook(tab){
    const saved=tab==='saved',highlight=tab==='highlights';
    const entries=saved?Object.keys(study().stars).map(k=>[k,'']):highlight?Object.entries(state.highlights).map(([k,a])=>[k,[...new Set(a.map(x=>x.quote))].join('\n')]):[...Object.entries(state.notes).map(([k,v])=>[k,v,'lesson']),...Object.entries(study().pages).map(([k,v])=>[k,v,'page'])];
    const content=entries.map(([key,body,kind])=>{
      const pos=indexByID.get(key);
      if(!pos)return '';
      return item(`<div class="notebook-entry"><div class="split">${link(pos.route,h(pos.title)+ic('arrow-right',16),'plain')}${saved?star(key):highlight?'':act('edit:'+kind+':'+key,ic('notebook-pen',16)+' Edit','plain')}</div>${body?`<p class="${highlight?'marked-quote':''}">${text(body)}</p>`:''}</div>`);
    }).join('');
    return box(saved?'Bookmarks':highlight?'Highlights':'My notes',content?filterList(content,'Filter by topic or text'):`<p>${saved?'Use Save on a step or question to bookmark it.':highlight?'Select a passage in the lesson to highlight, underline or strike it out.':'Use Notes to save a thought for the whole lesson or one step. You can also add a selected passage to a note.'}</p>`);
  }
  function journal(){
    const prior=state.reflection||{},entries=Object.entries(study().journal).sort((a,b)=>b[1].date-a[1].date);
    const old=Object.values(prior).some(Boolean)?`<div class="callout"><b>Previous reflection</b>${Object.entries(prior).map(([k,v])=>`<p>${h(k)} · ${text(v)}</p>`).join('')}</div>`:'';
    return box('Reflection log',`<p>What clue changed your decision? What will you check first next time?</p>${act('reflect','Add reflection')}${old}
    ${entries.length?filterList(entries.map(([id,n])=>{
      const origin=indexByID.get(n.question);
      return item(`<article class="notebook-entry"><div class="split"><small>${h(new Date(n.date).toLocaleDateString())}</small>${act('reflect:'+n.question+':'+id,'Edit','plain')}</div>${origin?link(origin.route,h(origin.title),'plain'):''}<p>${text(n.text)}</p></article>`);
    }).join(''),'Search reflections'):''}`);
  }
  const dueDate=q=>{
    const a=state.attempts[q.id],base=study().dates[q.id]||0;
    if(!a)return Infinity;
    return base?base+(a.correct&&state.confidence[q.id]!=='guessed'?7:1)*86400000:0;
  };
  function reviewPage(tab='missed',pid=''){
    const top=head('Keep practicing','Review')+tabs(reviewTabs,tab,'review');
    if(['notes','saved','highlights'].includes(tab))return top+notebook(tab);
    if(tab==='journal')return top+journal();
    const group=pathMap.get(pid),pool=group?pathLessons(group).flatMap(l=>l.checks):qs;
    const attempted=pool.flatMap(versions).filter(q=>state.attempts[q.id]);
    const decisions=clinical.flatMap(l=>l.checks);
    const list=tab==='decisions'?decisions:tab==='connections'?attempted:tab==='later'?attempted.filter(q=>dueDate(q)<=Date.now()).sort((a,b)=>dueDate(a)-dueDate(b)):tab==='guesses'?attempted.filter(q=>state.confidence[q.id]==='guessed'):attempted.filter(q=>!state.attempts[q.id].correct);
    const help={missed:'Return to checks you missed on your latest attempt.',guesses:'Revisit the decisions you marked as uncertain, even if you chose correctly.',later:'Missed or uncertain checks return after one day. Confident correct answers return after seven days. Older attempts without a date are ready now.',decisions:'Apply what you learned to five patients and three ECG decisions. Open a case for context or retry its checks.',connections:'Revisit previously answered questions across topics. The mixed queue alternates between lessons.'};
    const ordered=tab==='connections'?[...list].sort((a,b)=>position(questionMap.get(a.id).lesson,a)-position(questionMap.get(b.id).lesson,b)):list;
    const queue=ordered.map(q=>q.id);
    const filters=tab==='decisions'?'':`<label class="row">Path <select id="path-filter" data-tab="${tab}"><option value="">All paths</option>${paths.map(p=>`<option value="${p.id}" ${p.id===pid?'selected':''}>${h(p.name)}</option>`).join('')}</select></label>`;
    const next=attempted.map(dueDate).filter(x=>x>Date.now()).sort((a,b)=>a-b)[0];
    const ecg=tab==='missed'?D.ecg.items.map((x,i)=>state.ecg[x.id]?.status==='review'?arrow('ecgstrip/'+i,'Rhythm strip '+(i+1),'Marked for review','activity'):'').join(''):'';
    return top+box(reviewTabs[tab],`<p>${help[tab]}</p>${filters}<div class="smallrow">
       ${state.review?link('review/'+state.review.index,'Resume queue','btn subtle'):''}
       ${queue.length?act('retry:'+queue.join(','),'Practice '+queue.length+(queue.length===1?' check ':' checks ')+ic('arrow-right',16)):'<p>Nothing in this list yet.</p>'}</div>
       ${tab==='later'&&next?`<p class="fine">Next review · ${new Date(next).toLocaleString()}</p>`:''}
       ${tab==='decisions'?clinical.map(progressRow).join(''):''}
       ${queue.length?filterList(ordered.map(q=>{const pos=indexByID.get(q.id),a=state.attempts[q.id];return item(`<div class="reviewrow"><div class="flex">${link(pos.route,h(pos.title),'plain')}<p>${h(q.stem)}</p><small>${a?(a.correct?'Correct':'Missed')+' · '+a.count+(a.count===1?' attempt':' attempts'):'Unanswered'}</small></div>${act('retry:'+q.id,ic('rotate-ccw',16)+' Retry','plain')}</div>`);}).join(''),'Filter checks'):''}${ecg}`);
  }
  const prompts=paths.map(p=>({p,rows:pathLessons(p).flatMap(l=>l.steps.filter(s=>s.recall).map(s=>({l,s})))})).filter(g=>g.rows.length);
  function fastView(id,n){
    const group=prompts.find(x=>x.p.id===id),entry=group?.rows[n];
    if(!entry)return head('Active recall','Fast review','Answer in your own words before revealing the explanation. These short reviews leave your lesson scores unchanged.')+box('Review by path',prompts.map(({p,rows})=>{
      const next=rows.findIndex(v=>!study().fast[v.s.id]);
      return arrow('fast/'+p.id+'/'+Math.max(0,next),p.name,count(rows,v=>study().fast[v.s.id])+' / '+rows.length+' reviewed','zap');
    }).join(''));
    const {l,s}=entry,{p,rows}=group;
    study().resume='fast/'+id+'/'+n;save();
    const side=rows.map((x,i)=>steplink('fast/'+id+'/'+i,x.l.id+' · '+x.s.title,study().fast[x.s.id]?ic('check',13):i+1,i===n)).join('');
    return practiceShell('fast','Fast review',p.name,'Prompt '+(n+1)+' of '+rows.length,side,`<div class="over">${h(shortName(l))}</div><h2 data-highlight-block="recall-prompt">${text(s.recall[0])}</h2>
      ${detail('Check your reasoning',`<p data-highlight-block="recall-answer">${text(s.recall[1])}</p>`)}
      ${link(indexByID.get(s.id).route,'Revisit the teaching '+ic('arrow-right',15),'plain')}
      ${extraTools(s.id)}`,`${link(n?'fast/'+id+'/'+(n-1):'fast',ic('arrow-left')+' Back','btn subtle')}${act('fast:'+id+':'+n,(n+1===rows.length?'Finish review':'Next')+ic('arrow-right'))}`);
  }

  // Practice uses the established question objects and answer keys. Only lesson and
  // retry submissions change the main study record.
  const exams=data.practiceSets=new Map(), priorQS=qs.map(original);
  const addExam=(id,title,questions)=>exams.set(id,{id,title,questions});
  for(const [i,k]of ['A','B'].entries()){
    const pool=[];
    paths.slice(0,5).forEach(p=>{
      const choices=pathLessons(p).flatMap(l=>l.checks).map(original);
      for(let n=0;n<5;n++)pool.push(choices[Math.floor((2*n+i)*choices.length/10)]);
    });
    addExam(k,'Lesson recall '+k,pool.sort((a,b)=>poolRank(a)-poolRank(b)));
  }
  function poolRank(q){return priorQS.indexOf(q)*71%359;}
  for(const l of clinical){
    addExam(l.id,l.title+' · Previous edition',l.checks.map(original));
    addExam(l.id+'v2',({'CASE3':'A change during morning rounds','CASE4':'A kitchen fire','ECGCARE':'A change on telemetry'})[l.id]||l.title,l.checks);
  }
  for(const [id,title] of [['TA','Transfer A · New patients'],['TB','Transfer B · Changing priorities'],['TC','Unfolding case · Infusion unit']])addExam(id,title,data.transfer.filter(q=>q.id.startsWith(id)).sort((a,b)=>a.id.localeCompare(b.id)));
  addExam('matrixv2','Matrix',qs.filter(q=>q.fmt==='X').slice(0,6));
  for(const [id,title,fmt] of [['matrix','Matrix','X'],['matching','Matching','M'],['multiple','Select all that apply','A']])addExam(id,title,priorQS.filter(q=>q.fmt===fmt).slice(0,6));
  // Extend the drills with the same two-answer and ordering interfaces as Pharm.
  addExam('pairs','Select two',priorQS.filter(q=>q.fmt==='A'&&q.key.length===2).slice(0,6).map(q=>({...q,fmt:'S'})));
  const sequences=['03A-learn1','05B-learn2','09A-learn2','15A-learn1','19A-learn1','21C-learn1'];
  addExam('order','Ordered response',sequences.map((id,i)=>{
    const pos=indexByID.get(id),step=pos.l.steps[pos.i];
    const order=[[1,2,0],[2,1,0],[0,2,1],[1,0,2],[2,0,1],[1,2,0]][i];
    const choices=order.map(j=>step.flow[j]);
    return {id,fmt:'O',stem:'Put the sequence from “'+pos.l.title+'” in order.',choices,key:step.flow.map((_,n)=>order.indexOf(n)),step};
  }));
  function recordSet(id){
    const run=study().runs[id],set=exams.get(id),saved=study().results[id];
    const total=set.questions.length,latest=set.questions.filter(q=>core.score(q,run.answers[q.id])).length;
    study().results[id]={first:saved?.first??latest,latest,total,count:(saved?.count||0)+1};
  }
  function practiceFeedback(q,result){
    const body=q.fmt==='O'?`<div class="feedback">${presentation.summary(q,result,false)}<h3>Sequence from the lesson</h3>
      <ol>${q.key.map((v,k)=>`<li class="rationale"><b>${text(q.choices[v])}</b> · ${result.value[k]===v?'Correct position':'You chose '+text(q.choices[result.value[k]])}<br>${text(flowFeedback[q.id][k])}</li>`).join('')}</ol>
      <p data-highlight-block="body-0">${text(q.step.body)}</p></div>`:feedback(q,result);
    return body.replace(/<p class="feedback-note">.*?<\/p>/g,'');
  }
  function drillStatus(q,value){
    if(q.stage&&q.id.startsWith('TC')&&!core.ready(q,value))return 'Complete this decision to see the next update.';
    if(q.fmt==='S'&&value.length!==2)return value.length+' selected · Choose exactly two';
    if(q.fmt==='O'&&!core.ready(q,value))return 'Use each letter once to order the sequence.';
    if(customLabel(q)&&!core.ready(q,value))return clinicalStatus(q,value);
    return core.ready(q,value)?(storageOK?'Answer saved':'Answer held for this session'):value.length?'Finish selecting your response':'Select your response';
  }
  for(const [id,run] of Object.entries(study().runs)){
    if(run.done&&exams.has(id)&&!study().results[id])recordSet(id);
  }
  function specialLabel(r){
    const [k,id,n]=r.split('/'),set=exams.get(id);
    if(k==='fast')return 'Fast review · '+(pathMap.get(id)?.name||'')+' · Prompt '+(+n+1);
    if(!set)return 'Practice';
    const done=study().runs[id]?.done;
    return set.title+' · '+(+n===set.questions.length?(done?'Results':'Submit set'):(done?'Rationale ':'Decision ')+(+n+1));
  }
  function practiceHome(){
    const entry=id=>{
      const set=exams.get(id),run=study().runs[id],n=set.questions.length;
      return arrow('test/'+id+'/'+(run?.done?n:run?.at||0),set.title,run?.done?scoreSet(set,run)+' / '+n+' correct · Review results':run?answeredIn(set,run)+' / '+n+' answered':n+' decisions',run?.done?'circle-check':'clipboard-list');
    };
    return head('Apply what you learned','Practice','Work through a set, then submit to see the answer key and rationales. Practice scores stay separate from lesson scores. Each fully correct decision earns one point, including every part of a linked response.')+
      `<div class="columns"><div class="stack">${box('Apply to new patients',entry('TA')+entry('TB')+entry('TC'))}
      ${box('Lesson recall','<p class="fine">These two blocks reuse the original lesson questions.</p>'+entry('A')+entry('B'))}
      ${[...clinical.map(l=>l.id),'matrix'].some(k=>study().runs[k])?box('Previous sets',[...clinical.map(l=>l.id),'matrix'].filter(k=>study().runs[k]).map(entry).join('')):''}
      ${box('Patient cases',clinical.filter(l=>l.id!=='ECGCARE').map(l=>entry(l.id+'v2')).join(''))}</div>
      <div class="stack">${box('ECG practice',arrow('ecg','Read rhythm strips',count(D.ecg.items,s=>!!state.ecg[s.id]?.status)+' / 12 self-checked','activity')+arrow('ecgcompare','Compare heart blocks','Review the rhythm patterns','heart-pulse')+entry('ECGCAREv2'))}
      ${box('Question formats',['pairs','matrixv2','order','matching','multiple'].map(entry).join(''))}
      ${box('Short sessions',arrow('fast','Fast review','82 prompts','zap')+arrow('review/missed','Retry missed checks','Return to your last incorrect answers','rotate-ccw')+arrow('review/guesses','Review uncertain answers','Revisit checks you marked as guesses','circle-help'))}</div></div>`;
  }
  function practiceShell(route,backLabel,title,meta,side,content,nav){
    return back(route,backLabel)+`<div class="studytitle"><div class="split"><h1>${h(title)}</h1><span>${h(meta)}</span></div></div><div class="lesson-shell"><aside class="side">${side}</aside><div class="lessonmain"><div class="mobileline">${act('outline',ic('list-ordered')+' Outline','plain')}<span>${h(meta)}</span></div><article class="study-card box">${content}</article><nav class="lesson-nav">${nav}</nav></div></div>`;
  }
  let extraID='';
  function extraTools(id){
    extraID=id;
    return `<div class="cardtools">${act('extra-source',ic('book-open',16)+' Sources','plain')}<button type="button" class="plain highlight-trigger">${ic('highlighter',16)} Highlight</button>${act('note',ic('notebook-pen',16)+(study().pages[id]||state.notes[indexByID.get(id)?.l?.id]?' My notes':' Notes'),'plain')}${act('terms',ic('graduation-cap',16)+' Terms','plain')}${star(id)}</div>`;
  }
  const answeredIn=(set,run)=>count(set.questions,q=>core.ready(q,run.answers[q.id]));
  const scoreSet=(set,run)=>count(set.questions,q=>core.score(q,run.answers[q.id]));
  function examView(id,j){
    const set=exams.get(id);
    if(!set)return practiceHome();
    const run=study().runs[id]??={done:false,at:0,flags:{},answers:{}},list=set.questions,n=list.length,firstBlank=list.findIndex(x=>!core.ready(x,run.answers[x.id])),i=id==='TC'&&!run.done&&firstBlank>=0?Math.min(firstBlank,j):Math.min(n,j),q=list[i],path='test/'+id+'/';
    if(run.done&&answeredIn(set,run)!==n)run.done=false;
    const end=run.done?'Results':'Submit set';
    if(id==='TC'&&i!==j)window.history?.replaceState(null,'','#'+path+i);
    routePieces[2]=String(i);
    run.at=i;study().resume=path+i;save();
    const side=`<div class="side-title">${answeredIn(set,run)} of ${n} answered</div>${meter(answeredIn(set,run),n)}`+list.map((x,k)=>id==='TC'&&!run.done&&firstBlank>=0&&k>firstBlank?`<span class="steplink locked">Decision ${k+1} · Pending</span>`:steplink(path+k,'Decision '+(k+1)+(run.flags[x.id]?' · Flagged':''),run.done?(core.score(x,run.answers[x.id])?ic('check',14):ic('x',14)):core.ready(x,run.answers[x.id])?ic('check',14):k+1,i===k)).join('')+(id==='TC'&&!run.done&&firstBlank>=0?'':steplink(path+n,end,ic('list-checks',15),i===n));
    const prev=link(i?path+(i-1):'practice',ic('arrow-left',17)+' Back','btn subtle');
    if(!q){
      const complete=answeredIn(set,run)===n,misses=list.filter(x=>!core.score(x,run.answers[x.id]));
      const summary=run.done?`<div class="over">Results</div><h2>${scoreSet(set,run)} of ${n} correct</h2><p>First recorded score · ${study().results[id]?.first??scoreSet(set,run)}/${n} · Attempt ${study().results[id]?.count||1}</p><p>${count(list,x=>run.flags[x.id])} flagged. Open any decision for its rationale.</p><div class="smallrow">${link(path+0,'Review from start','btn subtle')}${act('retake:'+id,'Retake set','plain')}</div>`:`<h2>Check your responses</h2><p>${answeredIn(set,run)} of ${n} answered. ${complete?'Submit to see your score and explanations.':'Finish the unanswered decisions to submit.'}</p>`;
      const table=list.map((x,k)=>arrow(path+k,'Decision '+(k+1)+(run.flags[x.id]?' · Flagged':''),run.done?(misses.includes(x)?'Missed':'Correct')+' · '+x.stem:core.ready(x,run.answers[x.id])?'Answered':'Unanswered',run.done?(misses.includes(x)?'circle-x':'circle-check'):core.ready(x,run.answers[x.id])?'circle-check':'circle')).join('');
      return practiceShell('practice','Practice',set.title,end,side,summary+table,prev+(run.done?link('practice','Finish'+ic('check'),'btn'):act('submit:'+id,'Submit set','btn',complete?'':'disabled')));
    }
    const answer=run.answers[q.id]||[],result=run.done?{value:answer,correct:core.score(q,answer),count:1}:null,l=indexByID.get(q.id).l;
    const story=q.story||((l.path==='CJ'&&l.steps[0])?l.steps[0].body:'');
    const form=`<div class="split"><span class="over">${customLabel(q)?customLabel(q):q.fmt==='X'?'Matrix':q.fmt==='M'?'Matching':q.fmt==='A'?'Select all that apply':q.fmt==='S'?'Select two':q.fmt==='O'?'Ordered response':'Choose one'}</span>${act('flag:'+q.id,ic('flag',15)+(run.flags[q.id]?' Flagged':' Flag'),'plain','aria-pressed="'+!!run.flags[q.id]+'"')}</div>
      ${q.stage?`<p class="eyebrow">${h(q.stage)}</p>`:''}${story?`<p class="case-story" data-highlight-block="chart">${text(story)}</p>`:''}${q.id==='CASE1-Q1'?figure(D.caseStrip,'Six-second simulated strip.'):''}
      <h2 id="question-title">${text(q.stem)}</h2>${customLabel(q)?`<p class="fine">${clinicalHelp(q)}</p>`:''}<form id="exam-fields" onsubmit="return false"><fieldset ${run.done?'disabled':''}><legend class="sr-only">${h(q.stem)}</legend>${questionFields(q,answer,result)}</fieldset></form>
      ${result?practiceFeedback(q,result)+link(/^T[ABC]/.test(q.id)?'lesson/'+q.review+'/0':indexByID.get(q.id).route,/^T[ABC]/.test(q.id)?'Review the related lesson':q.fmt==='O'?'Revisit this sequence':'Go to lesson check','plain'):'<p class="fine" id="exam-status" role="status">'+drillStatus(q,answer)+'</p>'}${extraTools(q.id)}`;
    return practiceShell('practice','Practice',set.title,(run.done?'Rationale ':'Decision ')+(i+1)+' of '+n,side,form,prev+(id==='TC'&&!run.done?`<button type="button" class="btn" data-action="stage:${i+1}" ${core.ready(q,answer)?'':'disabled'}>${i===n-1?end:'Next'}${ic('arrow-right',17)}</button>`:link(path+(i+1),(i===n-1?end:'Next')+ic('arrow-right',17),'btn')));
  }
  function examChange(form,id,j){
    const run=study().runs[id],q=exams.get(id).questions[j];if(!q||run.done)return;
    const val=customLabel(q)?readClinical(form,q):q.fmt==='X'?q.rows.map((_,i)=>[...form.querySelectorAll('input[data-row="'+i+'"]:checked')].map(el=>+el.value)):['M','O'].includes(q.fmt)?[...form.querySelectorAll('select')].map(el=>el.value===''?null:+el.value):[...form.querySelectorAll('input:checked')].map(el=>+el.value);
    run.answers[q.id]=val;save();
    if(id==='TC'){const b=main.querySelector('[data-action^="stage:"]');if(b)b.disabled=!core.ready(q,val)}
    $('#exam-status').textContent=drillStatus(q,val);
    const qLink=main.querySelector('.side .here span');if(qLink)qLink.innerHTML=core.ready(q,val)?ic('check',14):String(j+1);
    const total=answeredIn(exams.get(id),run);
    main.querySelector('.side-title').textContent=total+' of '+exams.get(id).questions.length+' answered';
    main.querySelector('.side .meter i').style.width=pct(total,exams.get(id).questions.length)+'%';
  }

  let toastTimer,importPreview=null;
  function toast(message){
    const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3100);
  }
  function pop(title,body,wide=false){
    closeReader?.();
    modal.innerHTML=`<div class="panelhead"><h2 id="modtitle">${h(title)}</h2>${act('close',ic('x'),'icon','aria-label="Close"')}</div><div class="panelbody">${body}</div>`;
    modal.setAttribute('aria-labelledby','modtitle');modal.classList.toggle('wide',wide);
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  function editNote(key=extraID||screenID(),kind='both',quote=''){
    const pos=indexByID.get(key);if(!pos)return;
    const shared=pos.l?.id||key;
    const input=(id,k,prompt,value)=>`<label class="note">${prompt}<textarea data-notekey="${h(id)}" data-kind="${k}" maxlength="10000" rows="4" placeholder="Key idea, question or reminder…">${h(value)}</textarea></label>`;
    const combined=kind==='both'&&pos.l;
    pop(combined?'Lesson notes':kind==='page'?'Step notes':'My notes',`<div class="over">${h(pos.title)}</div>
      ${kind!=='page'?input(shared,'lesson',combined?'Across this lesson and its checks':'What do you want to remember?',state.notes[shared]):''}
      ${combined||kind==='page'?input(key,'page','Only on this step',study().pages[key]):''}
      <p role="status" class="fine" id="note-status">${storageOK?'Saves automatically on this device.':'Session only. Export before closing.'}</p>
      <div class="split">${link('review/notes','View all notes','plain')}${act('close','Done')}</div>`);
    const area=modal.querySelector(quote?'[data-kind="page"]':'textarea');
    if(quote){area.value+=(area.value?'\n\n':'')+'“'+quote+'”\n';area.dispatchEvent(new Event('input',{bubbles:true}));}
    area.focus();area.setSelectionRange(area.value.length,area.value.length);
  }
  function reflect(question='',id=''){
    const old=study().journal[id],q=questionMap.get(question)?.question;
    pop('Reflection log',`${q?`<p>${text(q.stem)}</p>`:''}<label class="note">Which clue mattered? What would you do next time?<textarea id="reflect-text" maxlength="10000" rows="6">${h(old?.text)}</textarea></label>
      <div class="split">${link('review/journal','All reflections','plain')}${act('journal:'+question+':'+id,'Save reflection')}</div>`);
    $('#reflect-text').focus();
  }
  function readSize(n){
    const scale=Math.max(.85,Math.min(1.55,Math.round(n*100)/100));
    document.documentElement.style.setProperty('--scale',scale);
    if($('#size'))$('#size').textContent=Math.round(scale*100)+'%';
    return scale;
  }
  let fontSize=1;
  try{fontSize=Number(localStorage.getItem(STORAGE_KEY+'-font'))||1;}catch{}
  function settings(){
    let backup=false;try{backup=!!localStorage.getItem(STORAGE_KEY+'-before-import');}catch{}
    pop('Reading and progress',`<div class="split"><b>Study text</b><div class="row">${act('smaller',ic('minus'),'icon','aria-label="Smaller text"')}<b id="size">${Math.round(fontSize*100)}%</b>${act('larger',ic('plus'),'icon','aria-label="Larger text"')}</div></div>
      <p>${count(classes,done)} ${count(classes,done)===1?'lesson':'lessons'} complete · ${count(qs,tried)} ${count(qs,tried)===1?'check':'checks'} answered. Your progress stays in this browser.</p>
      <h3>Move progress</h3><p>Keep your answers, notes, highlights, bookmarks, video history and study position together. Keep your backup private. Before adding or replacing a Home Screen app, use Save progress here. In the new app, use Load backup and Merge if your work is missing.</p>
      <div class="smallrow">${act('download',ic('download')+' Save progress')}<label class="btn subtle">${ic('upload')} Load backup<input class="sr-only" id="backup-file" type="file" accept=".json,application/json"></label></div>
      ${detail('Transfer with a code',`<textarea id="code" rows="4" placeholder="Paste an Adult II progress code" aria-label="Adult II progress code"></textarea><div class="smallrow">${act('copy','Copy my code','btn subtle')}${act('restore','Load code','btn subtle')}</div>`)}
      <div id="transfer" role="status"></div>${backup?act('undo-preview','Undo last import','plain'):''}
      <p>${act('reader',ic('folder-open')+' Local PDFs','plain')}</p><p>${link('help','Study guide and shortcuts '+ic('arrow-right',15),'plain')}</p>`);
  }
  const transferAPI=window.StudyTransfer;
  function previewImport(progress,undo=false){
    importPreview={progress,undo};
    const s=progress.study;
    $('#transfer').innerHTML=`<div class="callout"><b>${undo?'Before the last import':'Preview this backup'}</b>
    <p>${Object.keys(progress.attempts).length} checks · ${Object.keys(progress.notes).length+Object.keys(s.pages).length} notes · ${Object.keys(s.stars).length} bookmarks · ${Object.keys(progress.highlights).length} marked screens</p>
    <p>${undo?'Undo will restore this record.':'Merge keeps both sets of progress. Incoming entries take precedence on the same item. Replace loads only the imported record.'}</p>
    <div class="smallrow">${undo?act('apply:undo','Restore previous progress'):act('apply:merge','Merge')+act('apply:replace','Replace','btn subtle')}</div></div>`;
  }
  async function transferAction(action,mode,file){
    try{
      if(action==='download'){
        const body=JSON.stringify({app:'nur2261-adult2',exportedAt:new Date().toISOString(),progress:core.normalize(state,data)});
        const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:'application/json'}));a.download='Adult-II-progress-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);return;
      }
      if(action==='copy'){
        const code=await transferAPI.encode(state,data);
        if(!$('#code'))return;$('#code').value=code;$('#code').select();
        try{await navigator.clipboard.writeText(code);$('#transfer').textContent='Code copied.';}catch{$('#transfer').textContent='Select and copy the code above.';}return;
      }
      if(action==='apply'&&importPreview){
        const {progress,undo}=importPreview;
        const next=mode==='merge'?transferAPI.merge(state,progress,data):progress;
        transferAPI.persist(localStorage,STORAGE_KEY,state,next,undo);
        importPreview=null;protectSaved=false;state=next;modal.close();storageOK=true;warning.hidden=true;
        if(location.hash==='#home'||!location.hash)render();else go('#home');toast(undo?'Previous progress restored.':'Progress imported.');return;
      }
      if(action==='undo-preview'){
        const raw=JSON.parse(localStorage.getItem(STORAGE_KEY+'-before-import'));
        previewImport(transferAPI.validate(raw.progress,data),true);return;
      }
      if(file){
        if(file.size>12000000)throw Error('Choose an Adult II progress backup.');
        const raw=JSON.parse(await file.text());
        if(raw.app!=='nur2261-adult2')throw Error('This backup is for a different course.');
        previewImport(transferAPI.validate(raw.progress,data));return;
      }
      previewImport((await transferAPI.decode($('#code').value.trim(),data)).progress);
    }catch(err){importPreview=null;if($('#transfer'))$('#transfer').textContent='Unable to complete the transfer. '+err.message;}
  }
  function guide(){
    return head('Study Paths','How to study')+`<div class="columns"><div class="stack">
    ${box('Study a lesson','<p>Open a path and choose Begin. Think through each cue, say your answer and reveal the explanation. Next records the reading step. Choose an outline entry to jump without marking skipped steps as read.</p><p>After each check, compare your response with the rationale for every option. A completed lesson means you read each step and tried each check.</p>'+link('progress','Full path checklist','btn subtle'))}
    ${box('Practice and return','<p>Transfer A and B use new patients. The infusion case adds observations in stages. Lesson recall, short cases and format drills reuse course checks or teaching sequences. Submit a full set before reviewing its key and rationales. They have their own scores. Retrying a lesson check updates your latest result.</p><p>Review separates missed and uncertain checks. First-try accuracy uses questions with a known first result. Earlier attempts without a recorded date are ready for review.</p>'+link('practice','Practice','plain'))}</div>
    <div class="stack">${box('Reading tools','<p>Use Notes for a shared lesson note or a private step note. Select text to quote, highlight, underline or strike it out. Save a screen to find it in Review.</p><p>Press E to expand more detail. On a large display press R to follow a line with the reading bar. Use Settings to change text size or move progress between devices.</p>'+act('settings','Move progress','plain'))}
    ${box('Study materials','<p>The PDF practice and key are from the earlier print edition. Use the explanation under each web check for its current rationale. Use Show PDF inside a lesson for the related Simple Nursing sheet. Videos require internet access and depend on the educator’s player settings. Both are optional. Use the assigned ATI readings and your current course instructions for clinical review.</p>'+link('library/coverage','ATI reading log','plain'))}</div></div>`;
  }

  // A local reference can be used in several lessons, but never enters a backup.
  const connectedDocuments=new Map(),localURLs=new Map();
  const pdfEngine=()=>window.GuideReader.library(),safe=h;
  const bookRef=(id,page,label)=>act('reader:'+id+':'+page,ic('file-text',15)+' '+h(label),'plain ref-link');
  const bookTitle=id=>id==='Guide'?'Adult II · Guided Learning':D.sources[id].title+' · ATI '+D.sources[id].edition;
  function disconnectBook(id){
    closeReader?.();
    if(localURLs.has(id))URL.revokeObjectURL(localURLs.get(id));
    localURLs.delete(id);connectedDocuments.delete(id);
  }
  function openBooks(id,page=1){
    if(!id){
      pop('Local PDFs',`<p>Open a book at the page cited in a lesson. Files you choose stay in this browser tab and are excluded from progress backups.</p>
        ${['Guide',...Object.keys(D.sources)].map(k=>`<div class="split book-row">${bookRef(k,1,bookTitle(k))}<small>${connectedDocuments.has(k)?'Connected':k==='Guide'&&$('#guide-pages')?'Included':'Choose PDF'}</small></div>`).join('')}
        <p class="fine">All 65 Simple Nursing sheets are included. Use Show PDF in the lesson or visit ${link('library/sheets','Simple Nursing','inline')}.</p>`);
      return;
    }
    if(id!=='Guide'&&!Object.hasOwn(D.sources,id))return;
    const embedded=id==='Guide'&&$('#guide-pages');
    if(embedded&&!connectedDocuments.has(id)){
      const bytes=Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0));
      connectedDocuments.set(id,new File([bytes],'Adult II - Guided Learning.pdf',{type:'application/pdf'}));
    }
    const f=connectedDocuments.get(id),heading=bookTitle(id);
    pop(heading,`<div class="split"><span>Reference · p. ${page}</span>${act('reader','All local PDFs','plain')}</div>
      ${f?`<p class="fine">${text(f.name)}</p><div class="smallrow" id="book-tools"><a class="plain" id="separate-pdf" target="_blank" rel="noopener">Open in new tab ${ic('arrow-up-right',15)}</a>${act('open-book','Show PDF','btn subtle','id="inline-book"')}</div>`:''}
      ${embedded?'':`<p>${id==='Guide'?'Use your copy of Adult II - Guided Learning.pdf.':'Select your copy of the assigned ATI edition to use the page references.'} This file stays in this tab.</p><div class="smallrow"><label class="btn subtle">${ic('folder-open',16)}${f?'Change PDF':'Choose PDF'}<input class="sr-only" id="book-file" type="file" accept=".pdf,application/pdf"></label>${f?act('disconnect','Disconnect PDF','plain','id="disconnect"'):''}</div><p role="status" class="fine" id="book-message"></p>`}`,true);
    if(f){
      if(!localURLs.has(id))localURLs.set(id,URL.createObjectURL(f));
      const url=localURLs.get(id),button=$('#inline-book');
      $('#separate-pdf').href=url+'#page='+page;
      button.onclick=()=>readPDF(button,id,page,url);
      button.click();
    }
    if(embedded)return;
    if(f)$('#disconnect').onclick=()=>{disconnectBook(id);openBooks(id,page);};
    $('#book-file').onchange=async e=>{
      const selected=e.target.files[0];if(!selected)return;
      const status=$('#book-message');
      try{
        if(!(await selected.slice(0,1024).text()).includes('%PDF-'))throw Error();
        if(!status?.isConnected||!modal.open)return;
        disconnectBook(id);connectedDocuments.set(id,selected);openBooks(id,page);
      }catch{status.textContent='Choose a readable PDF file.';}
    };
  }
  let closeReader;

function readPDF(trigger,name,start,url){
 if(trigger.getAttribute('aria-expanded')==='true'){closeReader?.();return}
 closeReader?.();
 const box=document.createElement('section');
 box.className='pdf-box';box.setAttribute('aria-label',name+' reader');
 const button=(id,t)=>`<button type="button" class="plain" data-pdf="${id}" ${id==='out'?'aria-label="Zoom out"':id==='in'?'aria-label="Zoom in"':''}>${t}</button>`;
 box.innerHTML=`<div class="pdf-tools">${button('prev','Previous')}<label>Page <input type="number" min="1" value="${start}" aria-label="PDF page"></label><small></small>${button('next','Next')+button('out','−')+button('in','+')+button('fit','Fit')+button('full','Full screen')}</div>
 <div class="pdf-view" tabindex="0"></div><div class="split"><small role="status">Opening PDF…</small>${button('hide','Hide PDF')}</div>`;
 if(trigger.closest('dialog'))trigger.closest('dialog').classList.add('wide');
 trigger.after(box);trigger.textContent='Hide PDF';trigger.setAttribute('aria-expanded','true');
 const get=x=>box.querySelector(x),view=get('.pdf-view'),input=get('input'),status=get('[role="status"]');
 let p=start,z=1,file=connectedDocuments.get(name),task,doc,job,ticket=0,paused=false;
 function dismiss(){
  if(paused)return;
  modal.classList.remove('pdf-dialog');paused=true;ticket++;observer.disconnect();job?.cancel();task?.destroy().catch(()=>{});
  box.remove();trigger.textContent='Show PDF';trigger.setAttribute('aria-expanded','false');if(trigger.classList.contains('reader-anchor'))trigger.remove();
  document.removeEventListener('keydown',escape,true);

  if(closeReader===dismiss)closeReader=null
 }
 closeReader=dismiss;
 const observer=new MutationObserver(()=>{if(!box.isConnected||box.closest('dialog:not([open])'))dismiss()});
 observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
 function escape(e){if(e.key==='Escape'&&box.classList.contains('pdf-full')){e.preventDefault();e.stopPropagation();zoomFull()}}
 document.addEventListener('keydown',escape,true);
 function zoomFull(){
  const full=box.classList.toggle('pdf-full');
  get('[data-pdf="full"]').textContent=full?'Exit full screen':'Full screen';
  box.closest('dialog')?.classList.toggle('pdf-dialog',full);
  draw()
 }
 function nativePage(){
  view.innerHTML=`<iframe title="${safe(name)}" src="${safe(url.split('#')[0])}#page=${p}&amp;zoom=${Math.round(z*100)}"></iframe>`;
  status.textContent='Use the original PDF link if the preview is blocked.'
 }
 async function draw(){
  if(paused)return;
  const seq=++ticket;
  if(doc)p=Math.min(p,doc.numPages);p=Math.max(1,Math.floor(p)||1);
  input.value=p;const separate=$('#separate-pdf');if(separate)separate.href=url+'#page='+p;get('[data-pdf="prev"]').disabled=p===1;get('[data-pdf="next"]').disabled=!!doc&&p===doc.numPages;
  if(!doc){if(!file)nativePage();return}
  try{
   job?.cancel();status.textContent='Opening page '+p+'…';
   const page=await doc.getPage(p);if(paused||seq!==ticket)return;
   const width=page.getViewport({scale:1}).width;
   const scaled=page.getViewport({scale:Math.max(180,view.clientWidth-18)/width*z});
   const density=Math.min(window.devicePixelRatio||1.5,2,Math.sqrt(10000000/(scaled.width*scaled.height)));
   const canvas=document.createElement('canvas');
   canvas.width=Math.ceil(scaled.width*density);canvas.height=Math.ceil(scaled.height*density);
   canvas.style.width=Math.round(scaled.width)+'px';canvas.setAttribute('aria-label',name+' page '+p);
   job=page.render({canvasContext:canvas.getContext('2d'),viewport:scaled,transform:[density,0,0,density,0,0]});
   await job.promise;
   if(paused||seq!==ticket)return;
   view.replaceChildren(canvas);view.scrollTo(0,0);
   status.textContent=bookTitle(name)+' · '+Math.round(z*100)+'%'
  }catch{if(!paused&&seq===ticket)nativePage()}
 }
 input.onchange=()=>{p=+input.value;draw()};
 box.onclick=e=>{
  const cmd=e.target.closest('[data-pdf]')?.dataset.pdf;
  if(!cmd)return;
  if(cmd==='hide'){box.closest('dialog')?.classList.remove('pdf-dialog');dismiss();trigger.focus();return}
  if(cmd==='full'){zoomFull();return}
  if(cmd==='prev')p--;if(cmd==='next')p++;
  if(cmd==='fit')z=1;if(cmd==='out')z=Math.max(.5,z-.25);if(cmd==='in')z=Math.min(4,z+.25);
  draw()
 };
 if(!file)return draw();
 (async()=>{
  try{
   const [lib,bytes]=await Promise.all([pdfEngine(),file.arrayBuffer()]);if(paused)return;
   task=lib.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:true,useWorkerFetch:false,useWasm:false});
   task.onPassword=()=>{task.destroy();if(!paused)nativePage()};
   doc=await task.promise;if(paused)return;
   input.max=doc.numPages;get('.pdf-tools small').textContent='of '+doc.numPages;draw()
  }catch{if(!paused){file=null;draw()}}
 })()
}

  const highlighter=window.StudyHighlights.create({getState:()=>state,onChange:highlights=>{state.highlights=highlights;save();return storageOK;}});
  const readingBar=window.StudyReadingBar.create(document.querySelector('#reading-bar-toggle'));
  function filterItems(field){
    const words=field.value.trim().toLowerCase().split(/\s+/);
    const scope=field.closest('.box'),items=scope.querySelectorAll('.filter-item');
    let visible=0;
    for(const node of items){
      const hay=(node.textContent+' '+node.dataset.more).toLowerCase();
      node.hidden=!words.every(word=>hay.includes(word));if(!node.hidden)visible++;
    }
    const empty=scope.querySelector('.empty-filter');if(empty)empty.hidden=visible>0;
  }
  function syncTheme(){
    const dark=document.documentElement.dataset.theme==='dark';
    $('#theme-toggle').innerHTML=ic(dark?'sun':'moon',20);
  }
  const tool=(id,title,icon)=>act(id,ic(icon,20),'icon',`aria-label="${title}" title="${title}"`);
  $('#theme-toggle').insertAdjacentHTML('beforebegin',tool('search','Search pathway','search'));
  $('#tools').insertAdjacentHTML('beforeend',tool('settings','Settings and progress','settings-2'));
  new MutationObserver(syncTheme).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  syncTheme();fontSize=readSize(fontSize);
  window.AdultNotebook={quote:quote=>editNote(extraID||screenID(),'page',quote)};
  document.addEventListener('input',e=>{
    const el=e.target;
    if(el.dataset.search==='filter')filterItems(el);
    if(el.dataset.search==='global')$('#search-results').innerHTML=searchDirectory(el.value);
    if(el.dataset.notekey){
      const key=el.dataset.notekey,notes=el.dataset.kind==='lesson'?state.notes:study().pages;
      if(el.value.trim())notes[key]=el.value;else delete notes[key];save();
      $('#note-status').textContent=storageOK?'Saved on this device.':'Session only. Export before closing.';
      const b=main.querySelector('[data-action="note"]');
      if(b)b.innerHTML=ic('notebook-pen',16)+([...modal.querySelectorAll('textarea')].some(a=>a.value.trim())?' My notes':' Notes');
    }
  });
  document.addEventListener('input',e=>{
    if(e.target.matches?.('#exam-fields [data-number]'))examChange(e.target.closest('form'),routePieces[1],Number(routePieces[2])||0);
  });
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.dataset.log){if(el.checked)study().reading[el.dataset.log]=true;else delete study().reading[el.dataset.log];save();}
    if(el.id==='path-filter')go('#review/'+el.dataset.tab+(el.value?'/'+el.value:''));
    if(el.id==='backup-file'&&el.files[0])transferAction('load','',el.files[0]);
    if(el.closest('#exam-fields'))examChange(el.closest('form'),routePieces[1],Number(routePieces[2])||0);
  });
  modal.addEventListener('close',()=>{
    if(address==='review/notes'||address==='review/journal')render(undefined,false);
  });
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]');
    if(a&&a.closest('dialog'))a.closest('dialog').close();
    const b=e.target.closest('[data-action]');if(!b)return;
    const [name,id,arg]=b.dataset.action.split(':');
    const key=extraID||screenID(),pos=indexByID.get(key),l=current?.lesson||pos?.l;
    switch(name){
      case 'close':modal.close();break;
      case 'reader':openBooks(id,+arg||1);break;
      case 'search':pop('Search pathway',searchBox('Search lessons, terms or study tools','global')+`<div id="search-results">${searchDirectory('')}</div>`,true);modal.querySelector('input').focus();break;
      case 'settings':settings();break;
      case 'larger':case 'smaller':fontSize=readSize(fontSize+(name==='larger'?.05:-.05));try{localStorage.setItem(STORAGE_KEY+'-font',String(fontSize));}catch{}break;
      case 'download':case 'copy':case 'restore':case 'undo-preview':case 'apply':transferAction(name,id);break;
      case 'outline':pop('Outline',main.querySelector('.side').innerHTML);break;
      case 'extra-source':sourceContext={lesson:l};openSources();break;
      case 'note':editNote();break;
      case 'edit':editNote(arg,id);break;
      case 'terms':pop('Lesson glossary',l?.terms?.length?presentation.definitions(l,l.terms):link('library/terms','Open the full glossary','plain'));break;
      case 'star':
        if(study().stars[id])delete study().stars[id];else study().stars[id]=true;
        save();if(address==='review/saved')render(undefined,false);else b.outerHTML=star(id);break;
      case 'reflect':reflect(id,arg);break;
      case 'journal':{
        const value=$('#reflect-text').value.trim();
        if(!value){$('#reflect-text').focus();return;}
        study().journal[arg||'r'+Date.now()]={text:value,date:Date.now(),question:id||''};
        save();modal.close();toast('Reflection saved.');break;
      }
      case 'film':{
        const video=videos.find(v=>v.id===id);if(!video)return;
        const f=study().films;if(f[id]===arg)delete f[id];else f[id]=arg;
        save();b.closest('.film-actions').outerHTML=filmControls(video);
        if(['saved','watched','unwatched'].includes(routePieces[2]))render(undefined,false);
        break;
      }
      case 'retry':{
        const queue=id.split(',').filter(x=>questionMap.has(x));
        if(!queue.length)return;
        if(state.review&&state.review.queue.some(x=>!state.review.answers[x])&&address.split('/')[0]!=='review-done'){
          pop('Start another review?',`<p>This replaces the unfinished queue. Your submitted answers remain saved.</p>${act('startqueue:'+id,'Start new queue')} ${act('close','Cancel','plain')}`);
        }else startReview(queue);
        break;
      }
      case 'startqueue':modal.close();startReview(id.split(','));break;
      case 'fast':{
        const g=prompts.find(v=>v.p.id===id),n=+arg;study().fast[g.rows[n].s.id]=true;
        const next=g.rows[n+1]?'fast/'+id+'/'+(n+1):'fast';
        study().resume=next==='fast'?'':next;save();go('#'+next);break;
      }
      case 'stage':{
        const j=Number(routePieces[2]),q=exams.get('TC').questions[j];
        if(routePieces[1]==='TC'&&q&&core.ready(q,study().runs.TC.answers[q.id]))go('#test/TC/'+(j+1));
        break;
      }
      case 'flag':{
        const flags=study().runs[routePieces[1]].flags;
        if(flags[id])delete flags[id];else flags[id]=true;save();render(undefined,false);break;
      }
      case 'submit':{
        const run=study().runs[id],set=exams.get(id);
        if(answeredIn(set,run)!==set.questions.length)return;
        if(run.done)return;run.done=true;recordSet(id);save();render();break;
      }
      case 'retake':pop('Retake this set?',`<p>This replaces the current responses. Your first recorded score is kept. Your lesson progress stays saved.</p>${act('resetset:'+id,'Retake set')} ${act('close','Cancel','plain')}`);break;
      case 'resetset':if(study().runs[id]?.done&&!study().results[id])recordSet(id);delete study().runs[id];save();modal.close();go('#test/'+id+'/0');break;
    }
  });

  window.StudyApp={render};
  save();render();
})();
