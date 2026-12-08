// The site begins weathered and grey. Each installed piece lets colour flow back from that spot,
// and the whole scene reaches full colour and light when the restoration is complete.
// Hooks into game.js by wrapping updateCounter, finish and settlePiece, so game.js itself is unchanged.
const restorationFx = (() => {
  const root = document.documentElement;
  const vivid = byId("vivid");
  const vividScene = byId("vivid-scene");
  const vividLayer = byId("vivid-installed");
  const fxCanvas = byId("fx");
  const fx = fxCanvas.getContext("2d");
  const flash = byId("revive-flash");
  const banner = byId("milestone");
  const reduced = motionReduced;

  let vital = 0;
  let vitalTarget = 0;
  let trackedParts = null;
  let lastCount = 0;
  let maskText = "";
  let view = {w: 0, h: 0};
  let sparks = [];
  let ripples = [];
  const twins = new Map();
  const blooms = new Map();
  const motes = Array.from({length: 46}, () => ({
    x: Math.random() * 100, y: Math.random() * 100,
    r: .6 + Math.random() * 1.7, speed: .5 + Math.random() * .9, phase: Math.random() * Math.PI * 2,
  }));

  function setVitality(value, instant = false) {
    vitalTarget = value;
    if (instant) {
      root.classList.add("vital-instant");
      root.style.setProperty("--vital", String(value));
      getComputedStyle(root).getPropertyValue("--vital");
      void root.offsetWidth;
      root.classList.remove("vital-instant");
      vital = value;
    } else {
      root.style.setProperty("--vital", String(value));
    }
  }

  function replay(node, ...classes) {
    node.classList.remove(...classes);
    void node.offsetWidth;
    node.classList.add(...classes);
  }

  const centre = part => {
    const [x, y, w, h] = part.bounds;
    return {x: x + w / 2, y: y + h / 2};
  };

  function resize() {
    view = {w: frame.clientWidth, h: frame.clientHeight};
    const dpr = Math.min(2, devicePixelRatio || 1);
    fxCanvas.width = Math.round(view.w * dpr);
    fxCanvas.height = Math.round(view.h * dpr);
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // A new site: everything returns to grey without animating back from the previous site.
  function resetFor(siteParts) {
    trackedParts = siteParts;
    lastCount = 0;
    sparks = [];
    ripples = [];
    twins.clear();
    blooms.clear();
    vividScene.src = landscape.src;
    vividLayer.replaceChildren();
    for (const part of siteParts) {
      const twin = part.patch.cloneNode();
      twin.classList.remove("revealed");
      vividLayer.append(twin);
      twins.set(part, twin);
      blooms.set(part, 0);
    }
    const count = siteParts.filter(part => part.placed).length;
    lastCount = count;
    for (const part of siteParts) {
      part.fxSeen = part.placed;
      if (part.placed) twins.get(part)?.classList.add("revealed");
    }
    setVitality(count === siteParts.length && count > 0 ? 1 : .85 * Math.pow(count / (siteParts.length || 1), 1.3), true);
    flash.classList.remove("go");
    banner.classList.remove("show");
    byId("progress").classList.remove("bump");
  }

  function burst(part, strength = 1) {
    if (reduced) return;
    const c = centre(part);
    const [bx, by, bw, bh] = part.bounds;
    const palette = ["#ffe9a8", "#fff6d8", "#d4f7a8", "#ffc97d", "#ffffff"];
    for (let i = 0; i < Math.round(40 * strength); i++) {
      let point = null;
      for (let tries = 0; tries < 8 && !point; tries++) {
        const candidate = {x: bx + Math.random() * bw, y: by + Math.random() * bh};
        if (contains(part.polygon, candidate)) point = candidate;
      }
      point ||= c;
      const px = point.x * view.w / 100, py = point.y * view.h / 100;
      const angle = Math.atan2(py - c.y * view.h / 100, px - c.x * view.w / 100) + (Math.random() - .5) * .9;
      const speed = (40 + Math.random() * 120) * strength;
      sparks.push({
        x: px, y: py, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40 * Math.random(),
        life: .8 + Math.random() * .9, age: 0, r: 1 + Math.random() * 2.4 * Math.min(1.6, strength),
        color: palette[Math.floor(Math.random() * palette.length)],
      });
    }
    ripples.push({
      x: c.x * view.w / 100, y: c.y * view.h / 100,
      r: Math.max(bw * view.w, bh * view.h) / 100 * (.9 + strength * .6),
      age: 0, life: 1.1 * Math.sqrt(strength), color: [255, 228, 160],
    });
  }

  function rippleAt(point, color) {
    if (reduced) return;
    ripples.push({x: point.x * view.w / 100, y: point.y * view.h / 100, r: 46, age: 0, life: .55, color});
  }

  function flashAt(point, big = false) {
    flash.style.setProperty("--fx-x", point.x + "%");
    flash.style.setProperty("--fx-y", point.y + "%");
    flash.classList.toggle("big", big);
    replay(flash, "go");
  }

  function announce(count, total) {
    const title = document.createElement("strong");
    const detail = document.createElement("small");
    const site = LEVELS[levelIndex];
    if (count === total) title.textContent = "Restored to life";
    else if (count / total < .5) title.textContent = "The ruins stir";
    else title.textContent = "Colour seeps back";
    detail.textContent = count === total ? site.name + " · " + site.place
      : "Restoration " + Math.round(count / total * 100) + "%";
    banner.replaceChildren(title, detail);
    replay(banner, "show");
  }

  function chime(count) {
    // A rising step for each piece, layered over the game's own placement sound.
    const steps = [0, 4, 7, 12, 16, 19];
    const lift = 2 ** (steps[Math.min(count, steps.length) - 1] / 12);
    siteAudio.tone(523.25 * lift, .012, .9, "sine", .08);
  }

  function installed(part, count, total) {
    const seat = () => {
      if (window.training?.active || !parts.includes(part)) return;
      twins.get(part)?.classList.add("revealed");
      // The grade lifts gently with each piece and saves the last step for the final stone.
      setVitality(count === total ? 1 : .85 * Math.pow(count / total, 1.3));
      burst(part);
      flashAt(centre(part));
      replay(byId("progress"), "bump");
      const marks = byId("progress-marks").children;
      if (marks[count - 1]) replay(marks[count - 1], "fresh");
      announce(count, total);
      chime(count);
    };
    // Match the moment game.js seats the piece at the end of its flight.
    if (reduced) seat();
    else setTimeout(seat, 300);
  }

  function rejected(part) {
    rippleAt(cursor, [237, 140, 110]);
    return () => replay(part.button, "reject");
  }

  function celebrate() {
    const card = byId("site-grid").children[levelIndex];
    card?.classList.add("restored");
    setTimeout(() => {
      flashAt({x: 46, y: 18}, true);
      for (const part of parts) setTimeout(() => burst(part, 1.5), part.index * 170);
    }, reduced ? 0 : 340);
  }

  function updateVivid(dt) {
    const diagonal = Math.hypot(view.w, view.h);
    const layers = [];
    for (const part of parts) {
      if (!part.placed || !twins.get(part)?.classList.contains("revealed")) continue;
      const [x, y, w, h] = part.bounds;
      const reach = complete ? diagonal * 2.4 : Math.max(w * view.w, h * view.h) / 100 * .7 + diagonal * .11;
      let r = blooms.get(part) || 0;
      r += (reach - r) * (reduced ? 1 : 1 - Math.exp(-dt * (complete ? 1.1 : 1.9)));
      blooms.set(part, r);
      layers.push("radial-gradient(" + r.toFixed(0) + "px " + (r * .8).toFixed(0) + "px at " +
        (x + w / 2).toFixed(2) + "% " + (y + h / 2).toFixed(2) + "%, #000 0%, #000 40%, #0000 100%)");
    }
    const mask = layers.length ? layers.join(", ") : "linear-gradient(#0000, #0000)";
    if (mask !== maskText) {
      maskText = mask;
      vivid.style.webkitMaskImage = mask;
      vivid.style.maskImage = mask;
    }
  }

  function paint(dt, time) {
    fx.clearRect(0, 0, view.w, view.h);
    if (reduced || levelIndex < 0) return;
    // Grey ash drifts down over a ruin. Once the site lives again it turns to rising golden pollen.
    const v = vital;
    const rgb = [150, 156, 162].map((c, i) => Math.round(c + ([255, 226, 150][i] - c) * v));
    const unit = view.w / 1400;
    fx.save();
    fx.globalCompositeOperation = v > .5 ? "lighter" : "source-over";
    for (const mote of motes) {
      mote.y += (2.2 - 4.6 * v) * mote.speed * dt;
      mote.x += (Math.sin(time / 2600 + mote.phase) * .9 + (1 - v) * .7) * mote.speed * dt;
      if (mote.y > 102) { mote.y = -2; mote.x = Math.random() * 100; }
      if (mote.y < -2) { mote.y = 102; mote.x = Math.random() * 100; }
      if (mote.x > 102) mote.x = -2;
      if (mote.x < -2) mote.x = 102;
      const twinkle = v > .2 ? .55 + .45 * Math.sin(time / 380 + mote.phase * 3) : 1;
      const alpha = (.16 + .36 * v) * twinkle;
      const radius = mote.r * (1 + v * .7) * unit * 1.6;
      const x = mote.x * view.w / 100, y = mote.y * view.h / 100;
      fx.fillStyle = "rgba(" + rgb + "," + (alpha * .28).toFixed(3) + ")";
      fx.beginPath(); fx.arc(x, y, radius * 3, 0, Math.PI * 2); fx.fill();
      fx.fillStyle = "rgba(" + rgb + "," + alpha.toFixed(3) + ")";
      fx.beginPath(); fx.arc(x, y, radius, 0, Math.PI * 2); fx.fill();
    }
    fx.globalCompositeOperation = "lighter";
    sparks = sparks.filter(spark => (spark.age += dt) < spark.life);
    for (const spark of sparks) {
      const drag = Math.exp(-dt * 2.6);
      spark.vx *= drag;
      spark.vy = spark.vy * drag - 26 * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      const k = 1 - spark.age / spark.life;
      fx.globalAlpha = k * k;
      fx.fillStyle = spark.color;
      fx.beginPath(); fx.arc(spark.x, spark.y, spark.r * unit * 1.4 * (.6 + k * .4), 0, Math.PI * 2); fx.fill();
      fx.globalAlpha = k * k * .25;
      fx.beginPath(); fx.arc(spark.x, spark.y, spark.r * unit * 5, 0, Math.PI * 2); fx.fill();
    }
    ripples = ripples.filter(ring => (ring.age += dt) < ring.life);
    for (const ring of ripples) {
      const k = ring.age / ring.life;
      const ease = 1 - Math.pow(1 - k, 3);
      fx.globalAlpha = (1 - k) * .8;
      fx.strokeStyle = "rgb(" + ring.color + ")";
      fx.lineWidth = 2.5 * (1 - k) + .5;
      fx.beginPath();
      fx.ellipse(ring.x, ring.y, ring.r * (.25 + ease), ring.r * (.25 + ease) * .62, 0, 0, Math.PI * 2);
      fx.stroke();
    }
    fx.restore();
  }

  // --- hooks into game.js ---
  const baseUpdateCounter = updateCounter;
  updateCounter = function () {
    const count = baseUpdateCounter();
    if (window.training?.active) return count;
    if (parts !== trackedParts) resetFor(parts);
    else if (count > lastCount) {
      for (const part of parts) {
        if (part.placed && !part.fxSeen) { part.fxSeen = true; installed(part, count, parts.length); }
      }
    }
    lastCount = count;
    return count;
  };

  const baseFinish = finish;
  finish = function (keyboard) {
    baseFinish(keyboard);
    if (window.training?.active) return;
    celebrate();
  };

  const baseSettlePiece = settlePiece;
  settlePiece = function (part, targetPose, angle, onArrival) {
    // A drop that misses returns to the tray: currentHold is already cleared, unlike a cancelled carry.
    if (!window.training?.active && !part.placed && !currentHold && canPlay()) {
      const shake = rejected(part);
      return baseSettlePiece(part, targetPose, angle, () => { onArrival(); shake(); });
    }
    return baseSettlePiece(part, targetPose, angle, onArrival);
  };

  let last = 0;
  function loop(time) {
    const dt = Math.min(.05, (time - last) / 1000 || .016);
    last = time;
    vital += (vitalTarget - vital) * (reduced ? 1 : 1 - Math.exp(-dt * 1.5));
    if (levelIndex >= 0 && !document.hidden && !window.training?.active) {
      if (parts !== trackedParts || vividScene.src !== landscape.src) resetFor(parts);
      updateVivid(dt);
      paint(dt, time);
    }
    requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(frame);
  resize();
  setVitality(0, true);
  requestAnimationFrame(loop);
  return {setVitality};
})();

/*
 * Mechanical-gripper bootstrap. The existing tracker stays authoritative for
 * interactions; this read-only landmark tap just supplies the 3D palm basis.
 * It is installed synchronously before the optional renderer loads, so the
 * first camera session is captured on either the worker or compatibility path.
 */
(() => {
  "use strict";
  const tracking = window.portableTracking;
  const source = {latest: null, sequence: 0};
  window.restorerHandPoseSource = source;

  // The detector's label convention is not the definition of the player's
  // physical left/right. Persist one explicit, device-local calibration.
  const STORAGE="time-restorer-xr-right-hand-v2";
  let rightLabel="Left", calibrated=false, identityVersion=0;
  try {
    const saved=localStorage.getItem(STORAGE);
    if(saved==="Left"||saved==="Right"){rightLabel=saved;calibrated=true;}
  }catch{}
  const labelName=label=>typeof label==="string"?label:label?.label;
  function physicalSide(label) {
    const value=labelName(label);if(value!=="Left"&&value!=="Right")return null;
    return value===rightLabel?"right":"left";
  }
  function setRightHand(label) {
    const value=labelName(label);if(value!=="Left"&&value!=="Right")return false;
    rightLabel=value;calibrated=true;identityVersion++;
    try{localStorage.setItem(STORAGE,value);}catch{}
    return true;
  }
  window.restorerHandIdentity={side:physicalSide,calibrateRight:setRightHand,get version(){return identityVersion;},get calibrated(){return calibrated;}};

  let calibrationButton,calibrationMessageUntil=0;
  function showCalibration(result) {
    if(!document.body||typeof document.createElement!=="function")return;
    if(!calibrationButton){
      calibrationButton=document.createElement("button");
      calibrationButton.type="button";
      calibrationButton.title="Raise ONLY your physical right hand, then click to calibrate left/right identity.";
      Object.assign(calibrationButton.style,{position:"fixed",right:"16px",bottom:"80px",zIndex:"29",font:"600 11px system-ui",padding:"8px 10px",borderRadius:"9px",border:"1px solid #d5c39966",background:"#242823db",color:"#fff0cb",cursor:"pointer",pointerEvents:"auto"});
      calibrationButton.onclick=()=>{
        const recent=source.latest,labels=recent?.rawHandedness;
        if(typeof currentHold!=="undefined"&&currentHold)calibrationButton.textContent="Release the stone first";
        else if(recent?.landmarks?.length!==1||!labels?.[0]||performance.now()-recent.at>600)calibrationButton.textContent="Raise only your RIGHT hand";
        else if((labels[0].score??1)<.55)calibrationButton.textContent="Show your right hand clearly";
        else if(setRightHand(labels[0]))calibrationButton.textContent="✓ Physical RIGHT hand calibrated";
        calibrationMessageUntil=performance.now()+2500;
      };
      document.body.append(calibrationButton);
    }
    const active=typeof trackingActive==="undefined"?true:trackingActive;
    calibrationButton.hidden=!active;
    if(performance.now()>calibrationMessageUntil){
      const identities=(result.multiHandedness||[]).map(physicalSide).filter(Boolean).map(s=>s.toUpperCase()).join(" + ");
      calibrationButton.textContent=(identities?"Detected: "+identities+" · ":"")+(calibrated?"Recalibrate R":"Calibrate RIGHT hand");
    }
  }

  function publish(result, width, height) {
    if (!Array.isArray(result?.multiHandLandmarks)) return;
    // Retain only the latest landmark sample, not a camera image or history.
    const labels=result.multiHandedness?.slice(0,2)||[];
    source.latest = {landmarks: result.multiHandLandmarks.slice(0, 2),
      rawHandedness:labels,
      handedness:labels.map(label=>({...label,label:physicalSide(label)==="right"?"Right":physicalSide(label)==="left"?"Left":label.label})),
      identityVersion,
      width: width || 640, height: height || 480,
      at: performance.now(), sequence: ++source.sequence};
    showCalibration(result);
  }

  if (tracking?.worker) {
    const makeWorker = tracking.worker;
    tracking.worker = function (...args) {
      const worker = makeWorker.apply(this, args);
      let width = 640, height = 480;
      const send = worker.postMessage.bind(worker);
      try {
        worker.postMessage = function (message, ...transfer) {
          if (message?.bitmap) {
            width = message.bitmap.width || width;
            height = message.bitmap.height || height;
          }
          return send(message, ...transfer);
        };
      } catch { /* use the camera's requested dimensions */ }
      worker.addEventListener("message", ({data}) => {
        try { publish(data, width, height); } catch { /* tracking is unaffected */ }
      });
      return worker;
    };
  }

  if (tracking?.onPage) {
    const openModel = tracking.onPage;
    tracking.onPage = async function (...args) {
      const model = await openModel.apply(this, args);
      if (typeof model?.detect !== "function") return model;
      const detect = model.detect.bind(model);
      try {
        model.detect = function (video, ...rest) {
          const result = detect(video, ...rest);
          try { publish(result, video.videoWidth, video.videoHeight); }
          catch { /* tracking is unaffected */ }
          return result;
        };
      } catch { /* a sealed compatibility model still works normally */ }
      return model;
    };
  }

  // index.html is a portable monolith with embedded original artwork.
  // Keep the new renderer in its own file instead of rewriting that payload.
  const script = document.createElement("script");
  script.src = new URL("mechanical-hands-3d.js?v=xr-rigid-equal-jaws", document.currentScript?.src || location.href).href;
  script.async = false;
  script.onerror = () => console.warn("3D mechanical hands unavailable; using original sprites.");
  document.head.append(script);
})();

