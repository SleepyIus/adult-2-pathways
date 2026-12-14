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
  const subjectMap = new Map(data.subjects.map(s => [s.id, s]));
  let storageOK = true;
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
    if (raw) state = core.normalize(JSON.parse(raw), data);
    else state=window.AdultMigration.migrate(localStorage.getItem('nur2261.ati.paths.v1'),data,D);
  } catch (error) {
    storageFailure('Saved progress could not be loaded. You can study now, but this session may not survive a refresh. Allow site storage in your browser to keep your place.');
  }
  function save() {
    // Rendering an incoming update must not echo this tab's position back to
    // other open tabs and trigger a cycle of renders and lost keyboard focus.
    if(applyingStoredProgress)return;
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
  function pathCard(p){const s=pathStats(p);return `<article class="subject-card ${p.id==='CJ'?'high-yield-card':''}" data-path="${p.id}"><p class="eyebrow">${esc(p.label)}</p><h3><a href="${pathHref(p)}">${esc(p.name)}</a></h3><p class="muted">${s.lessons} lessons · ${s.checks} checks</p><div class="subject-progress"><div class="progress-label"><span>${s.complete} of ${s.lessons} lessons complete</span><span>${pathPercent(s)}%</span></div><progress value="${s.done}" max="${s.total}" aria-label="${esc(p.name)} progress"></progress></div><div class="button-row"><a class="primary" href="${pathHref(p)}">Open path</a>${s.done?`<a class="secondary" href="${pathResume(p)}">Resume path</a>`:''}</div></article>`;}
  function showHome(){
    current=null;sourceContext=null;activePath=null;
    main.innerHTML=`<section class="hero" aria-labelledby="home-title"><div><p class="eyebrow">NUR2261 · Adult Nursing II</p><h1 id="home-title">Choose your study path.</h1><p class="intro">Four course units, ongoing skills, and clinical judgment review. Learn one idea at a time and return where you left off.</p><a class="primary" id="continue-studying" href="${resumeHref()}">Continue studying</a><span class="resume-detail">${esc(resumeLabel())}</span></div><div class="hero-progress"><strong>4 + 1</strong><p>Course units + ongoing skills</p><p class="muted">Your progress is saved separately in every path.</p></div></section><div class="study-tools"><p class="muted">${storageOK?'Progress saves on this device and browser.':'Progress is currently kept in this tab.'}</p><a class="secondary" id="review-missed" href="#missed">Review missed or uncertain checks${state.missed.length?` (${state.missed.length})`:''}</a></div><section aria-labelledby="high-yield-title"><div class="section-head"><h2 id="high-yield-title">Clinical judgment review</h2><p class="muted">Patient cases and ECG bedside decisions</p></div>${pathCard(pathMap.get('CJ'))}</section><section aria-labelledby="subjects-title"><div class="section-head"><h2 id="subjects-title">Course study paths</h2><p class="muted">59 lessons · ATI readings · Simple Nursing reviews</p></div><div class="subject-grid">${paths.filter(p=>p.id!=='CJ').map(pathCard).join('')}</div></section><section class="progress-tools" id="progress-transfer" aria-label="Move progress between devices"></section>`;
    transfer.mount(document.querySelector('#progress-transfer'));
  }

  function showPath(id){
    const p=pathMap.get(id);if(!p){go('#home');return;}current=null;sourceContext=null;activePath=p;
    const s=pathStats(p),ls=pathLessons(p);
    main.innerHTML=`<div class="path-heading"><a class="text-button" href="#home">All paths</a><p class="eyebrow">${esc(p.label)}</p><h1>${esc(p.name)}</h1><p>${esc(p.description)}</p><p class="muted">${s.lessons} lessons · ${s.checks} checks · ${s.complete} lessons complete</p><progress value="${s.done}" max="${s.total}" aria-label="${esc(p.name)} progress"></progress><div class="button-row"><a class="primary" href="${pathResume(p)}">Continue this path</a><a class="secondary" href="#missed/${p.id}">Review missed or uncertain checks in this path</a></div></div>${p.objectives?.length?`<details class="outline"><summary>What this path covers</summary>${p.objectives.map(o=>`<section class="source-entry"><h2>${esc(o.title)}</h2>${o.parts.map(([h,b])=>`<h3>${esc(h)}</h3><p>${esc(b)}</p>`).join('')}</section>`).join('')}</details>`:''}<section aria-label="Lessons in this path"><h2>Choose a lesson</h2><ul class="lesson-list path-lessons">${ls.map(l=>{const progress=core.progress(l,state);return `<li><a href="${lessonHref(l.id)}" data-lesson="${l.id}"><span><span class="lesson-number">${p.id==='HY'?esc(subjectMap.get(l.subject).name)+' · ':esc(l.topic)+' · '}LESSON ${String(l.number).padStart(2,'0')}</span><span class="lesson-name">${esc(l.title)}</span><span class="muted">${l.steps.length} short steps · ${l.checks.length} checks</span></span><span class="lesson-status ${state.completed[l.id]?'done':''}">${state.completed[l.id]?'Complete':progress.done?'In progress':'Start'}</span></a></li>`;}).join('')}</ul></section>${p.unit!==undefined?practiceLinks(p.unit):''}${p.supplement?.length?`<details class="outline"><summary>Reading notes</summary>${p.supplement.map(x=>`<p>${esc(x)}</p>`).join('')}</details>`:''}`;
  }
  function lessonHeader(l, phase, index, total, review=false) {
    const s=subjectMap.get(l.subject);
    const p=pathMap.get(l.path), stats=pathStats(p);
    const lessonCode=l.path==='HY'?`HY-L${String(l.number).padStart(2,'0')}`:l.id;
    return `<div class="lesson-top"><div class="lesson-tools"><div class="lesson-path-navigation"><a class="lesson-back" href="${pathHref(p)}" aria-label="All lessons in ${esc(p.name)}"><span class="all-lessons-label">All lessons</span><span class="short-lessons-label" aria-hidden="true">Lessons</span></a><span class="path-tracker" title="${stats.complete} of ${stats.lessons} lessons complete"><span class="sr-only">Whole </span>Path <strong>${pathPercent(stats)}%</strong><span aria-hidden="true">·</span><span class="current-lesson" aria-label="Current lesson ${esc(lessonCode)}">${esc(lessonCode)}</span></span></div><details class="lesson-context"><summary aria-label="Lesson details"><span class="lesson-details-prefix">Lesson </span>details</summary><div class="lesson-context-body"><p class="eyebrow">${l.path==='HY'?'Meat and potatoes · ':'Full path · '}${esc(s.name)}</p>${l.topic?`<p class="topic-name">${esc(l.topic)}</p>`:''}<p class="focus-line">${esc(l.focus)}</p></div></details></div><h1 class="lesson-title">${esc(l.title)}</h1><div class="step-meta"><span class="phase">${review?'Missed-check review':phase==='Step'?'Learn the idea':'Check your understanding'}</span><span>${phase} ${index} of ${total}</span></div><progress value="${index}" max="${total}" aria-label="${phase} ${index} of ${total}"></progress></div>`;
  }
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
  function outline(l) {
    return `<details class="outline"><summary>Lesson outline</summary><ol>${l.steps.map((s,i)=>`<li><a href="${lessonHref(l.id,i)}">${esc(presentation.title(s))}${window.AdultGuides?.hasReview(s.id)?' · Simple Nursing':''}${state.read[s.id]?' · Read':''}</a></li>`).join('')}</ol><a href="${lessonHref(l.id,l.steps.length)}">${l.checks.length} checks</a>${l.foundation?.length?`<h3>Foundation lessons</h3><ul>${(Array.isArray(l.foundation)?l.foundation:[l.foundation]).map(id=>lessonMap.get(id)).filter(Boolean).map(x=>`<li><a href="${lessonHref(x.id)}">${esc(x.title)}</a></li>`).join('')}</ul>`:''}</details>`;
  }
  function showLesson(id,index) {
    const l=lessonMap.get(id);
    if (!l || !Number.isInteger(index) || index<0 || index>l.steps.length+l.checks.length) {go('#home');return;}
    current={mode:'lesson',lesson:l,index};sourceContext={lesson:l,index};activePath=pathMap.get(l.path);
    state.last={mode:'lesson',lesson:l.id,index};state.pathLast[l.path]=state.last;save();
    if(index===l.steps.length+l.checks.length){showRecap(l);return;}
    if(index>=l.steps.length){showQuestion(l,l.checks[index-l.steps.length],false);return;}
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
  function refsHTML(refs){return refs.map(([code,ch,a,b])=>{const s=D.sources[code];return `<p><strong>${esc(s.title)}</strong> · edition ${s.edition} · chapter ${ch} · ${esc(D.headings[code+ch]||"")}<br>Printed pages ${a}–${b} · PDF viewer pages ${a+s.offset}–${b+s.offset}</p>`;}).join('');}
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
function ecgStrip(n){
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
    const review=current?.mode==='review';
    const explain = value => presentation.text(questionMap.get(q.id).lesson,value);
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
    return `<div class="feedback" id="answer-feedback" tabindex="-1" aria-label="Answer feedback">${presentation.summary(q,{...result,uncertain:state.confidence[q.id]==='guessed'},review)}${q.review?`<p><a href="${lessonHref(q.review)}">Revisit the related lesson · ${esc(q.review)}</a></p>`:''}<h3 class="rationale-heading">Why each option fits or doesn’t</h3>${q.reason?`<p>${explain(q.reason)}</p>`:''}${reasons}</div>`;
  }
  function questionFields(q,value,result){
    return presentation.questionFields(q,value,result);
  }
  function showQuestion(l,q,review) {
    const answers=review?state.review.answers:state.attempts;
    const result=answers[q.id],value=answerValue(q,review);
    const n=review?state.review.index+1:l.checks.indexOf(q)+1,total=review?state.review.queue.length:l.checks.length;
    current={...current,question:q};sourceContext={lesson:l,index:l.steps.length+l.checks.indexOf(q)};
    activePath=pathMap.get(l.path);
    const format=q.exclusive?'Matrix — classify each row':{M:'Matching',S:'Select two',A:'Select all that apply',X:'Matrix — select all that apply in each row',O:'Ordered response',C:'Choose one'}[q.fmt]||'Choose one';
    const help=q.exclusive?'Choose one classification in every row.':{M:'Choose one letter for each row. Follow the directions in the question.',S:'Select exactly two options, then check your answer.',A:'Select every correct option, then check your answer.',X:'Select every supported column in each row. More than one column may apply.',O:'Place every displayed action in order. Use each letter once.'}[q.fmt]||'Select one option, then check your answer.';
    const fields=questionFields(q,value,result);
    main.innerHTML=`<div class="lesson-shell">${lessonHeader(l,'Check',n,total,review)}<article class="study-card"><span class="check-format">${format}</span>${q.stage?`<p class="eyebrow">${esc(q.stage)}</p>`:""}${q.story?`<p class="case-story">${esc(q.story)}</p>`:""}${q.id==="CASE1-Q1"?figure(D.caseStrip,"Six-second simulated strip. Count each QRS complex once."):""}<h2 id="question-title" class="question-title">${esc(q.stem)}</h2><p class="answer-help">${help}</p><form id="answer-form"><fieldset ${result?'disabled':''}><legend class="sr-only">${esc(q.stem)}</legend>${fields}${q.confidence?confidenceField(q,result):""}</fieldset><div class="check-actions" ${result?'hidden':''}><button class="primary" type="submit" id="check-answer" ${core.ready(q,value)?'':'disabled'}>Check answer</button><span class="selection-status" aria-live="polite" id="selection-status"></span></div></form>${feedback(q,result)}${sourceFooter()}</article><nav class="lesson-nav" aria-label="Check navigation"><button class="secondary" id="back-step" type="button">Back</button><button class="primary" id="next-step" type="button" ${result?'':'disabled'}>${n===total?(review?'Finish review':'Finish lesson'):'Next'}</button></nav>${review?'<p class="muted">Your lesson progress is kept while you review.</p>':outline(l)}</div>`;
    const form=document.querySelector('#answer-form');
    function readInputs(){if(q.fmt==='X')return q.rows.map((_,i)=>[...form.querySelectorAll(`input[data-row="${i}"]:checked`)].map(s=>Number(s.value)));if(['M','O'].includes(q.fmt))return [...form.querySelectorAll('select:not(#confidence)')].map(s=>s.value===''?null:Number(s.value));return [...form.querySelectorAll('input:checked')].map(s=>Number(s.value));}
    function updateSelection(){
      const val=readInputs(),drafts=review?state.review.drafts:state.drafts;
      drafts[q.id]=val;save();
      document.querySelector('#check-answer').disabled=!core.ready(q,val)||(q.confidence&&!state.confidence[q.id]);
      document.querySelector('#selection-status').textContent=q.confidence&&!state.confidence[q.id]?'Choose your confidence before checking.':q.fmt==='S'?`${val.length} of 2 selected`:q.fmt==='A'?`${val.length} selected`:core.ready(q,val)?'Ready to check':q.fmt==='O'?'Fill each position with a different letter.':q.fmt==='X'?(q.exclusive?'Choose one classification in every row.':'Choose at least one column in every row.'):'';
    }
    form.addEventListener('change',event=>{if(event.target.id==='confidence')state.confidence[q.id]=event.target.value;updateSelection();});
    if(!result)updateSelection();
    form.onsubmit=event=>{
      event.preventDefault();const val=readInputs();
      if((review?state.review.answers:state.attempts)[q.id] || !core.ready(q,val)||(q.confidence&&!state.confidence[q.id]))return;
      const correct=core.score(q,val),a={value:val,correct,count:(state.attempts[q.id]?.count||0)+1};
      state.attempts[q.id]=a;delete state.drafts[q.id];
      if(review){state.review.answers[q.id]=a;delete state.review.drafts[q.id];}
      if(q.confidence)state.confidence[q.id]=form.querySelector('#confidence').value;
      if(correct&&state.confidence[q.id]!=='guessed')state.missed=state.missed.filter(id=>id!==q.id);else if(!state.missed.includes(q.id))state.missed.push(q.id);
      reconcile();save();showQuestion(l,q,review);
      document.querySelector('#answer-feedback').focus({preventScroll:true});
      document.querySelector('#answer-feedback').scrollIntoView({block:'start',behavior:'auto'});
    };
    document.querySelector('#back-step').onclick=()=>{
      if(review)go(state.review.index?'#review/'+(state.review.index-1):'#missed');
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
    const q=l.checks.findIndex(q=>!state.attempts[q.id]);return q>=0?l.steps.length+q:l.steps.length+l.checks.length;
  }
  function showRecap(l){
    reconcile();save();const complete=Boolean(state.completed[l.id]);
    const tried=l.checks.filter(q=>state.attempts[q.id]).length;
    const correct=l.checks.filter(q=>state.attempts[q.id]?.correct).length;
    const missed=l.checks.filter(q=>state.missed.includes(q.id)).length;
    const route=pathLessons(pathMap.get(l.path));const next=route[route.findIndex(x=>x.id===l.id)+1];
    main.innerHTML=`<div class="lesson-shell">${lessonHeader(l,l.steps.length?'Step':'Check',l.steps.length||l.checks.length,l.steps.length||l.checks.length)}<section class="study-card complete-card"><div class="complete-symbol" aria-hidden="true">${complete?'✓':'·'}</div><p class="eyebrow">Lesson ${l.number} recap</p><h2>${complete?'A good place to pause.':'There’s a little more to explore.'}</h2><p>${complete?`You’ve read every step and tried all ${l.checks.length} checks.`:`You’ve read ${core.progress(l,state).ideas} of ${l.steps.length} steps and tried ${tried} of ${l.checks.length} checks.`}</p><p class="muted">${correct} of ${l.checks.length} checks correct on your latest attempts.${missed?` ${missed} saved for review.`:''}</p><div class="button-row">${!complete?`<a class="primary" href="${lessonHref(l.id,firstUnfinished(l))}">Return to unfinished work</a>`:next?`<a class="primary" href="${lessonHref(next.id)}">Next lesson</a>`:'<a class="primary" href="#home">All paths</a>'}${missed?'<a class="secondary" href="#missed">Review missed or uncertain checks</a>':''}${next||!complete?'<a class="secondary" href="#home">All paths</a>':''}</div>${sourceFooter()}</section><nav class="lesson-nav"><a class="secondary" href="${lessonHref(l.id,l.steps.length+l.checks.length-1)}">Back</a></nav>${outline(l)}${glossary(l)}</div>`;
    bindSources();
  }
  function startReview(queue){
    const returnTo=state.last?.mode==='lesson'?state.last:state.review?.returnTo||null;
    state.review={queue:[...queue],index:0,drafts:{},answers:{},returnTo};state.last={mode:'review'};save();go('#review/0');
  }
  function showMissed(pathId){
    current=null;sourceContext=null;activePath=pathMap.get(pathId)||null;
    const ids=data.lessons.filter(l=>!activePath||l.path===activePath.id).flatMap(l=>l.checks.map(q=>q.id)).filter(id=>state.missed.includes(id));
    const active=state.review && state.review.queue.some(id=>!state.review.answers[id]);
    main.innerHTML=`<div class="review-heading"><p class="eyebrow">A second look</p><h1>Review missed or uncertain checks</h1>${activePath?`<p>${esc(activePath.name)}</p>`:''}<p>${ids.length?`${ids.length} ${ids.length===1?'check is':'checks are'} waiting for another try. Feedback stays hidden until you check each answer. A correct, confident retry removes it from this list.`:'No missed checks are waiting. Any check you miss will appear here for another try.'}</p><div class="button-row">${ids.length?'<button class="primary" id="start-review" type="button">Review all missed checks</button>':''}${active?`<a class="secondary" href="#review/${state.review.index}">Resume current review</a>`:''}<a class="secondary" href="#home">All paths</a></div><ul class="review-list">${ids.map(id=>{
      const {lesson:l,question:q}=questionMap.get(id);
      return `<li><p class="eyebrow">${esc(pathMap.get(l.path).name)} · Lesson ${l.number} · Check ${l.checks.indexOf(q)+1}</p><h3>${esc(q.stem)}</h3><button class="text-button retry-one" data-id="${id}" type="button">Try this check</button> <a href="${lessonHref(l.id)}">Revisit lesson</a></li>`;
    }).join('')}</ul></div>`;
    main.insertAdjacentHTML('beforeend',reviewExtras());wireReflections();
    const start=document.querySelector('#start-review');if(start)start.onclick=()=>startReview(ids);
    document.querySelectorAll('.retry-one').forEach(b=>b.onclick=()=>startReview([b.dataset.id]));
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
    main.innerHTML=`<div class="lesson-shell"><section class="study-card complete-card"><div class="complete-symbol" aria-hidden="true">✓</div><p class="eyebrow">Review complete</p><h1>Keep building on it.</h1><p>${correct} of ${count} ${count===1?'check':'checks'} correct this time.</p><p class="muted">${state.missed.length?`${state.missed.length} ${state.missed.length===1?'check remains':'checks remain'} in your review list.`:'Your missed-check list is clear.'}</p><div class="button-row"><a class="primary" href="${resumeHref()}">Continue studying</a><a class="secondary" href="#home">All paths</a>${state.missed.length?'<a class="secondary" href="#missed">Review missed or uncertain checks</a>':''}</div></section></div>`;
  }
  function openSources(){
    const l=sourceContext?.lesson;
    let body='<p class="muted">Teaching and original practice questions follow your assigned ATI materials and the updated Adult II – Guided Learning PDF. Course topics are mapped by subject. Syllabus page numbers can differ from these ATI editions, especially in Mental Health. Simple Nursing is supplemental. Follow your current instructor and clinical protocols.</p>';
    if(l){
      body+=`<section class="source-entry"><h3>${esc(l.title||'ECG practice')}</h3>${l.pages?`<p>Study-path PDF viewer pages: teaching ${l.pages.learn}, practice ${l.pages.practice}, rationales ${l.pages.review}.</p>`:l.pdfPage?`<p>Study-path PDF viewer page ${l.pdfPage}.</p>`:''}${refsHTML(l.refs||[])}${extraSources(l)}</section>`;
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
    highlighter.mount(main.querySelector('.study-card'),id);
    readingBar.mount(main.querySelector('.lesson-shell .study-card'));
    wireZoom();
    studyTools?.mount({root:main,lessonId:current?.lesson?.id||auxScreen,title:current?.lesson?.title||sourceContext?.lesson?.title});
  }
  function render(route){
    window.AdultGuides?.unmount?.();highlighter.unmount();auxScreen=null;
    const parts=(typeof route==='string'?route:location.hash).slice(1).split('/');
    if(adultRoute(parts)){}
    else if(parts[0]==='lesson')showLesson(parts[1],/^\d+$/.test(parts[2]||'')?Number(parts[2]):0);
    else if(parts[0]==='path')showPath(parts[1]);
    else if(parts[0]==='missed')showMissed(parts[1]);
    else if(parts[0]==='review'&&parts.length===1)showMissed();
    else if(parts[0]==='review')showReview(/^\d+$/.test(parts[1]||'')?Number(parts[1]):0);
    else if(parts[0]==='review-done')finishReview();
    else showHome();
    document.body.classList.toggle('study-mode',Boolean(main.querySelector('.lesson-shell')));
    studyTools?.mount({root:main,lessonId:current?.lesson?.id||auxScreen,title:current?.lesson?.title||sourceContext?.lesson?.title});
    main.focus({preventScroll:true});window.scrollTo(0,0);
    // Start the guide on the new part's first line after resetting page scroll.
    readingBar.mount(main.querySelector('.lesson-shell .study-card'),{reset:true});
    document.title=current?`${current.lesson.title} · NUR2261 Adult II`:activePath?`${activePath.name} · NUR2261 Adult II`:'NUR2261 · Adult II study paths';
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
        const incoming=core.normalize(JSON.parse(event.newValue),data);
        applyingStoredProgress=true;state=incoming;render();
      }catch(error){/* Keep this tab's valid state if another writer is malformed. */}
      finally{applyingStoredProgress=false;}
    }
  });
  const highlighter=window.StudyHighlights.create({getState:()=>state,onChange:highlights=>{state.highlights=highlights;save();return storageOK;}});
  const readingBar=window.StudyReadingBar.create(document.querySelector('#reading-bar-toggle'));
  const studyTools=window.AdultStudyTools?.create({getState:()=>state,isSaved:()=>storageOK,onNote:(id,text)=>{if(text)state.notes[id]=text;else delete state.notes[id];save();return storageOK;}});
  const transfer=window.StudyTransfer.create({data,key:STORAGE_KEY,getState:()=>state,onChange:next=>{state=next;storageOK=true;warning.hidden=true;render('#home');}});
  window.StudyApp={render};
  save();render();
})();
