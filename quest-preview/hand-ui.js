/* Time Restorer — magnetic UI cursor. Independent of the XR arm and puzzle rig. */
(() => {
  "use strict";
  const CONTROL = "button:not(.piece), a[href], summary, input[type=range], input[type=button], input[type=submit], input[type=reset], [role=button]";
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const distance = (r,x,y) => Math.hypot(x-clamp(x,r.left,r.right),y-clamp(y,r.top,r.bottom));
  const radii = (w,h) => ({enter:clamp(Math.min(w,h)*.045,30,52),exit:clamp(Math.min(w,h)*.085,58,100)});

  function scopeFor(doc) {
    const focused=doc.activeElement?.closest?.("dialog[open]");
    return focused || Array.from(doc.querySelectorAll("dialog[open]")).at(-1) || doc.body;
  }

  function targetInfo(doc,node,scope,x,y,w,h) {
    if (!node || !scope.contains(node) || node.isConnected===false || node.disabled ||
        node.closest(".piece, :disabled, [aria-disabled='true'], [hidden], [inert], [aria-hidden='true']")) return null;
    const style=doc.defaultView.getComputedStyle(node);
    if (style.visibility!=="visible" || style.display==="none" || style.pointerEvents==="none" || Number(style.opacity)===0) return null;
    const r=node.getBoundingClientRect();
    const left=Math.max(0,r.left),right=Math.min(w-1,r.right),top=Math.max(0,r.top),bottom=Math.min(h-1,r.bottom);
    if (!(right>left && bottom>top)) return null;
    const insetX=Math.min(5,(right-left)/3),insetY=Math.min(5,(bottom-top)/3);
    const cx=(left+right)/2,cy=(top+bottom)/2;
    const nearX=clamp(x,left+insetX,right-insetX),nearY=clamp(y,top+insetY,bottom-insetY);
    const slider=node.matches("input[type=range]");
    // Hit testing excludes covered controls, clipped rows and the back of the
    // world globe. Prefer a visibly reachable centre, not an obscured centre.
    const probes=slider?[[nearX,cy],[cx,cy]]:[[cx,cy],[nearX,nearY]];
    probes.push([left+insetX,cy],[right-insetX,cy],[cx,top+insetY],[cx,bottom-insetY]);
    for (const [px,py] of probes) {
      const hit=doc.elementFromPoint(px,py);
      if (hit && node.contains(hit)) return {node,rect:r,x:px,y:py,distance:distance({left,right,top,bottom},x,y),slider};
    }
    return null;
  }

  function selectTarget(doc,scope,x,y,w,h,previous) {
    const {enter,exit}=radii(w,h);
    const hit=doc.elementFromPoint(x,y);
    const direct=targetInfo(doc,hit?.closest?.(CONTROL),scope,x,y,w,h);
    const held=targetInfo(doc,previous,scope,x,y,w,h);
    if (direct && direct.node!==held?.node) {
      const r=direct.rect,core=Math.min(12,Math.min(r.width,r.height)*.24);
      // Nearby controls remain selectable: deliberately entering another
      // button's interior overrides an old magnetic halo.
      if (!held || held.distance>exit || (held.distance>5 &&
          Math.min(x-r.left,r.right-x,y-r.top,r.bottom-y)>=core)) return direct;
    }
    if (held && held.distance<=exit) return held;
    if (direct) return direct;
    let best=null;
    for (const node of scope.querySelectorAll(CONTROL)) {
      const r=node.getBoundingClientRect();
      const d=distance(r,x,y);
      if (!r.width || !r.height || d>enter || (best && d>=best.distance)) continue;
      const info=targetInfo(doc,node,scope,x,y,w,h);
      if (info && info.distance<=enter && (!best || info.distance<best.distance)) best=info;
    }
    return best;
  }

  function create(options) {
    const doc=options.document,view=doc.defaultView;
    const marker=doc.createElement("span");
    marker.className="gesture-pointer";marker.setAttribute("aria-hidden","true");
    marker.style.transition="width 150ms cubic-bezier(.2,.8,.2,1), height 150ms cubic-bezier(.2,.8,.2,1), background-color 160ms ease, box-shadow 180ms ease, border-color 160ms ease";
    let usePopover=typeof marker.showPopover==="function";
    if (usePopover) marker.popover="manual";
    let side=null,scope=null,seenAt=0,frame=0,motion=null,x=0,y=0;
    let hover=null,recent=null,intent=null,pressed=null,lastPinched=null,lastGap=null,consumed=false;
    let sliding=null,shutterGrip=null,mouseAnchor=null;
    // Visual interpolation is independent of hit testing and the pinch lock.
    let visual=null,visualTarget=null,releasingUntil=0,visualMoving=false;
    const now=()=>options.now();
    const info=node=>targetInfo(doc,node,scope,x,y,view.innerWidth,view.innerHeight);

    function highlight(node) {
      if (hover!==node) {
        hover?.classList.remove("gesture-hover","gesture-pressed");
        hover=node;
        hover?.classList.add("gesture-hover");
      }
      hover?.classList.toggle("gesture-pressed",hover===pressed || hover===intent?.node);
    }
    function finishHold() {
      if (sliding) sliding.dispatchEvent(new view.Event("change",{bubbles:true}));
      if (shutterGrip) options.releaseShutter(shutterGrip);
      sliding=null;shutterGrip=null;pressed=null;intent=null;consumed=false;
      hover?.classList.remove("gesture-pressed");
    }
    function clear(keepMouse=false) {
      view.cancelAnimationFrame(frame);frame=0;
      finishHold();highlight(null);recent=null;motion=null;side=null;scope=null;
      lastPinched=null;lastGap=null;marker.remove();
      visual=null;visualTarget=null;releasingUntil=0;visualMoving=false;
      if (!keepMouse) mouseAnchor=null;
    }
    function changeScope(next,pinched) {
      finishHold();highlight(null);recent=null;scope=next;
      // A pinch that opened a new dialog must never click a second control.
      lastPinched=pinched;lastGap=null;
      visual=null;visualTarget=null;releasingUntil=0;visualMoving=false;
      marker.hidden=false;
      scope.append(marker);
      showMarker();
    }
    function showMarker() {
      if (!usePopover) return;
      try { if (!marker.matches(":popover-open")) marker.showPopover(); }
      catch {usePopover=false;marker.removeAttribute("popover");}
    }
    function slide(node,r) {
      const min=Number(node.min||0),max=Number(node.max||100),step=Number(node.step)||1;
      if (!(max>min && r.width>0)) return;
      const raw=min+clamp((x-r.left)/r.width,0,1)*(max-min);
      const value=String(clamp(min+Math.round((raw-min)/step)*step,min,max));
      if (Number(node.value)!==Number(value)) {node.value=value;node.dispatchEvent(new view.Event("input",{bubbles:true}));}
    }
    function paint(time) {
      if (!scope || !side) return null;
      const activeScope=scopeFor(doc);
      if (activeScope!==scope) changeScope(activeScope,lastPinched);
      const locked=pressed || intent?.node;
      let target=locked?info(locked):(!lastPinched?selectTarget(doc,scope,x,y,view.innerWidth,view.innerHeight,hover):null);
      if (locked && !target) {
        // Never redirect a held pinch to another button if its target disappears.
        const wasConsumed=consumed;finishHold();consumed=wasConsumed;
      }
      highlight(target?.node||null);
      if (target && !lastPinched && !intent) recent={node:target.node,at:time};
      let px=target?.x??x,py=target?.y??y;
      const nextTarget=target?.node||null;
      if (!visual) visual={x,y,at:time};
      if (visualTarget && !nextTarget) releasingUntil=time+190;
      visualTarget=nextTarget;
      const reduced=view.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const easing=!reduced && (nextTarget || time<releasingUntil);
      const dt=clamp(time-visual.at,0,50);
      const gain=easing?1-Math.exp(-dt/(nextTarget?36:48)):1;
      visual.x+=(px-visual.x)*gain;visual.y+=(py-visual.y)*gain;visual.at=time;
      visualMoving=Math.hypot(px-visual.x,py-visual.y)>.35;
      if (!visualMoving) {visual.x=px;visual.y=py;}
      px=visual.x;py=visual.y;
      if (target && !target.slider) {
        const node=target.node,r=target.rect;
        if (!node.matches("input") && !node.querySelector(":scope > .gesture-glow")) {
          const glow=doc.createElement("span");glow.className="gesture-glow";glow.setAttribute("aria-hidden","true");
          if (view.getComputedStyle(node).position==="static") node.classList.add("gesture-surface");
          node.prepend(glow);
        }
        node.style.setProperty("--contact-x",(px-r.left)+"px");
        node.style.setProperty("--contact-y",(py-r.top)+"px");
      }
      if (sliding && target) slide(sliding,target.rect);
      marker.hidden=!target && !visualMoving && scope===doc.body && (options.canPlay() || options.photoFraming());
      if (!marker.hidden) showMarker();
      if (!usePopover && scope!==doc.body) {
        const r=scope.getBoundingClientRect();
        if (r.width && r.height) {
          px=(px-r.left)*scope.offsetWidth/r.width-scope.clientLeft+scope.scrollLeft;
          py=(py-r.top)*scope.offsetHeight/r.height-scope.clientTop+scope.scrollTop;
        }
      }
      marker.style.left=px+"px";marker.style.top=py+"px";
      marker.classList.toggle("over-control",!!target);
      marker.classList.toggle("pinching",!!lastPinched);
      marker.classList.toggle("target-locked",!!locked && !!target);
      return target;
    }
    function animate(time) {
      frame=0;if (!motion || !side) return;
      const aim=options.displayPoint(motion,time);
      x=aim.x*(view.innerWidth-1);y=aim.y*(view.innerHeight-1);
      paint(time);
      const axis=motion.horizontal;
      if (visualMoving || (axis && time-axis.at<2.5*axis.interval)) frame=view.requestAnimationFrame(animate);
    }
    function update() {
      const time=now(),hands=options.hands();
      const available=s=>s && hands.has(s) && !hands.get(s).missing && options.available(s);
      if (side && (!hands.has(side)||hands.get(side).missing) && time-seenAt<280) {
        view.cancelAnimationFrame(frame);frame=0;motion=null;paint(time);
        return consumed;
      }
      const next=[side,"right","left"].find(available);
      if (!next) {clear();return false;}
      const hand=hands.get(next);
      const scopeNow=scopeFor(doc);
      const changed=side!==next || scope!==scopeNow;
      const press=!changed && lastPinched===false && hand.pinched;
      if (mouseAnchor?.side===next && !press && !hand.pinched &&
          Math.hypot((hand.pointerX-mouseAnchor.x)*view.innerWidth,(hand.pointerY-mouseAnchor.y)*view.innerHeight)<18) return false;
      mouseAnchor=null;
      if (changed) {
        side=next;changeScope(scopeNow,!!hand.pinched);
        x=hand.pointerX*(view.innerWidth-1);y=hand.pointerY*(view.innerHeight-1);
      }
      seenAt=time;motion=hand.fingertip;
      const gap=Number.isFinite(hand.gap)?hand.gap:1;
      const priorTarget=()=>{
        const visible=info(hover);
        if (visible) return visible;
        const last=recent && time-recent.at<=280?info(recent.node):null;
        // Forgive a brief excursion, but don't activate a stale toolbar
        // button after the user has deliberately moved across the playfield.
        return last && last.distance<=radii(view.innerWidth,view.innerHeight).exit+30?last:null;
      };
      if (!hand.pinched) {
        if (lastPinched) finishHold();
        if (intent && (time-intent.at>1100 || (gap>.58 && gap>(lastGap??gap)+.025))) intent=null;
        // Lock the highlighted button *before* the physical pinch reaches its
        // close threshold: bending the index can move its tracked tip a lot.
        if (!intent && lastPinched===false && lastGap!=null &&
            ((lastGap>.54 && gap<=.54) || (gap<.70 && lastGap-gap>.055))) {
          const t=priorTarget();if(t)intent={node:t.node,at:time};
        }
      }
      if (press) {
        const selected=(intent&&info(intent.node)) || priorTarget() || selectTarget(doc,scope,x,y,view.innerWidth,view.innerHeight,null);
        intent=null;pressed=selected?.node||null;consumed=!!pressed;
      }
      lastPinched=!!hand.pinched;lastGap=gap;
      const selected=paint(time);
      if (press && pressed && selected?.node===pressed) {
        if (selected.slider) {sliding=pressed;slide(sliding,selected.rect);}
        else if (options.isShutter(pressed)) {shutterGrip="ui-hand-"+side;options.holdShutter(shutterGrip);}
        else pressed.click();
      }
      if (!frame && motion) frame=view.requestAnimationFrame(animate);
      return consumed;
    }
    function yieldToMouse(event) {
      if (options.trainingActive() || !event.isTrusted || event.pointerType!=="mouse") return;
      const hands=options.hands(),s=side || (hands.has("right")?"right":"left"),h=hands.get(s);
      mouseAnchor=h?{side:s,x:h.pointerX,y:h.pointerY}:null;clear(true);
    }
    return {update,clear,yieldToMouse,get side(){return side;},get target(){return hover;}};
  }
  const api={create,selectTarget,targetInfo,scopeFor,radii};
  if (typeof module==="object" && module.exports) module.exports=api;
  else window.TimeRestorerHandUI=api;
})();
