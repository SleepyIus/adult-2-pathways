/* Personal lesson notes using the original NUR2460 footer and dialog styles. */
(function () {
  'use strict';
  function create({getState,onNote,isSaved}) {
    const dialog=document.createElement('dialog');
    dialog.id='lesson-notes-dialog';dialog.setAttribute('aria-labelledby','lesson-notes-title');
    dialog.innerHTML='<div class="dialog-head"><h2 id="lesson-notes-title">My lesson notes</h2><button type="button" class="secondary" id="close-lesson-notes">Close</button></div><p id="lesson-notes-context" class="muted"></p><label class="transfer-label" for="lesson-note-text">What do you want to remember?</label><textarea class="progress-code" id="lesson-note-text" rows="7" maxlength="10000" aria-describedby="lesson-note-help lesson-note-status" placeholder="Write a key finding, your reasoning, or a question to revisit…"></textarea><p id="lesson-note-help" class="muted">Saves automatically for this lesson, across its teaching steps and checks. Export progress to take your notes to another device.</p><p id="lesson-note-status" role="status" aria-live="polite" class="transfer-message"></p>';
    document.body.append(dialog);
    const input=dialog.querySelector('textarea'),status=dialog.querySelector('#lesson-note-status');
    let key=null,trigger=null;
    function label(){
      if(!trigger)return;
      const saved=Boolean(getState().notes?.[key]);
      trigger.textContent=saved?'Notes •':'Notes';
      trigger.setAttribute('aria-label',saved?'Notes, saved note for this lesson':'Notes');
    }
    dialog.querySelector('#close-lesson-notes').onclick=()=>dialog.close();
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
    });
    input.addEventListener('input',()=>{
      if(!key)return;
      status.textContent=onNote(key,input.value)?'Saved on this device':'Not saved. Keep this tab open and allow browser storage.';
      label();
    });
    function mount({root,lessonId,title}) {
      if(dialog.open)dialog.close();
      key=lessonId;
      trigger=root.querySelector('.lesson-note-trigger');
      if(trigger)trigger.remove();
      const footer=root.querySelector('.lesson-shell .card-tools');
      if(!key||!footer){trigger=null;return;}
      trigger=document.createElement('button');trigger.type='button';trigger.className='text-button lesson-note-trigger';
      trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','lesson-notes-dialog');
      const sources=footer.querySelector('.local-sources');
      if(sources)sources.before(trigger);else footer.append(trigger);
      label();
      trigger.onclick=()=>{
        dialog.querySelector('#lesson-notes-context').textContent=title||'ECG practice';
        input.value=getState().notes?.[key]||'';
        status.textContent=isSaved?.()===false?'Not saved. Keep this tab open and allow browser storage.':input.value?'Saved on this device':'Saves automatically as you type';
        dialog.showModal();input.focus();
      };
    }
    return {mount};
  }
  window.AdultStudyTools={create};
})();
