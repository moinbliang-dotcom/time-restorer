// Load the landmark model only when a player enables the camera.
(() => {
  const base = "https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/";
  const button = byId("tracking");
  const atlasButton = byId("atlas-tracking");
  const marker = document.createElement("span");
  marker.className = "gesture-pointer";
  marker.setAttribute("aria-hidden","true");
  // A modal's entrance transform can make fixed children relative to the panel.
  // Keep the marker in viewport coordinates, including beyond the dialog edges.
  if (marker.showPopover) marker.popover = "manual";
  const fingertipMotion = new Map();
  const lastDetection = new Map();
  let pointerSide = null;
  let pointerSeenAt = 0;
  let pointerFrame = 0;
  let pointerMotion = null;
  let shownX = 0, shownY = 0;
  let hoverTarget = null;
  let sliding = null;
  let mouseAnchor = null;
  const controls = "button:not(.piece):not(:disabled), a[href], summary, input[type=range]:not(:disabled)";
  const playBars = [byId("hud"), byId("status-bar")];
  const playButtons = playBars.flatMap(bar => [...bar.querySelectorAll("button")]);
  let barBounds = null;
  function invalidateBars() { barBounds = null; }
  const barObserver = new ResizeObserver(invalidateBars);
  playBars.forEach(bar => barObserver.observe(bar));
  window.addEventListener("resize", invalidateBars);

  function clearPointer() {
    cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    hoverTarget?.classList.remove("gesture-hover");
    hoverTarget = null;
    pointerMotion = null;
    marker.remove();
    pointerSide = null;
    sliding = null;
  }

  function magneticTarget(parent) {
    const playing = parent === document.body && canPlay();
    if (playing) {
      // During restoration only the two fixed toolbars contain hand controls.
      // Skip layout and hit testing altogether over the open playfield.
      barBounds ??= playBars.map(bar => bar.getBoundingClientRect());
      if (!barBounds.some(r => r.width && r.height &&
          shownX >= r.left-17 && shownX <= r.right+17 && shownY >= r.top-17 && shownY <= r.bottom+17)) return null;
    }
    const hit = document.elementFromPoint(shownX, shownY);
    if (!hit || !parent.contains(hit) || hit.closest(".piece, :disabled")) return null;
    const direct = hit.closest(controls);
    if (direct) {
      if (!hoverTarget || hoverTarget === direct || !parent.contains(hoverTarget)) return direct;
      const r = direct.getBoundingClientRect();
      if (Math.min(shownX-r.left, r.right-shownX, shownY-r.top, r.bottom-shownY) >= 3) return direct;
    }
    let best = direct, nearest = direct ? 0 : 10;
    for (const node of playing ? playButtons : parent.querySelectorAll(controls)) {
      if (node.disabled) continue;
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const dx = shownX - clamp(shownX,r.left,r.right);
      const dy = shownY - clamp(shownY,r.top,r.bottom);
      const distance = Math.hypot(dx,dy);
      // Hold a little past the entry radius so trembling at the edge cannot flicker the button.
      if (distance > (node === hoverTarget ? 17 : nearest)) continue;
      const inset = Math.min(8, r.width/2, r.height/2);
      const surface = document.elementFromPoint(clamp(shownX,r.left+inset,r.right-inset),
        clamp(shownY,r.top+inset,r.bottom-inset));
      if (!surface || !node.contains(surface)) continue;
      if (node === hoverTarget) return node;
      nearest = distance;
      best = node;
    }
    return best;
  }

  function paintPointer() {
    const target = sliding || magneticTarget(marker.parentNode);
    if (target !== hoverTarget) {
      hoverTarget?.classList.remove("gesture-hover");
      hoverTarget = target;
      hoverTarget?.classList.add("gesture-hover");
    }
    let pullX = 0, pullY = 0;
    if (target && !target.matches("input")) {
      if (!target.querySelector(":scope > .gesture-glow")) {
        const glow = document.createElement("span");
        glow.className = "gesture-glow";
        glow.setAttribute("aria-hidden","true");
        if (getComputedStyle(target).position === "static") target.classList.add("gesture-surface");
        target.prepend(glow);
      }
      const r = target.getBoundingClientRect();
      const inset = Math.min(4, r.width/2, r.height/2);
      const x = clamp(shownX, r.left+inset, r.right-inset);
      const y = clamp(shownY, r.top+inset, r.bottom-inset);
      pullX = x-shownX + clamp((r.left+r.width/2-x)*.14,-5,5);
      pullY = y-shownY + clamp((r.top+r.height/2-y)*.14,-5,5);
      target.style.setProperty("--contact-x", (shownX+pullX-r.left) + "px");
      target.style.setProperty("--contact-y", (shownY+pullY-r.top) + "px");
    }
    let markerX = shownX, markerY = shownY;
    if (!marker.showPopover && marker.parentNode !== document.body) {
      const panel = marker.parentNode;
      const r = panel.getBoundingClientRect();
      markerX = (shownX-r.left)*panel.offsetWidth/r.width - panel.clientLeft + panel.scrollLeft;
      markerY = (shownY-r.top)*panel.offsetHeight/r.height - panel.clientTop + panel.scrollTop;
    }
    marker.style.left = markerX + "px";
    marker.style.top = markerY + "px";
    marker.style.setProperty("--pull-x", pullX + "px");
    marker.style.setProperty("--pull-y", pullY + "px");
    marker.hidden = canPlay() && marker.parentNode === document.body && !target;
    marker.classList.toggle("over-control", !!target);
    if (sliding) {
      const rect = sliding.getBoundingClientRect();
      const fraction = clamp((shownX - rect.left) / rect.width, 0, 1);
      const value = String(Math.round(Number(sliding.min) + fraction * (Number(sliding.max)-Number(sliding.min))));
      if (sliding.value !== value) {
        sliding.value = value;
        sliding.dispatchEvent(new Event("input", {bubbles:true}));
      }
    }
    return target;
  }

  function animatePointer(time) {
    pointerFrame = 0;
    if (!pointerMotion) return;
    const aim = displayedHandPoint(pointerMotion, time);
    shownX = aim.x * (innerWidth-1);
    shownY = aim.y * (innerHeight-1);
    const axis = pointerMotion.horizontal;
    if (time-axis.at < 2.5 * axis.interval) pointerFrame = requestAnimationFrame(animatePointer);
    paintPointer();
  }

  function updatePointer(previous) {
    const now = performance.now();
    const available = side => side && trackedHands.has(side) && !currentHold?.grips.has("camera-" + side);
    // A missed sample must not teleport the cursor to the other hand.
    if (pointerSide && !trackedHands.has(pointerSide) && now-pointerSeenAt < 125) {
      cancelAnimationFrame(pointerFrame);
      pointerFrame = 0;
      sliding = null;
      return false;
    }
    const side = [pointerSide, "right", "left"].find(available);
    if (!side) { clearPointer(); return false; }
    const hand = trackedHands.get(side);
    const press = hand.pinched && previous.get(side)?.pinched === false;
    if (mouseAnchor?.side === side && !press &&
        Math.hypot((hand.pointerX-mouseAnchor.x)*innerWidth,
                   (hand.pointerY-mouseAnchor.y)*innerHeight) < 15) return false;
    mouseAnchor = null;
    const parent = document.querySelector("dialog[open]") || document.body;
    const moved = pointerSide !== side || marker.parentNode !== parent;
    if (moved) {
      parent.append(marker);
      marker.showPopover?.();
    }
    if (moved || !hand.pinched) sliding = null;
    pointerSide = side;
    pointerSeenAt = now;
    pointerMotion = hand.fingertip;
    if (moved) {
      shownX = hand.pointerX * (innerWidth-1);
      shownY = hand.pointerY * (innerHeight-1);
    }
    // Hit-test the already displayed position on a pinch. Resume motion on the next refresh.
    if (!pointerFrame) pointerFrame = requestAnimationFrame(animatePointer);
    marker.classList.toggle("pinching", hand.pinched);
    const target = paintPointer();
    if (press && target?.matches("input[type=range]")) {
      sliding = target;
      paintPointer();
    }
    if (sliding) return true;
    if (!press || !target) return false;
    if (target !== shutter) target.click();
    return true;
  }

  // A parked camera hand should not repeatedly reclaim a button from the mouse.
  function yieldToMouse(event) {
    if (!event.isTrusted || event.pointerType !== "mouse") return;
    const side = pointerSide || (trackedHands.has("right") ? "right" : "left");
    const hand = trackedHands.get(side);
    mouseAnchor = hand ? {side,x:hand.pointerX,y:hand.pointerY} : null;
    clearPointer();
  }
  document.addEventListener("pointermove", yieldToMouse, {passive:true});
  document.addEventListener("pointerdown", yieldToMouse, {passive:true});

  function setTrackingLabel(label,title,active) {
    for (const control of [button,atlasButton,byId("photo-tracking")]) {
      control.hidden = false;
      const icon = document.createElement("span");
      icon.dataset.icon = "hand";
      icon.setAttribute("aria-hidden", "true");
      control.replaceChildren(icon);
      control.setAttribute("aria-label", title);
      control.title = title;
      control.setAttribute("aria-pressed",String(active));
    }
  }

  let session = null;
  let library;
  function loadLibrary() {
    if (window.Hands) return Promise.resolve();
    if (!library) library = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = base + "hands.js";
      script.onload = resolve;
      script.onerror = () => { script.remove(); library = null; reject(new Error("Model unavailable")); };
      document.head.append(script);
    });
    return library;
  }

  function stop(message) {
    const old = session;
    if (!old) return;
    session = null;
    clearTimeout(old.timeout);
    cancelAnimationFrame(old.frame);
    old.worker?.close();
    old.stream?.getTracks().forEach(track => track.stop());
    old.video.srcObject = null;
    old.video.remove();
    Promise.resolve(old.inference).catch(() => {}).finally(() => old.model?.close()).catch(() => {});
    if (cameraHold()) resetCarry();
    clearPointer();
    fingertipMotion.clear();
    mouseAnchor = null;
    trackedHands.clear();
    lastDetection.clear();
    visibleHands.clear();
    cameraHandsInUse = false;
    resetPhotoHands();
    trackingActive = false;
    if (camera) byId("camera-status").textContent = message;
    setTrackingLabel("Hands","Enable camera hand tracking",false);
    setStatus(message, true);
  }

  function assignHands(detections, labels, previous, now) {
    // The model labels an unmirrored camera image; the game uses anatomical sides.
    const orders = [["left","right"],["right","left"]];
    function cost(order) {
      return detections.reduce((sum, marks, index) => {
        const side = order[index], label = labels?.[index];
        const predicted = label?.label === "Right" ? "left" : "right";
        const mismatch = label && side !== predicted ? .025 + .065*(label.score ?? .8) : 0;
        const prev = previous.get(side);
        const dx = mapAxis(1-marks[0].x) - (prev?.wristX ?? 0)/100;
        const dy = mapAxis(marks[0].y) - (prev?.wristY ?? 0)/100;
        const recent = prev && now-prev.seenAt < 450;
        const continuity = recent ? Math.hypot(dx,dy) : .15;
        const holding = currentHold?.grips.has("camera-"+side);
        const gripContinuity = holding && recent && continuity < .12 ? .11 : 0;
        return sum + continuity*(holding || detections.length === 2 ? 1 : .25) + mismatch - gripContinuity;
      },0);
    }
    return cost(orders[0]) <= cost(orders[1]) ? orders[0] : orders[1];
  }

  function palmPose(marks, video, prev) {
    // Estimate in-plane rotation using all four knuckle vectors together.
    const vectors = [5,9,13,17].map(i => ({
      x:(marks[0].x-marks[i].x)*video.videoWidth,
      y:(marks[i].y-marks[0].y)*video.videoHeight
    }));
    let angle = prev?.angle ?? 0;
    if (prev?.vectors && !prev.missing) {
      let dot=0, cross=0, previousPower=0, power=0;
      vectors.forEach((v,i) => {
        const p=prev.vectors[i];
        dot+=p.x*v.x+p.y*v.y;
        cross+=p.x*v.y-p.y*v.x;
        power+=v.x*v.x+v.y*v.y;
        previousPower+=p.x*p.x+p.y*p.y;
      });
      if (Math.min(power,previousPower) > (video.videoHeight*.07)**2 &&
          Math.hypot(dot,cross) > .75*Math.sqrt(power*previousPower)) {
        angle = ((angle+Math.atan2(cross,dot)*180/Math.PI+540)%360)-180;
      }
    }
    return {vectors,angle};
  }

  function thumbObscured(marks, video, span) {
    const thumb = marks[4];
    // Depth increases away from the lens. Compare the projected thumb with
    // the palm triangles and finger bones in front of it, in palm-sized units.
    function relative(index) {
      const p = marks[index];
      return {x:(p.x-thumb.x)*video.videoWidth/span, y:(p.y-thumb.y)*video.videoHeight/span,
              z:(p.z-thumb.z)*video.videoWidth/span};
    }
    const points = marks.map((_,i) => relative(i));
    const cross = (a,b) => a.x*b.y-a.y*b.x;
    for (const [i,j,k] of [[0,5,9],[0,9,13],[0,13,17]]) {
      const [a,b,c] = [points[i],points[j],points[k]];
      const area = cross(a,b)+cross(b,c)+cross(c,a);
      if (Math.abs(area)<.001) continue;
      const wa=cross(b,c)/area, wb=cross(c,a)/area, wc=cross(a,b)/area;
      if (Math.min(wa,wb,wc)>=0 && wa*a.z+wb*b.z+wc*c.z < .025) return true;
    }
    for (const base of [5,9,13,17]) {
      for (let i=base;i<base+3;i++) {
        const a=points[i], b=points[i+1], dx=b.x-a.x, dy=b.y-a.y;
        const f=clamp(-(a.x*dx+a.y*dy)/(dx*dx+dy*dy || 1),0,1);
        if (Math.hypot(a.x+f*dx,a.y+f*dy)<.13 && a.z+f*(b.z-a.z)<.025) return true;
      }
    }
    return false;
  }

  function mapAxis(value) {
    return clamp(.5 + (value-.5)*1.08,0,1);
  }

  function update(results, video) {
    const now = performance.now();
    const previous = new Map(trackedHands);
    trackedHands.clear();
    const detections = (results.multiHandLandmarks || []).slice(0,2);
    const order = assignHands(detections,results.multiHandedness,lastDetection,now);
    for (const [index,marks] of detections.entries()) {
      const side = order[index];
      const distance = (a,b) => Math.hypot((marks[a].x-marks[b].x)*video.videoWidth,
                                          (marks[a].y-marks[b].y)*video.videoHeight);
      const palmSpan = Math.max(1, distance(0,9), distance(5,17));
      const prev = previous.get(side);
      const fingertip = stabilizeHandPoint(fingertipMotion.get(side), mapAxis(1-marks[8].x), mapAxis(marks[8].y), now);
      fingertipMotion.set(side, fingertip);
      const gap = distance(4,8)/palmSpan;
      const obscured = prev?.pinched && gap >= .39 && thumbObscured(marks,video,palmSpan);
      const opening = prev?.pinched && !obscured && gap >= .39;
      const openSince = opening ? (prev.missing ? now : prev.openSince ?? now) : null;
      const pinched = prev?.pinched ? !opening || now-openSince < 80 : gap < .26;
      // When the tip is hidden, transport its last contact point with the wrist.
      const wristX = mapAxis(1-marks[0].x)*100, wristY = mapAxis(marks[0].y)*100;
      const x = obscured ? clamp(prev.x+wristX-prev.wristX,0,100) : opening ? prev.x : 100*mapAxis(1-(marks[4].x+marks[8].x)/2);
      const y = obscured ? clamp(prev.y+wristY-prev.wristY,0,100) : opening ? prev.y : 100*mapAxis((marks[4].y+marks[8].y)/2);
      const last = lastDetection.get(side);
      const recent = last && now-last.seenAt <= 260 ? last : null;
      const palm = palmPose(marks,video,prev ?? recent);
      const steady = stabilizeHandPoint(recent?.steady, x/100, y/100, now);
      const depth = stabilizeHandAxis(recent?.depth, clamp(palmSpan/(video.videoHeight*.20),.72,1.45), now, .023, .16);
      const turn = stabilizeHandAxis(recent?.turn, palm.angle, now, 1.35, 12, 360);
      trackedHands.set(side, {
        wristX,wristY,seenAt:now,x,y,steady,depth,turn,
        fingertip, pointerX:fingertip.x, pointerY:fingertip.y,
        depthScale:depth.value,
        ...palm,
        openSince, pinched
      });
      lastDetection.set(side,trackedHands.get(side));
    }
    for (const [side,last] of previous) {
      if (!trackedHands.has(side) && currentHold?.grips.has("camera-"+side) && now-last.seenAt<450) {
        trackedHands.set(side,{...last,missing:true,openSince:null});
      }
    }
    if (camera) {
      const left = trackedHands.get("left"), right = trackedHands.get("right");
      trackPhotoHands(left, right, now);
      if ((left && right) || (camera.lastSample != null && now-camera.lastSample < 125)) {
        clearPointer();
        return;
      }
    }
    if (currentHold && !cameraHold()) { clearPointer(); return; }
    const usedUI = updatePointer(previous);
    if (!canPlay() || !trackingActive) return;
    const rect = frame.getBoundingClientRect();
    const sides = ["left", "right"];
    const grip = side => "camera-" + side;
    const holders = () => sides.filter(side => currentHold?.grips.has(grip(side)));
    const before = holders();
    for (const side of before) {
      if (!currentHold) break;
      const hand = trackedHands.get(side);
      if (hand && !hand.pinched) release(grip(side));
      else if (!hand) {
        currentHold.grips.delete(grip(side));
        if (!currentHold.grips.size) resetCarry();
      }
    }
    for (const [side, hand] of trackedHands) {
      if ((usedUI && side === pointerSide) || !hand.pinched || previous.get(side)?.pinched !== false) continue;
      const shown = visibleHands.get(side) ?? hand;
      const px = rect.left + rect.width*shown.x/100, py = rect.top + rect.height*shown.y/100;
      if (currentHold) {
        const box = carried.getBoundingClientRect();
        if (holders().length === 1 && px >= box.left-14 && px <= box.right+14 &&
            py >= box.top-14 && py <= box.bottom+14) lift(currentHold.part, grip(side));
      } else {
        const target = document.elementFromPoint(px,py);
        const part = target && partAtTarget({target});
        if (part && !part.placed) {
          cursor = {x:shown.x,y:shown.y};
          handPoint = {...cursor};
          lift(part,grip(side));
        }
      }
    }
    const after = holders();
    if (after.length && before.join() !== after.join()) {
      const center = currentHold.renderedCenter ?? cameraCenter(currentHold);
      const [, , width, height] = currentHold.part.bounds;
      setContact(currentHold, displayedGripPoint(currentHold), center,
        (currentHold.width ?? width)*size.w/100, (currentHold.height ?? height)*size.h/100, currentHold.visualAngle);
      currentHold.lastGripAngle = null;
      setStatus("");
    }
    if (!trackedHands.size && !currentHold && /Starting camera/.test(statusText.textContent)) setStatus("Drag or pinch a stone");
    else if (trackedHands.size && !currentHold && /Show your open hands|Starting camera/.test(statusText.textContent))
      setStatus("Pinch to lift");
  }

  function makeWorkerDetector() {
    const worker = new Worker("hand-detector-worker.js");
    let reply, rejectReply, failure, timeout, closed = false;
    function nextReply(timeoutMs) {
      return new Promise((resolve, reject) => {
        reply = resolve;
        rejectReply = reject;
        timeout = setTimeout(() => fail("Detector timed out"), timeoutMs);
      });
    }
    function fail(reason) {
      clearTimeout(timeout);
      failure = new Error(reason);
      rejectReply(failure);
    }
    const ready = nextReply(24000);
    worker.onmessage = ({data}) => {
      clearTimeout(timeout);
      if (data.error) fail(data.error);
      else reply(data);
    };
    worker.onerror = () => fail("Detector worker unavailable");
    worker.onmessageerror = () => fail("Detector result unavailable");
    return {
      ready,
      async send(video) {
        if (failure) throw failure;
        const bitmap = await createImageBitmap(video);
        if (failure) { bitmap.close(); throw failure; }
        const response = nextReply(5000);
        try { worker.postMessage({bitmap, time:performance.now()}, [bitmap]); }
        catch (error) { bitmap.close(); fail(error.message); }
        return response;
      },
      close() {
        if (closed) return;
        closed = true;
        worker.terminate();
        fail("Detector stopped");
      }
    };
  }

  async function startMainDetector(run, receive) {
    await loadLibrary();
    if (session !== run) return;
    run.model = new Hands({locateFile: file => base + file});
    run.model.setOptions({maxNumHands:2, modelComplexity:0, selfieMode:false, minDetectionConfidence:.6, minTrackingConfidence:.6});
    run.model.onResults(receive);
  }

  function trackVideoFrames(run, receive) {
    const video = run.video;
    let previousFrame = -1, fresh = false, busy = false;
    async function processLatest() {
      if (busy || !fresh || session !== run) return;
      fresh = false;
      busy = true;
      try {
        if (run.worker) receive(await run.worker.send(video));
        else {
          run.inference = run.model.send({image:video});
          await run.inference;
        }
      } catch {
        if (session !== run) return;
        if (run.worker) {
          run.worker.close();
          run.worker = null;
          try { await startMainDetector(run, receive); }
          catch { if (session === run) stop("Hand tracking unavailable · Drag with mouse"); }
        } else stop("Hand tracking unavailable · Drag with mouse");
      } finally {
        busy = false;
        if (fresh && session === run) processLatest();
      }
    }
    function nextFrame() {
      if (session !== run) return;
      run.frame = requestAnimationFrame(nextFrame);
      const frameId = video.currentTime;
      if (video.readyState < 2 || previousFrame === frameId) return;
      previousFrame = frameId;
      // While a result is pending, retain only the fact that a newer camera frame exists.
      fresh = true;
      processLatest();
    }
    nextFrame();
  }

  async function start(recovery = false) {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const run = {video, recovery};
    session = run;
    setTrackingLabel("Cancel","Cancel camera setup",false);
    setStatus("Starting camera hand tracking…");
    run.timeout = setTimeout(() => {
      if (session === run) stop("Camera setup timed out. Check camera access and your internet connection.");
    }, 45000);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera unavailable");
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:"user", width:{ideal:640},height:{ideal:480}},audio:false});
      if (session !== run) { stream.getTracks().forEach(track => track.stop()); return; }
      run.stream = stream;
      stream.getVideoTracks()[0].onended = () => { if (session === run) stop("Camera disconnected."); };
      video.className = "webcam-preview";
      video.setAttribute("aria-label", "Live camera preview");
      video.disablePictureInPicture = true;
      video.disableRemotePlayback = true;
      document.body.append(video);
      video.srcObject = stream;
      await video.play();
      if (session !== run) return;
      const receive = results => {
        if (session !== run) return;
        if (!trackingActive) {

          trackingActive = true;
          if (camera) byId("camera-status").textContent = photoHint();
          setTrackingLabel("Hands on","Restart hand tracking",true);
        }
        clearTimeout(run.timeout);
        run.timeout = setTimeout(() => {
          if (session !== run) return;
          stop("Camera stopped responding. Select the hand button to reconnect.");
          if (!run.recovery && !document.hidden) start(true);
        }, 6000);
        update(results, video);
      };
      if (!window.Hands && window.Worker && window.OffscreenCanvas && window.createImageBitmap) {
        try {
          run.worker = makeWorkerDetector();
          await run.worker.ready;
        } catch {
          run.worker?.close();
          run.worker = null;
        }
      }
      if (session !== run) return;
      if (!run.worker) await startMainDetector(run, receive);
      if (session === run) trackVideoFrames(run, receive);
    } catch (error) {
      if (session === run) stop(error.name === "NotAllowedError" ? "Camera blocked · Drag with mouse" :
        "Camera unavailable · Drag with mouse");
    }
  }
  let attempted = false;
  window.beginHandSession = () => {
    if (!session && !attempted) { attempted = true; start(); }
  };
  button.onclick = () => {
    if (session && !trackingActive) { stop("Camera setup cancelled."); return; }
    if (session) stop("Reconnecting camera…");
    start();
  };
  atlasButton.onclick = byId("photo-tracking").onclick = button.onclick;
  window.addEventListener("pagehide", () => stop("Camera hand tracking off."));
  document.addEventListener("visibilitychange", () => { if (document.hidden && session) { attempted = false; stop("Camera paused."); } else if (!document.hidden && levelIndex >= 0) window.beginHandSession(); });
})();
