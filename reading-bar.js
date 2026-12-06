(function () {
  'use strict';
  function create(toggle) {
    const wide = matchMedia('(min-width:1024px) and (min-height:600px)');
    const guide = document.createElement('div');
    guide.id = 'reading-bar';
    guide.className = 'reading-bar';
    guide.hidden = true;
    guide.innerHTML = ['left','right'].map(side=>`<div class="reading-bar-handle reading-bar-handle-${side}" role="slider" tabindex="0" aria-label="Reading bar position, ${side} handle" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-describedby="reading-bar-help" title="Drag to move the reading bar"><span aria-hidden="true">⠿</span></div>`).join('')+'<span id="reading-bar-help" class="sr-only">Click the bar or drag either end. Up and Down move to the next or previous text line. Right activates Next; Left activates Back. Toggle Reading bar again or press Escape to turn off.</span>';
    document.body.append(guide);
    const handles = [...guide.querySelectorAll('.reading-bar-handle')];
    let card = null, enabled = false, center = null, frame = 0, drag = null, snapped = null, navigationHandle = null;
    let bounds = {min:0,max:0,line:36};
    const observer = new ResizeObserver(schedule);
    const clamp = (value,min,max) => Math.max(min,Math.min(max,value));

    // This is a temporary reading aid, never saved in progress or annotations.
    function turnOff(returnFocus = false) {
      enabled = false;
      document.body.classList.remove('reading-bar-open');
      center = null;
      snapped = null;
      navigationHandle = null;
      stopDrag();
      guide.hidden = true;
      toggle.setAttribute('aria-pressed','false');
      toggle.title = 'Show a draggable guide across one line of text (R)';
      if(returnFocus && !toggle.hidden)toggle.focus({preventScroll:true});
    }
    function stopDrag() {
      const pointer = drag?.id, handle = drag?.handle;
      drag = null;
      guide.classList.remove('is-dragging');
      if(pointer !== undefined && handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);
    }
    function schedule() {
      if(!frame)frame = requestAnimationFrame(layout);
    }
    // Measure rendered text, including wraps and inline emphasis, without changing
    // the DOM or the user's selection. Range rectangles use actual font metrics.
    function textLines() {
      const fragments = [], range = document.createRange();
      const walker = document.createTreeWalker(card,NodeFilter.SHOW_TEXT);
      const ignored = '.sr-only,[hidden],[aria-hidden="true"],.card-bottom,.check-actions,.check-format,.case-tag,.choice-letter,button,input,select,textarea,script,style';
      let node;
      while((node=walker.nextNode())){
        const parent=node.parentElement;
        if(!node.textContent.trim() || parent.closest(ignored))continue;
        const style=getComputedStyle(parent);
        if(style.visibility==='hidden' || style.visibility==='collapse')continue;
        const closed=parent.closest('details:not([open])');
        if(closed && !closed.querySelector('summary')?.contains(node))continue;
        range.selectNodeContents(node);
        [...range.getClientRects()].forEach((rect,fragment)=>{
          if(rect.width<.5 || rect.height<1)return;
          fragments.push({top:rect.top,bottom:rect.bottom,height:rect.height,node,fragment,
            lineHeight:parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.5});
        });
      }
      const lines=[];
      fragments.sort((a,b)=>a.top-b.top);
      for(const part of fragments){
        const previous=lines[lines.length-1], middle=(part.top+part.bottom)/2;
        if(previous && Math.abs(middle-previous.center)<=Math.min(part.height,previous.bottom-previous.top)*.55){
          previous.top=Math.min(previous.top,part.top);
          previous.bottom=Math.max(previous.bottom,part.bottom);
          previous.center=(previous.top+previous.bottom)/2;
          previous.height=Math.max(previous.height,part.lineHeight,previous.bottom-previous.top+4);
          previous.parts.push(part);
        }else lines.push({top:part.top,bottom:part.bottom,center:middle,
          height:Math.max(part.lineHeight,part.height+4),parts:[part]});
      }
      for(const line of lines)line.height=clamp(line.height,24,80);
      return lines;
    }
    function snappedIndex(lines) {
      return snapped?lines.findIndex(line=>line.parts.some(part=>part.node===snapped.node && part.fragment===snapped.fragment)):-1;
    }
    function follow(line) {
      snapped=line.parts[0];
      center=line.center;
    }
    function layout() {
      frame = 0;
      const available = Boolean(card?.isConnected && wide.matches);
      toggle.hidden = !available;
      if(!available){turnOff();return;}
      if(!enabled)return;
      const rect = card.getBoundingClientRect();
      const text = card.querySelector('.idea-body, .choice, .answer-help, p') || card;
      const textStyle = getComputedStyle(text);
      let line = clamp(parseFloat(textStyle.lineHeight) || parseFloat(textStyle.fontSize)*1.6,28,60);
      const lines=(snapped || center===null)?textLines():[];
      let index=snappedIndex(lines);
      if(center===null && lines.length){
        index=lines.findIndex(row=>row.parts.some(part=>text.contains(part.node)));
        if(index<0)index=0;
        follow(lines[index]);
      }
      if(index>=0){center=lines[index].center;line=lines[index].height;}
      else snapped=null;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0, bottom = top + (viewport?.height || innerHeight);
      // Keep the entire line and both 44px controls inside the visible card.
      const half = Math.max(22,line/2);
      bounds = {min:Math.max(top+half+8,rect.top+half+8),max:Math.min(bottom-half-8,rect.bottom-half-8),line};
      if(bounds.max < bounds.min){guide.hidden=true;stopDrag();return;}
      if(center === null){const r=text.getBoundingClientRect();center=r.top+line/2;}
      center = clamp(center,bounds.min,bounds.max);
      const left = rect.left, right = rect.right;
      Object.assign(guide.style,{left:left+'px',top:(center-line/2)+'px',width:(right-left)+'px',height:line+'px'});
      const value = String(Math.round((center-bounds.min)/Math.max(1,bounds.max-bounds.min)*100));
      for(const handle of handles){
        handle.setAttribute('aria-valuenow',value);
        handle.setAttribute('aria-valuetext',index>=0?`Line ${index+1} of ${lines.length}`:`${value}% down the visible text`);
      }
      guide.hidden = false;
    }
    toggle.addEventListener('click',() => {
      if(enabled){turnOff();return;}
      if(!wide.matches || !card?.isConnected)return;
      enabled = true;
      document.body.classList.add('reading-bar-open');
      toggle.setAttribute('aria-pressed','true');
      toggle.title = 'Turn off reading bar (R)';
      layout();
      handles[0].focus({preventScroll:true});
    });
    for(const handle of handles){
    handle.addEventListener('pointerdown',event => {
      if(event.button !== 0 || drag)return;
      event.preventDefault();
      handle.focus({preventScroll:true});
      snapped = null;
      drag = {id:event.pointerId,handle,offset:event.clientY-center};
      handle.setPointerCapture(event.pointerId);
      guide.classList.add('is-dragging');
    });
    handle.addEventListener('pointermove',event => {
      if(drag?.id !== event.pointerId || drag.handle !== handle)return;
      center = event.clientY-drag.offset;
      schedule();
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(event,e=>{
      if(drag?.id === e.pointerId && drag.handle === handle)stopDrag();
    });
    handle.addEventListener('keydown',event => {
      if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return;
      if(event.key==='ArrowLeft' || event.key==='ArrowRight'){
        event.preventDefault();
        // Reuse the actual controls so grading gates and end-of-lesson actions
        // are identical to clicking Back or Next. Holding a key never skips parts.
        if(event.repeat || navigationHandle || !enabled || guide.hidden)return;
        const button=document.querySelector(event.key==='ArrowRight'?'#next-step':'#back-step, .lesson-nav a.secondary');
        if(!button || button.disabled || button.hidden || button.getAttribute('aria-disabled')==='true' || !button.getClientRects().length)return;
        navigationHandle=handle;
        button.click();
        return;
      }
      const moves = {ArrowDown:1,ArrowUp:-1,PageDown:5,PageUp:-5};
      if(event.key==='Escape'){event.preventDefault();turnOff(true);return;}
      if(!['Home','End'].includes(event.key) && !(event.key in moves))return;
      event.preventDefault();
      const lines=textLines();
      if(!lines.length)return;
      let index=snappedIndex(lines);
      if(index<0)index=lines.reduce((best,line,i)=>Math.abs(line.center-center)<Math.abs(lines[best].center-center)?i:best,0);
      index=event.key==='Home'?0:event.key==='End'?lines.length-1:clamp(index+moves[event.key],0,lines.length-1);
      const target=lines[index];
      follow(target);
      const viewport=window.visualViewport, top=viewport?.offsetTop||0;
      const half=Math.max(22,target.height/2), min=top+half+8, max=top+(viewport?.height||innerHeight)-half-8;
      const delta=target.center-clamp(target.center,min,max);
      if(delta)window.scrollTo(window.scrollX,window.scrollY+delta);
      // Keep the target attached to its text while iPad viewport scrolling settles.
      layout();schedule();
    });
    }
    // The translucent band passes input through. A plain click focuses a handle,
    // while selections, saved marks, and question controls keep their own actions.
    document.addEventListener('click',event=>{
      if(!enabled || guide.hidden || !card?.contains(event.target) || event.defaultPrevented)return;
      if(event.target.closest('a,button,input,select,textarea,label,summary,[contenteditable],.user-highlight'))return;
      if(window.getSelection()?.toString())return;
      const rect=guide.getBoundingClientRect();
      if(event.clientX>=rect.left && event.clientX<=rect.right && event.clientY>=rect.top && event.clientY<=rect.bottom)
        handles[0].focus({preventScroll:true});
    });
    // Manual page scrolling keeps the ruler in place; keyboard scrolling follows
    // its measured text anchor until the user scrolls or drags again.
    document.addEventListener('wheel',()=>{snapped=null;},{passive:true});
    document.addEventListener('touchstart',()=>{snapped=null;},{passive:true});
    // Narrowing the window ends the opt-in; widening it does not reopen the bar.
    wide.addEventListener('change',()=>{if(!wide.matches)turnOff();schedule();});
    window.addEventListener('resize',schedule,{passive:true});
    window.addEventListener('scroll',schedule,{passive:true});
    window.visualViewport?.addEventListener('resize',schedule,{passive:true});
    window.visualViewport?.addEventListener('scroll',schedule,{passive:true});
    function mount(root,{reset=false}={}) {
      // A saved-progress update can repaint the same page while the guide has
      // focus. Keep that focus through render() just as with arrow navigation.
      if(card!==root && enabled && handles.includes(document.activeElement))navigationHandle=document.activeElement;
      const returnFocus=reset?navigationHandle:null;
      if(card!==root){observer.disconnect();stopDrag();card=root;if(card)observer.observe(card);}
      if(reset){stopDrag();center=null;snapped=null;navigationHandle=null;}
      layout();
      // render() focuses the new content; keep keyboard reading available only
      // when navigation was initiated from one of this guide's handles.
      if(returnFocus && enabled && !guide.hidden)returnFocus.focus({preventScroll:true});
    }
    return {mount};
  }
  window.StudyReadingBar = {create};
})();
