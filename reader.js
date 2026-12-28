/* Render original PDF bytes locally. Never send a reader's selection to a service. */
(function(){
  'use strict';
  const {sheets,documents,archive} = window.ADULT_GUIDES;
  // Load the matching original PDF relative to the Adult II Pages site.
  const localRoot = './guides/';
  const fileRoot = null;
  const selected=new Map();
  const asset=id=>document.getElementById('sn-asset-'+id);
  const decode=id=>{
    const source=atob(asset(id).textContent);
    const data=new Uint8Array(source.length);
    for(let i=0;i<source.length;i++)data[i]=source.charCodeAt(i);
    return data;
  };
  function node(tag,cls,content){
    const e=document.createElement(tag);
    if(cls)e.className=cls;
    if(content!==undefined)e.textContent=content;
    return e;
  }
  function button(text,title,fn,cls=''){
    const b=node('button',cls,text);
    b.type='button';b.title=title;b.setAttribute('aria-label',title);
    b.addEventListener('click',fn);return b;
  }
  function encoded(id){return encodeURIComponent(id)+'.pdf';}
  const sha256=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
  // The optional phone package stays on this device, separate from exported progress.
  let packageFile=null,remembered=false;
  function storeFile(method,file){
    return new Promise((resolve,reject)=>{
      const opening=indexedDB.open('nur2261-reading-files',1);
      opening.onupgradeneeded=()=>opening.result.createObjectStore('guides');
      opening.onerror=opening.onblocked=()=>reject(Error('Cannot open storage'));
      opening.onsuccess=()=>{
        const db=opening.result;
        try{
          const tx=db.transaction('guides',method==='get'?'readonly':'readwrite');
          const store=tx.objectStore('guides');
          const request=method==='put'?store.put(file,'archive'):store[method]('archive');
          tx.oncomplete=()=>resolve(request.result);
          tx.onabort=()=>reject(tx.error);
        }catch(e){reject(e);}
        finally{db.close();}
      };
    });
  }
  const device={
    supported:false,
    get attached(){return !!packageFile;},
    get saved(){return remembered;},
    async connect(file,save){
      if(!device.supported||file.size!==archive.size||await sha256(await file.arrayBuffer())!==archive.sha256)
        throw Error('Choose the original “Adult II - Simple Nursing for Phone.zip” file.');
      if(save){
        try{await storeFile('put',{hash:archive.sha256,blob:file.slice()});}
        catch{throw Error('This browser could not save the ZIP. Uncheck the save option to read it for this tab.');}
      }
      packageFile=file;remembered=save;
    },
    async forget(){
      if(remembered)await storeFile('delete');
      packageFile=null;remembered=false;
    }
  };
  if(archive&&!localRoot&&!asset('engine')&&window.crypto?.subtle){
    try{
      new DecompressionStream('deflate-raw');
      device.supported=true;
    }catch{}
  }
  device.ready=device.supported?storeFile('get').then(data=>{
    if(!packageFile&&data?.hash===archive.sha256&&data.blob?.size===archive.size){
      packageFile=data.blob;remembered=true;
    }
  }).catch(()=>{}):Promise.resolve();
  function available(id){return !!(asset(id)||localRoot||packageFile||selected.has(id));}
  async function content(id){
    let bytes;
    if(asset(id))bytes=decode(id);
    else if(packageFile){
      const [start,end]=archive.offsets[id];
      const stream=packageFile.slice(start,end).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    }
    else if(selected.has(id))bytes=new Uint8Array(await selected.get(id).arrayBuffer());
    else if(localRoot){
      const res=await fetch(localRoot+encoded(id),{mode:'same-origin',cache:'no-store',redirect:'error'});
      if(!res.ok)throw Error('Missing PDF');
      bytes=new Uint8Array(await res.arrayBuffer());
    }else throw Error('Select the matching guide');
    if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Unexpected document');
    if(window.crypto?.subtle){
      const hash=await sha256(bytes);
      if(hash!==documents[id].sha256)throw Error('Wrong guide');
    }
    return bytes;
  }
  let engine;
  function library(){
    if(!engine){
      const moduleUrl=(name,file)=>asset(name)
        ?URL.createObjectURL(new Blob([decode(name)],{type:'text/javascript'}))
        :new URL('./reader/'+file+'.min.mjs?v=5.6.205',document.baseURI).href;
      engine=import(moduleUrl('engine','pdf')).then(pdf=>{
        pdf.GlobalWorkerOptions.workerSrc=moduleUrl('worker','pdf.worker');
        return pdf;
      }).catch(e=>{engine=null;throw e;});
    }
    return engine;
  }
  // One page per verified sheet. The layout uses the original PDF dimensions.
  const levels=[1,1.25,1.5,2,2.5,3,4,5,6];
  const active=new Set();
  function reader(id,courseNote){
    const name=sheets[id].split('/').pop().replace(/\.pdf$/i,'');
    const [w,h]=documents[id].size;
    const root=node('div','sn-reader');
    root.dataset.sheet=id;
    const controls=node('div','sn-controls');
    controls.setAttribute('role','group');controls.setAttribute('aria-label','PDF controls');
    const status=node('div','sn-loading','Loading guide…');
    status.setAttribute('role','status');
    const view=node('div','sn-viewport');
    view.tabIndex=0;view.setAttribute('role','region');view.setAttribute('aria-label',name+' · PDF page 1 of 1');
    const sheet=node('div','sn-page');
    sheet.style.aspectRatio=w+' / '+h;
    const caption=node('div','sn-reader-title',name);
    if(courseNote)caption.append(node('div','sn-reminder',courseNote));
    caption.hidden=true;
    const meter=node('output','sn-percent','100%');
    meter.setAttribute('aria-label','PDF magnification');
    const minus=button('−','Zoom out',()=>magnify(level-1),'sn-symbol');
    const plus=button('+','Zoom in',()=>magnify(level+1),'sn-symbol');
    const fit=button('Fit','Fit whole page',()=>magnify(0));
    const expand=button('Full screen','Full screen',()=>dialog?.open?dialog.close():enlarge(),'sn-expand');
    controls.append(minus,meter,plus,fit,expand);
    view.append(sheet);root.append(caption,controls,status,view);
    let dialog,container,level=0,task,job,docPage,frame=0,serial=0,ended=false,ready=false,previousWidth=0,objectURL=null;
    let lastRatio=0;
    const snapshot=()=>({
      x:view.scrollWidth>view.clientWidth+1?(view.scrollLeft+view.clientWidth/2)/view.scrollWidth:.5,
      y:view.scrollHeight>view.clientHeight+1?(view.scrollTop+view.clientHeight/2)/view.scrollHeight:0
    });
    function arrange(position){
      if(ended||!root.isConnected||!view.clientWidth)return;
      const tall=dialog?.open?view.clientHeight:Math.max(390,Math.round(window.innerHeight*.75));
      const base=Math.min(view.clientWidth,Math.floor(tall*w/h));
      if(base<1)return;
      const width=Math.round(base*levels[level]);
      sheet.style.width=width+'px';
      if(position){
        view.scrollTop=position.y*view.scrollHeight-view.clientHeight/2;
        view.scrollLeft=position.x*view.scrollWidth-view.clientWidth/2;
      }
      minus.disabled=level===0;plus.disabled=level===levels.length-1;
      meter.textContent=Math.round(levels[level]*100)+'%';
      const ratio=Math.min(Math.max(1.65,window.devicePixelRatio||1),Math.sqrt(7600000/(width*width*h/w)),3980/(width*h/w));
      if(!docPage||!width||(previousWidth===width&&lastRatio===ratio))return;
      previousWidth=width;lastRatio=ratio;
      const turn=++serial;
      job?.cancel();
      const canvas=node('canvas');
      canvas.setAttribute('role','img');canvas.setAttribute('aria-label',name+' · Simple Nursing review, page 1');
      const viewport=docPage.getViewport({scale:width*ratio/docPage.getViewport({scale:1}).width});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const ctx=canvas.getContext('2d',{alpha:false});
      if(!ctx){failure();return;}
      try{job=docPage.render({canvasContext:ctx,viewport,background:'#ffffff'});}
      catch{canvas.width=0;failure();return;}
      job.promise.then(()=>{
        if(ended||turn!==serial){canvas.width=0;return;}
        const old=sheet.querySelector('canvas');
        sheet.replaceChildren(canvas);if(old)old.width=0;
        status.hidden=true;root.dataset.ready='true';ready=true;
      }).catch(e=>{
        canvas.width=0;
        if(!ended&&turn===serial&&e.name!=='RenderingCancelledException')failure();
      });
    }
    function magnify(number){
      const old=snapshot();
      level=Math.max(0,Math.min(number,levels.length-1));
      arrange(level?old:{x:.5,y:0});
    }
    function enqueue(){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>arrange());}
    const observer=new ResizeObserver(enqueue);
    observer.observe(view);
    window.addEventListener('resize',enqueue);
    function updateMode(large){
      caption.hidden=!large;
      const label=large?'Close':'Full screen';
      expand.title=label;expand.textContent=label;
      expand.setAttribute('aria-label',large?'Close full screen':label);
      previousWidth=0;
    }
    function enlarge(){
      if(ended||dialog)return;
      container=root.parentNode;
      const modal=dialog=node('dialog','sn-lightbox');
      modal.setAttribute('aria-label',name+' · Full screen PDF');
      const placeholder=node('div','sn-spacer');
      placeholder.style.height=root.offsetHeight+'px';
      container.insertBefore(placeholder,root);
      const scroll=[window.scrollX,window.scrollY];
      const before=snapshot();
      const inlineLevel=level;
      const previousFocus=document.activeElement;
      modal.append(root);document.body.append(modal);updateMode(true);
      modal.addEventListener('close',()=>{
        dialog=null;
        if(placeholder.isConnected&&!ended){
          level=inlineLevel;
          placeholder.replaceWith(root);updateMode(false);arrange(before);
          if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
          window.scrollTo(...scroll);
        }
        modal.remove();
      },{once:true});
      modal.showModal();expand.focus({preventScroll:true});
      if(level===0){
        // Enlarge to a comfortable width without cutting off either margin.
        const fitWidth=Math.min(view.clientWidth, Math.floor(view.clientHeight*w/h));
        const target=Math.min(1100,view.clientWidth-18);
        if(fitWidth>0)while(level<levels.length-1&&levels[level+1]*fitWidth<=target)level++;
      }
      arrange(before);
    }
    let drag;
    view.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='mouse'||event.button||level===0)return;
      drag={x:event.clientX,y:event.clientY,left:view.scrollLeft,top:view.scrollTop};
      view.setPointerCapture(event.pointerId);
    });
    view.addEventListener('pointermove',event=>{
      if(!drag)return;
      view.scrollLeft=drag.left+drag.x-event.clientX;
      view.scrollTop=drag.top+drag.y-event.clientY;
    });
    view.addEventListener('lostpointercapture',()=>{drag=null;});
    view.addEventListener('dblclick',()=>magnify(level?0:3));
    view.addEventListener('keydown',event=>{
      if(event.key==='+'||event.key==='=')magnify(level+1);
      else if(event.key==='-')magnify(level-1);
      else if(event.key==='0')magnify(0);
      else return;
      event.preventDefault();
    });
    async function failure(){
      if(ended)return;
      if(dialog?.open){
        dialog.addEventListener('close',failure,{once:true});
        dialog.close();return;
      }
      status.hidden=false;status.textContent='This guide could not be displayed. ';
      if(!ready)view.hidden=true;
      const retry=button('Try again','Retry the PDF',()=>{const parent=root.parentNode;stop();if(parent?.isConnected)parent.replaceChildren(reader(id,courseNote));},'text-button');
      status.append(retry);
      if(!ready)controls.hidden=true;
      try{
        let address=!asset(id)&&fileRoot?fileRoot+encoded(id):null;
        if(!address){
          const bytes=await content(id);if(ended)return;
          objectURL=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
          address=objectURL;
        }
        const link=node('a','text-button','Open original PDF');
        link.href=address;link.target='_blank';link.rel='noopener noreferrer';status.append(' ',link);
      }catch{/* The original may be missing or may have failed verification. */}
    }
    function stop(){
      if(ended)return;
      ended=true;serial++;cancelAnimationFrame(frame);
      observer.disconnect();window.removeEventListener('resize',enqueue);
      if(dialog){dialog.close();dialog.remove();}
      job?.cancel();task?.destroy().catch(()=>{});
      if(objectURL)URL.revokeObjectURL(objectURL);
      for(const canvas of sheet.querySelectorAll('canvas'))canvas.width=0;
      active.delete(stop);
    }
    active.add(stop);root.dispose=stop;
    enqueue();
    (async()=>{
      try{
        const [pdf,data]=await Promise.all([library(),content(id)]);
        if(ended)return;
        task=pdf.getDocument({data,useWasm:false,isEvalSupported:false,useSystemFonts:true,useWorkerFetch:false,stopAtErrors:false});
        const doc=await task.promise;
        if(ended)return;
        docPage=await doc.getPage(1);
        if(!ended)arrange();
      }catch{if(!ended)failure();}
    })();
    return root;
  }
  window.GuideReader={library,available,reader,selected,device,dispose:()=>[...active].forEach(stop=>stop())};
})();
