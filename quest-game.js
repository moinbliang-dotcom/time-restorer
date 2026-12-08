/* Bridge the existing restoration rules to native Quest hand input. */
(() => {
  'use strict';
  const XR=window.TimeRestorerQuest;
  if(!XR||typeof LEVELS==='undefined')return;
  const W=1280,H=900,PLAY={x:0,y:90,w:1280,h:720};
  const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
  const ctx=canvas.getContext('2d');
  let session=null,renderer=null,space=null,board=null,input=null,mode=null,owner=null,buttons=[],lastPaint=-Infinity;
  let ending=false,requesting=false,lastSamples=[],xrFrameId=0;
  const cursors=new Map();
  const within=(p,r)=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h;
  const visible=node=>node&&!node.closest('[hidden]')&&getComputedStyle(node).display!=='none'&&node.getBoundingClientRect().width>0;
  const scope=()=>mode||[...document.querySelectorAll('dialog[open]')].at(-1)?.id||'play';
  const status=document.createElement('p');status.className='quest-message';status.setAttribute('role','status');
  Object.assign(status.style,{position:'fixed',bottom:'16px',left:'16px',zIndex:'9999',maxWidth:'min(480px,80vw)',padding:'12px',background:'#172820',color:'#fff',borderRadius:'12px'});status.hidden=true;
  document.body.append(status);
  function message(text){
    const host=[...document.querySelectorAll('dialog[open]')].at(-1)||document.body;
    if(status.parentNode!==host)host.append(status);
    status.textContent=text;status.hidden=!text;
  }
  function closeDialogs(){for(const d of document.querySelectorAll('dialog[open]'))d.close();}
  async function travel(index) {
    if(loading)return;
    mode=null;cancelAll();closeDialogs();
    await start(index,true,true);
    // The existing wrapper supplies Annie's stage introduction after loading.
  }
  function cancel(side){if(owner?.side===side){resetCarry();owner=null;}cursors.delete(side);}
  function cancelAll(){for(const side of ['left','right'])cancel(side);}
  const bridge={
    move(side,pt,roll){
      const p={x:pt.x*W,y:pt.y*H};cursors.set(side,p);
      if(owner?.side===side&&currentHold&&canPlay()){
        const point={x:(p.x-PLAY.x)/PLAY.w*100,y:(p.y-PLAY.y)/PLAY.h*100};
        cursor={x:clamp(point.x,0,100),y:clamp(point.y,0,100)};
        currentHold.angle=XR.turn(currentHold.angle+XR.turn(roll,owner.roll),0);owner.roll=roll;
      }else if(owner?.side===side&&!currentHold)owner=null;
    },
    press(side,pt){
      if(owner)return;
      const p={x:pt.x*W,y:pt.y*H};
      const button=buttons.find(b=>within(p,{x:b.x-14,y:b.y-14,w:b.w+28,h:b.h+28}));
      if(button){button.action();return;}
      if(mode||!canPlay()||!within(p,PLAY))return;
      cursor={x:(p.x-PLAY.x)/PLAY.w*100,y:(p.y-PLAY.y)/PLAY.h*100};
      const rect=frame.getBoundingClientRect();
      const part=window.pieceAtCameraPoint(rect.left+cursor.x*rect.width/100,rect.top+cursor.y*rect.height/100);
      if(!part)return;
      const sample=lastSamples.find(h=>h.side===side);
      lift(part,'quest-'+side);
      if(currentHold)owner={side,roll:sample?.roll??0};
    },
    release(side){if(owner?.side===side){
      if(currentHold&&canPlay()){
        positionCarry(currentHold,cursor,currentHold.angle);
        currentHold.renderedPlacement=placement(cursor,currentHold.angle);
      }
      release('quest-'+side);owner=null;
    }},cancel
  };
  function text(value,x,y,width,font=24,color='#f3e8ce',maxLines=8) {
    ctx.font=font+'px system-ui';ctx.fillStyle=color;ctx.textAlign='left';
    let line='',lines=0;
    for(const word of String(value||'').split(/\s+/)){
      const next=line?line+' '+word:word;
      if(ctx.measureText(next).width>width&&line){ctx.fillText(line,x,y);y+=font*1.4;line=word;if(++lines>=maxLines)return;}else line=next;
    }
    if(lines<maxLines)ctx.fillText(line,x,y);
  }
  function button(label,x,y,w,h,action) {
    const hovered=[...cursors.values()].some(p=>within(p,{x:x-14,y:y-14,w:w+28,h:h+28}));
    ctx.fillStyle=hovered?'#e4c383':'#304a3c';ctx.fillRect(x,y,w,h);
    ctx.strokeStyle='#d4b67c';ctx.lineWidth=2;ctx.strokeRect(x,y,w,h);
    ctx.save();ctx.beginPath();ctx.rect(x+8,y+4,w-16,h-8);ctx.clip();
    text(label,x+14,y+h/2+8,w-28,22,hovered?'#16241e':'#fff1d1',1);ctx.restore();
    const paintedScope=scope();
    buttons.push({x,y,w,h,action:()=>{if(scope()===paintedScope)action();}});
  }
  function image(img,x,y,w,h) {if(img?.complete&&img.naturalWidth){ctx.drawImage(img,x,y,w,h);}}
  function partImage(img,pose,angle=0){
    if(!img?.naturalWidth)return;
    ctx.save();ctx.translate(PLAY.x+pose.x*PLAY.w/100,PLAY.y+pose.y*PLAY.h/100);ctx.rotate(angle*Math.PI/180);
    ctx.drawImage(img,-pose.w*PLAY.w/200,-pose.h*PLAY.h/200,pose.w*PLAY.w/100,pose.h*PLAY.h/100);ctx.restore();
  }
  function dialogView(dialog) {
    ctx.fillStyle='#17251fee';ctx.fillRect(30,98,W-60,710);
    const title=dialog.querySelector('h1,h2,h3')?.textContent||dialog.getAttribute('aria-label')||'Time Restorer';
    text(title,65,155,W-130,36,'#edcc89',1);
    const photo=dialog.querySelector('#intro-image,#snapshot-image,#album-view-img');
    if(visible(photo))image(photo,65,185,350,235);
    const copy=dialog.querySelector('.intro-desc,.album-story-body,#record-content,#briefing-title')?.textContent||
      dialog.innerText.replace(/\s+/g,' ').slice(0,600);
    text(copy,photo&&visible(photo)?450:65,210,photo&&visible(photo)?W-515:W-130,24,'#f3e8ce',7);
    const controls=[...dialog.querySelectorAll('button,a[download]')].filter(n=>visible(n)&&!n.disabled&&!n.closest('[aria-hidden=true]')).slice(0,8);
    controls.forEach((node,i)=>button(node.textContent.trim()||node.getAttribute('aria-label')||node.title,
      65+(i%2)*580,490+Math.floor(i/2)*72,550,58,()=>node.click()));
  }
  function paint(time) {
    if(time-lastPaint<33)return;lastPaint=time;buttons=[];
    ctx.fillStyle='#12231b';ctx.fillRect(0,0,W,H);
    text(levelIndex>=0?LEVELS[levelIndex].name:'Time Restorer',20,42,540,30,'#edcc89',1);
    button('Sites',580,12,155,54,()=>{cancelAll();mode='sites';});
    button('Recenter',750,12,175,54,()=>{board=null;});
    button('Exit VR',940,12,300,54,()=>session?.end());
    if(levelIndex>=0){
      ctx.save();ctx.filter='grayscale('+Math.round(85*(1-parts.filter(p=>p.placed).length/parts.length))+'%)';
      image(landscape,PLAY.x,PLAY.y,PLAY.w,PLAY.h);ctx.restore();
      for(const part of parts) {
        if(part.placed){const [x,y,w,h]=part.bounds;image(part.patch,PLAY.x+x*PLAY.w/100,PLAY.y+y*PLAY.h/100,w*PLAY.w/100,h*PLAY.h/100);}
        else if(part!==currentHold?.part&&!part.button.hidden)partImage(part.sprite,trayPose(part),part.home.angle);
      }
      if(currentHold){const hand=currentHold;partImage(hand.part.sprite,{...hand.renderedCenter,w:hand.width,h:hand.height},hand.visualAngle);
        if(hand.renderedPlacement?.fit){const [x,y,w,h]=hand.part.bounds;ctx.strokeStyle='#8ff4a6';ctx.lineWidth=5;ctx.strokeRect(x*PLAY.w/100,PLAY.y+y*PLAY.h/100,w*PLAY.w/100,h*PLAY.h/100);}}
      if(guide.width)ctx.drawImage(guide,PLAY.x,PLAY.y,PLAY.w,PLAY.h);
    }
    if(mode==='sites'){
      ctx.fillStyle='#17251ff5';ctx.fillRect(30,98,W-60,710);text('Choose a restoration site',65,160,1100,36,'#edcc89');
      LEVELS.forEach((site,i)=>button((i+1)+'. '+site.name,65+(i%2)*580,210+Math.floor(i/2)*135,550,105,()=>travel(i).catch(fail)));
    }else{
      const modal=[...document.querySelectorAll('dialog[open]')].at(-1);
      if(modal)dialogView(modal);
      else if(complete){text('Restoration complete',65,745,600,34,'#b6f5bd');button('Take a photo',680,720,250,64,()=>{openCamera();});button('Next site',950,720,270,64,()=>travel((levelIndex+1)%LEVELS.length).catch(fail));}
      if(camera&&!modal)button('Take photo',490,720,300,64,()=>{holdPhotoGrip('quest');setTimeout(()=>releasePhotoGrip('quest'),1600);});
    }
    text(loading?'Loading site…':statusText.textContent||'Point at a stone, pinch to grab, and turn your wrist to rotate.',20,847,1240,23,'#f3e8ce',1);
    text(lastSamples.length?lastSamples.map(s=>s.side+' hand').join(' + ')+' tracked':'Hold your hands in front of the headset. Open your fingers before pinching.',20,880,1240,21,'#a6c8b5',1);
    for(const [side,p] of cursors){ctx.beginPath();ctx.arc(p.x,p.y,owner?.side===side?9:13,0,Math.PI*2);ctx.fillStyle=side==='left'?'#9bddff':'#ffdb94';ctx.fill();ctx.strokeStyle='#14271e';ctx.lineWidth=3;ctx.stroke();}
  }
  function fail(error){message('Quest VR: '+(error.message||String(error)));if(session)session.end().catch(()=>{});}
  function cleanup(){
    if(ending)return;ending=true;
    input?.reset();cancelAll();renderer?.destroy();renderer=null;
    if(session&&xrFrameId)session.cancelAnimationFrame(xrFrameId);
    session=null;window.restorerQuestActive=false;space=null;board=null;mode=null;lastSamples=[];cursors.clear();
    requestAnimationFrame(animate);buttonsOnPage.forEach(b=>b.disabled=false);ending=false;requesting=false;
  }
  function loop(time,frameXR) {
    if(!session)return;
    try {
      const pose=frameXR.getViewerPose(space);
      if(!pose){input.update([],time);xrFrameId=session.requestAnimationFrame(loop);return;}
      board ||= XR.boardAt(pose.transform.matrix,1.45,W/H);
      const viewer=XR.point(pose.transform.matrix,[0,0,0]);
      lastSamples=[...session.inputSources].map(source=>XR.sampleHand(frameXR,source,space,board,viewer)).filter(Boolean);
      input.update(lastSamples,time);animate(time);paint(time);
      renderer.render(pose.views,session.renderState.baseLayer,board,canvas,lastSamples,time);
      xrFrameId=session.requestAnimationFrame(loop);
    }catch(error){fail(error);}
  }
  async function enter() {
    if(requesting||session)return;requesting=true;message('');
    try {
      if(!window.TimeRestorerHand3D)throw new Error('The mechanical hands are still loading. Try again in a moment.');
      // Called directly by a click. Request actual joint data as a required feature.
      const next=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['hand-tracking'],optionalFeatures:['local-floor']});
      session=next;window.restorerQuestActive=true;buttonsOnPage.forEach(b=>b.disabled=true);
      next.addEventListener('end',cleanup,{once:true});
      next.addEventListener('visibilitychange',()=>{if(next.visibilityState!=='visible'){input?.reset();cancelAll();}});
      window.suspendCameraTracking?.();window.training.end(false);resetCarry();
      renderer=XR.createRenderer(document.createElement('canvas'),window.TimeRestorerHand3D);
      await renderer.gl.makeXRCompatible();
      if(session!==next)return;
      next.updateRenderState({baseLayer:new XRWebGLLayer(next,renderer.gl,{framebufferScaleFactor:.8})});
      space=await next.requestReferenceSpace('local');
      if(session!==next)return;
      space.addEventListener('reset',()=>{board=null;input?.reset();cancelAll();});
      input=XR.createInput(bridge);lastPaint=-Infinity;
      xrFrameId=next.requestAnimationFrame(loop);
      if(levelIndex<0)await travel(0);else{closeDialogs();mode='sites';}
    }catch(error){
      fail(error);
      if(!session){requesting=false;window.restorerQuestActive=false;buttonsOnPage.forEach(b=>b.disabled=false);}
    }
  }
  const buttonsOnPage=[];
  for(const host of [document.querySelector('.arrival-actions'),document.querySelector('.hud-actions')])if(host){
    const b=document.createElement('button');b.type='button';b.className='action';b.textContent='Enter Quest VR';b.disabled=true;
    b.title='Native Quest hand tracking requires an HTTPS page in a WebXR headset browser.';b.onclick=enter;host.append(b);buttonsOnPage.push(b);
  }
  if(window.isSecureContext&&navigator.xr)navigator.xr.isSessionSupported('immersive-vr').then(supported=>{
    for(const b of buttonsOnPage){b.disabled=!supported;if(supported)b.title='Track your hands directly from the headset. Point and pinch to play.';}
  }).catch(()=>{});
  window.restorerQuest={enter,get active(){return !!session;},get hands(){return lastSamples.map(s=>s.side);}};
})();
