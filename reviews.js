/* Optional reading inside a lesson. Files chosen on the web stay in this tab. */
(function () {
  'use strict';
  const {sheets, reviews} = window.ADULT_GUIDES;
  const byScreen = new Map(reviews.map(row => [row.screen, row]));
  const courseNotes = {
    67: 'Plan for mobility early and continue checking for infection during healing. ATI Adult Medical Surgical, ch. 75.',
    89: 'Use 0.12–0.20 seconds for the usual adult PR interval. The sheet starts at 0.10. ATI Adult Medical Surgical, ch. 28, PDF p. 193.',
    105: 'Use the role limits in your course and facility policy when applying these examples.',
    254: 'Follow the prescribed fluid limit and sodium correction plan. A blanket instruction to stop all fluids can be unsafe. ATI Adult Medical Surgical, ch. 77.',
    256: 'Use the comparison for recognition. For treatment, follow the ordered fluid, insulin and potassium protocol in the ATI lesson.',
    352: 'Use laboratory testing to measure potassium. The ECG examples cannot predict an exact blood level.',
    354: 'Confirm which medications to hold with the dialysis team. ATI Adult Medical Surgical, ch. 57, PDF p. 392.'
  };
  const {available, reader, selected, dispose, device} = window.GuideReader;
  function el(tag, cls, text) {
    const e=document.createElement(tag);
    if(cls)e.className=cls;
    if(text)e.textContent=text;
    return e;
  }

  function refreshSlots(){
    for(const slot of document.querySelectorAll('.sn-place'))slot.sync();
    for(const control of document.querySelectorAll('.sn-device'))control.replaceWith(deviceControl());
  }
  function deviceControl(){
    const area=el('div','sn-device');
    const message=el('div','muted');
    message.setAttribute('role','status');
    const action=el('button','text-button');
    action.type='button';
    if(device.attached){
      message.textContent=device.saved?'Your 65 guides are saved in this browser.':'Your 65 guides are connected for this tab.';
      action.textContent=device.saved?'Remove saved guides from this browser':'Disconnect ZIP';
      action.onclick=async()=>{
        try{
          await device.forget();
          refreshSlots();
        }catch{message.textContent='The saved guides could not be removed. Try again.';}
      };
      area.append(message,action);
      return area;
    }
    const input=el('input');
    input.hidden=true;input.type='file';input.accept='.zip,application/zip,application/x-zip-compressed';
    const remember=el('input');remember.type='checkbox';
    const option=el('label','sn-remember');
    option.append(remember,document.createTextNode('Save guides in this browser on my private device'));
    action.textContent='Choose phone ZIP';
    action.onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      action.disabled=true;remember.disabled=true;message.textContent='Checking your guides…';
      try{
        await device.connect(file,remember.checked);
        refreshSlots();
      }catch(e){message.textContent=e.message;}
      finally{input.value='';action.disabled=false;remember.disabled=false;}
    };
    area.append(el('div','sn-name','Read all 65 guides here'),
      el('div','muted','Select “Adult II - Simple Nursing for Phone.zip” on your device. Files stay here. You can remove a saved copy in Sources.'),
      option,input,action,message);
    return area;
  }
  // A copy of the web app without the private library can still use local files.
  function choose(id) {
    const area=el('div','sn-file');
    const status=el('span','muted','Choose the matching PDF or folder for this tab. Your files stay on this device.');
    status.setAttribute('role','status');
    const option=folder=>{
      const input=el('input');
      input.type='file';input.accept='application/pdf,.pdf';input.hidden=true;
      if(folder&&!('webkitdirectory' in input))return;
      if(folder)input.webkitdirectory=true;
      const button=el('button','text-button',folder?'Choose folder':'Choose PDF');
      button.type='button';
      button.onclick=()=>input.click();
      input.onchange=()=>{
        const files=new Map();
        for(const f of input.files){
          if(!/\.pdf$/i.test(f.name))continue;
          const path=folder?f.webkitRelativePath.split('/').slice(1).join('/'):f.name;
          files.set(path.normalize('NFC'),f);
        }
        for(const [key,name]of Object.entries(sheets)){
          if(!folder&&key!==id)continue;
          const f=files.get((folder?name:name.split('/').pop()).normalize('NFC'));
          if(f)selected.set(key,f);
        }
        input.value='';
        if(!available(id))status.textContent='The named sheet was missing. Check the folder or filename.';
        refreshSlots();
      };
      area.append(button,input);
    };
    if(device.supported)area.append(deviceControl());
    option(false);option(true);area.append(status);
    return area;
  }

  function review(row, inLesson) {
    const id=row.sheet;
    const box=el('details',inLesson?'sn-disclosure':'sn-review sn-disclosure');
    const summary=el('summary');
    const heading=el('span','sn-heading');
    heading.append(el('span','sn-label','Simple Nursing'+(!inLesson&&row.step?' · Step '+row.step:'')),
                   el('span','sn-topic',row.title));
    const toggle=el('span','sn-switch');
    toggle.append(el('span','sn-show','Show PDF'),el('span','sn-hide','Hide PDF'));
    const cue=el('p','sn-cue',row.text);
    if(inLesson)cue.dataset.highlightBlock='sn-cue-'+id;
    const info=el('span','sn-reference');
    const name=sheets[id].split('/').pop().replace(/\.pdf$/i,'').replace(/^\d+ - /,'');
    info.append(el('span','sn-name',name),el('span','muted',row.section));
    const card=inLesson?el('div','sn-review sn-lesson'):box;
    if(inLesson){
      card.append(heading,cue,box);
      summary.append(info,toggle);
      box.append(summary);
    }else{
      summary.append(heading,toggle);
      box.append(summary,cue,info);
    }
    if(courseNotes[id])box.append(el('div','sn-course-note',courseNotes[id]));
    const slot=el('div','sn-place');
    const collapse=el('button','text-button sn-collapse','Hide PDF');
    collapse.type='button';
    collapse.onclick=()=>{
      box.open=false;summary.focus({preventScroll:true});
      summary.scrollIntoView({block:'center'});
    };
    box.append(slot,collapse);
    slot.sync=()=>{
      const current=slot.querySelector('.sn-reader');
      if(!box.open||!box.isConnected){current?.dispose();slot.replaceChildren();return;}
      if(available(id)){
        if(!current)slot.replaceChildren(reader(id,courseNotes[id]));
      }else if(current||!slot.firstChild){
        current?.dispose();
        slot.replaceChildren(choose(id));
      }
    };
    box.addEventListener('toggle',slot.sync);
    return card;
  }
  function mount(main,screen) {
    const row=byScreen.get(screen);
    if(!row)return;
    const card=main.querySelector('.study-card');
    if(!card||card.querySelector('.sn-review'))return;
    const box=review(row,true);
    card.insertBefore(box,card.querySelector('.inline-videos, .card-bottom'));
  }

  function appendSources(panel,lesson,auxScreen) {
    const rows=reviews.filter(row=>auxScreen?row.screen===auxScreen:row.lesson===lesson?.id);
    if((lesson||auxScreen)&&!rows.length)return;
    const section=el('section','source-entry sn-sources');
    section.append(el('h3',null,'Simple Nursing study guides'));
    section.append(el('p',null,'The study guides supplement your ATI lessons. Use the assigned ATI ranges and course protocols when a shortcut differs.'));
    if(device.supported)section.append(deviceControl());
    if(!lesson&&!auxScreen){
      section.append(el('p',null,'Look for a Simple Nursing page in the teaching step. Open Sources during a lesson to review all its matching sheets.'));
    }else{
      for(const row of rows)section.append(review(row,false));
      panel.closest('dialog')?.addEventListener('close',()=>{
        for(const box of section.querySelectorAll('.sn-disclosure'))box.open=false;
        for(const slot of section.querySelectorAll('.sn-place'))slot.sync();
      },{once:true});
    }
    panel.insertBefore(section,panel.querySelector('.source-entry:last-child'));
  }
  if(device.supported)device.ready.then(()=>{if(device.attached)refreshSlots();});
  window.AdultGuides={courseNotes,review,mount,appendSources,unmount:dispose,hasReview:screen=>byScreen.has(screen)};
})();
