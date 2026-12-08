const asset = path => path;
const byId = id => document.getElementById(id);
const frame = byId("frame");
const landscape = byId("landscape");
const patchLayer = byId("installed");
const guide = byId("guides");
const ink = guide.getContext("2d");
const tray = byId("tray");
const carried = byId("carried");
const prompt = byId("instruction");
const arrival = byId("arrival");
const atlas = byId("atlas");
const menu = byId("menu");
const completion = byId("completion");
const snapshot = byId("snapshot");
const photoFrame = byId("photo-frame");
const photoControls = byId("photo-controls");
const shutter = byId("hold-photo");
const countdown = byId("countdown");
const statusText = byId("status");
const rotateControls = byId("rotate-controls");
const motionReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const rests = [
  {x: 23, y: 83, angle: 32},
  {x: 50, y: 83, angle: -40},
  {x: 77, y: 83, angle: 48},
];
const arms = [
  {node: byId("left-hand"), side: "left", x: .06, tip: [.89, .225], foot: [.14, 1]},
  {node: byId("right-hand"), side: "right", x: .94, tip: [.11, .225], foot: [.86, 1]},
];

const trackedHands = new Map();
const visibleHands = new Map();
let trackingActive = false;
let levelIndex = -1;
let parts = [];
let currentHold = null;
let suggestedPart = null;
let cursor = {x: 50, y: 70};
let handPoint = {...cursor};
let mouseLeadUntil = 0;
let cameraHandsInUse = false;
function cameraHold() {
  return !!currentHold && (currentHold.grips.has("camera-left") || currentHold.grips.has("camera-right"));
}
function showCameraHands() {
  return trackingActive && (cameraHold() || (!currentHold && cameraHandsInUse && performance.now() > mouseLeadUntil));
}
let size = {w: 0, h: 0};
let complete = false;
let loading = false;
let examining = false;
let lastTime = 0;
let lastGuidePaint = null;
let statusTimer;

let camera = null;
let photoURL;
let printURL;
const {wake: wakeAudio, tone, place: placementSound} = siteAudio;
const imageCache = new Map();

function bitmap(path) {
  if (!imageCache.has(path)) {
    const img = new Image();
    const ready = new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => {
        imageCache.delete(path);
        reject(new Error("Could not load artwork " + path));
      };
    });
    img.src = asset(path);
    imageCache.set(path, ready);
  }
  return imageCache.get(path);
}

function coordinate(event) {
  const box = frame.getBoundingClientRect();
  return {
    x: clamp((event.clientX - box.left) / box.width * 100, 0, 100),
    y: clamp((event.clientY - box.top) / box.height * 100, 0, 100),
  };
}

function position(node, point) {
  node.style.left = point.x + "%";
  node.style.top = point.y + "%";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function setStatus(message, transient = false) {
  if (statusText.textContent !== message) statusText.textContent = message;
  clearTimeout(statusTimer);
  statusText.classList.remove("faded");
  if (message) statusTimer = setTimeout(() => statusText.classList.add("faded"), transient ? 5500 : 3700);
}

function refreshDimensions() {
  size = {w: frame.clientWidth, h: frame.clientHeight};
  const dpr = Math.min(2, devicePixelRatio || 1);
  guide.width = Math.round(size.w * dpr);
  guide.height = Math.round(size.h * dpr);
  ink.setTransform(dpr, 0, 0, dpr, 0, 0);
  lastGuidePaint = null;
}

function createPart(spec, index, readyImages) {
  const home = rests[index];
  const button = document.createElement("button");
  button.className = "piece";
  button.type = "button";
  button.dataset.part = String(index);
  button.setAttribute("aria-label", "Lift " + spec.name);
  button.style.setProperty("--rest-angle", home.angle + "deg");
  position(button, home);
  const sprite = readyImages.get(spec.piece);
  const img = sprite.cloneNode();
  img.draggable = false;
  img.alt = "";
  const label = document.createElement("span");
  label.className = "piece-name";
  label.textContent = spec.name;
  const stamp = document.createElement("span");
  stamp.className = "piece-check";
  stamp.textContent = "✓";
  stamp.setAttribute("aria-hidden", "true");
  stamp.hidden = true;
  button.append(img, label, stamp);
  tray.append(button);

  const patch = readyImages.get(spec.photo).cloneNode();
  patch.className = "repair-layer";
  patch.alt = "";
  const [x, y, w, h] = spec.bounds;
  position(patch, {x, y});
  patch.style.width = w + "%";
  patch.style.height = h + "%";
  patchLayer.append(patch);
  return {...spec, index, home, sprite, button, stamp, patch, placed: false, seatedAt: -Infinity};
}

function updateCounter() {
  const count = parts.filter(part => part.placed).length;
  const percent = Math.round(100 * count / parts.length) + "%";
  byId("progress-label").textContent = percent;
  byId("progress").setAttribute("aria-label", percent + " restored, " + count + " of " + parts.length + " pieces installed");
  [...byId("progress-marks").children].forEach((mark, index) => {
    mark.classList.toggle("on", index < count);
  });
  return count;
}

async function start(index) {
  if (loading) return;
  window.beginHandSession?.();
  loading = true;
  const spec = LEVELS[index];
  for (const button of byId("site-grid").querySelectorAll("button")) button.disabled = true;
  byId("begin").disabled = true;
  wakeAudio();
  frame.classList.add("loading");
  try {
    const paths = [spec.scene, ...spec.parts.flatMap(part => [part.piece, part.photo])];
    const [images] = await Promise.all([
      Promise.all(paths.map(async path => [path, await bitmap(path)])),
      new Promise(resolve => setTimeout(resolve, motionReduced ? 0 : 355)),
    ]);
    const readyImages = new Map(images);
    for (const dialog of [atlas, menu, snapshot]) {
      if (dialog.open) dialog.close();
    }
    closeCamera(false);
    clearPhoto();
    resetCarry();
    levelIndex = index;
    complete = false;
    suggestedPart = null;
    examining = false;
    frame.classList.remove("complete");
    landscape.src = readyImages.get(spec.scene).src;
    landscape.alt = spec.name + " restoration site";
    byId("backdrop").style.backgroundImage = 'url("' + landscape.src + '")';
    tray.replaceChildren();
    tray.hidden = false;
    patchLayer.replaceChildren();
    parts = spec.parts.map((part, i) => createPart(part, i, readyImages));
    byId("site-name").textContent = spec.name;
    byId("site-place").textContent = spec.place;
    byId("progress-marks").replaceChildren(...parts.map(() => document.createElement("span")));
    completion.hidden = true;
    byId("hud").hidden = false;
    byId("status-bar").hidden = false;
    byId("atlas-close").hidden = false;
    byId("restart").textContent = "Restart site";
    updateCounter();
    setStatus(levelIndex === 0 ? "Drag or pinch a stone" : "");
    fieldJournal.begin(spec, readyImages.get(spec.scene));
    cursor = {x: 50, y: 73};
    handPoint = {...cursor};
    mouseLeadUntil = 0;
    cameraHandsInUse = false;
    frame.focus({preventScroll: true});
    if (index + 1 < LEVELS.length) bitmap(LEVELS[index + 1].scene).catch(() => {});
  } catch (error) {
    console.error(error);
    byId("status-bar").hidden = false;
    setStatus("The scene could not load. Choose the site again to retry.");
  } finally {
    frame.classList.remove("loading");
    loading = false;
    for (const button of byId("site-grid").querySelectorAll("button")) button.disabled = false;
    byId("begin").disabled = false;
  }
}

function canPlay() {
  return levelIndex >= 0 && !complete && !loading && !camera && !atlas.open && !menu.open && !snapshot.open && !arrival.open;
}

function isSupported(part) {
  return part.needs.every(index => parts[index].placed);
}

function nextStep(part) {
  return "Grab the " + part.name.toLowerCase() + ".";
}

function recommend(part) {
  suggestedPart = part;
  for (const candidate of parts) {
    candidate.button.classList.toggle("highlight", candidate === part && !currentHold);
  }
}

function contains(polygon, point) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x0, y0] = polygon[i];
    const [x1, y1] = polygon[j];
    if ((y0 > point.y) !== (y1 > point.y) && point.x < (x1 - x0) * (point.y - y0) / (y1 - y0) + x0) {
      inside = !inside;
    }
  }
  return inside;
}

function targetAt(point) {
  const pending = parts.filter(part => !part.placed);
  const exact = pending.find(part => contains(part.polygon, point));
  if (exact) return exact;
  // A small edge allowance keeps fine joints approachable without accepting a neighbouring slot.
  let nearest = null;
  let shortest = Math.max(9, Math.min(16, size.w * .011));
  for (const part of pending) {
    const polygon = part.polygon;
    for (let i = 0; i < polygon.length; i++) {
      const [x0, y0] = polygon[i];
      const [x1, y1] = polygon[(i + 1) % polygon.length];
      const dx = (x1 - x0) * size.w / 100;
      const dy = (y1 - y0) * size.h / 100;
      const px = (point.x - x0) * size.w / 100;
      const py = (point.y - y0) * size.h / 100;
      const t = clamp((px * dx + py * dy) / (dx * dx + dy * dy), 0, 1);
      const distance = Math.hypot(px - t * dx, py - t * dy);
      if (distance < shortest) {
        nearest = part;
        shortest = distance;
      }
    }
  }
  return nearest;
}

// All rotations are in screen pixels; the play area is not square.
function rotateVector(x, y, degrees) {
  const radians = degrees * Math.PI / 180;
  return {x: x*Math.cos(radians) - y*Math.sin(radians),
          y: x*Math.sin(radians) + y*Math.cos(radians)};
}

function trayPose(part) {
  const img = part.button.querySelector("img");
  const scale = parseFloat(getComputedStyle(img).scale) || 1;
  const fit = scale * Math.min(img.clientWidth/img.naturalWidth, img.clientHeight/img.naturalHeight);
  const box = img.getBoundingClientRect(), area = frame.getBoundingClientRect();
  return {x:(box.left+box.width/2-area.left)*100/area.width,
          y:(box.top+box.height/2-area.top)*100/area.height,
          w:img.naturalWidth*fit*100/area.width, h:img.naturalHeight*fit*100/area.height};
}

function cameraCenter(hand, point = cursor, angle = hand.angle) {
  const [, , w, h] = hand.part.bounds;
  const delta = rotateVector(hand.contact.x*(hand.width ?? w)*size.w/100,
                             hand.contact.y*(hand.height ?? h)*size.h/100, angle);
  return {x: point.x - delta.x*100/size.w, y: point.y - delta.y*100/size.h};
}

function setContact(hand, point, center, width, height, angle = hand.angle) {
  const offset = rotateVector((point.x-center.x)*size.w/100,
                              (point.y-center.y)*size.h/100, -angle);
  hand.contact = {x:offset.x/width, y:offset.y/height};
}

function placement(point = cursor, angle = currentHold.angle) {
  const part = currentHold.part;
  const [x,y,w,h] = part.bounds;
  const cameraGrip = cameraHold();
  const center = cameraGrip ? cameraCenter(currentHold, point, angle) : cursor;
  const error = Math.hypot((center.x-x-w/2)*size.w/100, (center.y-y-h/2)*size.h/100);
  const near = error <= Math.max(20, Math.min(size.w,size.h)*.05);
  const target = cameraGrip && near ? part : targetAt(center);
  if (cameraGrip && target === part && !near) {
    return {target, fit:false, message:"Align the edges"};
  }
  if (target !== part) {
    if (target) return {target, fit: false, message: "Needs " + target.name.toLowerCase()};
    return {target, fit: false, message: "Match the outline"};
  }
  if (!isSupported(part)) {
    const blocks = part.needs.filter(index => !parts[index].placed).map(index => parts[index].name.toLowerCase());
    return {target, fit: false, message: "Install the " + blocks.join(" and ") + " first"};
  }
  if (Math.abs(angle) > 18) {
    return {target, fit: false, message: angle > 0 ? "↶  Rotate · Q" : "↷  Rotate · E"};
  }
  return {target, fit: true, message: "✓  Release to place"};
}

function partAtTarget(event) {
  const button = event.target.closest?.(".piece");
  return button ? parts[Number(button.dataset.part)] : null;
}

function lift(part, side) {
  if (!canPlay() || !part || part.placed) return;
  if (currentHold) {
    currentHold.grips.add(side);
    return;
  }

  currentHold = {
    part,
    grips: new Set([side]),
    angle: part.home.angle,
    visualAngle: part.home.angle,
  };
  fieldJournal.hideCard();
  const startPose = trayPose(part);
  Object.assign(currentHold, {startPose, liftedAt:performance.now(), width:startPose.w, height:startPose.h});
  setContact(currentHold, cursor, startPose, startPose.w*size.w/100, startPose.h*size.h/100);
  part.button.hidden = true;
  carried.src = part.sprite.src;
  carried.classList.remove("seating", "registered", "fitted");
  positionCarry(currentHold);
  recommend(suggestedPart);
  carried.hidden = false;
  rotateControls.hidden = false;
  setStatus("");
  tone(180, .024, .17, "triangle");
}

function resetCarry() {

  if (currentHold) {
    const part = currentHold.part;
    part.button.hidden = false;
    if (canPlay() && !carried.hidden) {
      part.button.style.visibility = "hidden";
      settlePiece(part, trayPose(part), part.home.angle, () => { part.button.style.visibility = ""; });
    }
  }
  currentHold = null;
  carried.hidden = true;
  carried.classList.remove("seating", "registered", "fitted");
  rotateControls.hidden = true;
  prompt.classList.remove("visible");
  recommend(suggestedPart);
}

function positionCarry(hand, point = cursor, angle = hand.angle) {
  const [x, y, w, h] = hand.part.bounds;
  const elapsed = performance.now() - hand.liftedAt;
  const progress = motionReduced ? 1 : 1 - Math.pow(1 - clamp(elapsed/240,0,1),3);
  hand.width = hand.startPose.w + (w-hand.startPose.w)*progress;
  hand.height = hand.startPose.h + (h-hand.startPose.h)*progress;
  hand.renderedCenter = cameraCenter(hand, point, angle);
  position(carried, hand.renderedCenter);
  carried.style.width = hand.width + "%";
  carried.style.height = hand.height + "%";
  carried.style.transform = "translate(-50%, -50%) rotate(" + angle + "deg)";
}

function settlePiece(part, target, angle, onArrival) {
  // A separate sprite can finish its flight while the player picks up another piece.
  const sprite = carried.cloneNode(false);
  sprite.removeAttribute("id");
  sprite.className = "carried";
  sprite.setAttribute("aria-hidden","true");
  frame.append(sprite);
  carried.hidden = true;
  const from = {left:sprite.style.left, top:sprite.style.top, width:sprite.style.width,
                height:sprite.style.height, transform:sprite.style.transform};
  const fromAngle = Number(/rotate\(([-.\d]+)deg\)/.exec(from.transform)?.[1] || 0);
  angle = fromAngle + ((angle-fromAngle+540)%360)-180;
  const to = {left:target.x+"%", top:target.y+"%", width:target.w+"%", height:target.h+"%",
              transform:"translate(-50%, -50%) rotate("+angle+"deg)"};
  const animation = sprite.animate([from,to],{duration:motionReduced ? 0 : 300,
    easing:"cubic-bezier(.22,.73,.24,1)",fill:"forwards"});
  animation.finished.then(async () => {
    onArrival();
    if (part.placed && !motionReduced) {
      await sprite.animate([{opacity:1},{opacity:0}], {duration:480,fill:"forwards"}).finished;
    }
  }).catch(() => {}).finally(() => sprite.remove());
}

function rotate(direction) {
  if (!currentHold || !canPlay()) return;
  const angle = currentHold.angle + direction * 8;
  currentHold.angle = ((angle + 180) % 360 + 360) % 360 - 180;
}

function release(side) {
  if (!currentHold || !currentHold.grips.has(side)) return;
  currentHold.grips.delete(side);
  if (currentHold.grips.size) return;
  if (!canPlay()) {
    resetCarry();
    return;
  }
  const result = currentHold.renderedPlacement ?? placement();
  const part = currentHold.part;
  const keyboard = side === "keyboard";
  currentHold = null;
  prompt.classList.remove("visible");
  rotateControls.hidden = true;
  if (!result.fit) {
    part.button.style.visibility = "hidden";
    part.button.hidden = false;
    recommend(suggestedPart);
    setStatus(result.target ? result.message : "Find the " + part.name.toLowerCase() + " outline.", true);
    settlePiece(part, trayPose(part), part.home.angle, () => {
      part.button.style.visibility = "";
      if (keyboard && !currentHold && canPlay() && part.button.isConnected) part.button.focus({preventScroll:true});
    });
    tone(125, .025, .19, "triangle");
    return;
  }
  part.placed = true;
  part.seatedAt = performance.now();
  fieldJournal.repair(parts.filter(piece => piece.placed).length, parts.length);

  part.button.hidden = false;
  part.button.classList.add("installed-piece");
  part.button.setAttribute("aria-label", part.name + " installed");
  part.button.setAttribute("aria-disabled", "true");
  part.button.tabIndex = -1;
  part.stamp.hidden = false;
  const [x,y,w,h] = part.bounds;
  settlePiece(part, {x:x+w/2,y:y+h/2,w,h}, 0, () => part.patch.classList.add("revealed"));
  placementSound();
  if (updateCounter() === parts.length) {
    finish(keyboard);
  } else {
    const upcoming = parts.find(candidate => !candidate.placed && isSupported(candidate));
    recommend(upcoming);
    setStatus("");
    if (keyboard) upcoming.button.focus({preventScroll: true});
  }
}

function finish(keyboard) {
  complete = true;
  frame.classList.add("complete");
  const spec = LEVELS[levelIndex];
  byId("site-grid").children[levelIndex].querySelector(".completed").hidden = false;
  recommend(null);
  tray.hidden = true;
  byId("status-bar").hidden = true;
  byId("completion-site").textContent = spec.name + " · " + spec.place;
  byId("history-text").textContent = spec.record;
  fieldJournal.finish();
  byId("site-note").open = true;
  clearedSites.add(spec.name);
  try { localStorage.setItem("timeRestorer.expedition", JSON.stringify([...clearedSites])); } catch {}
  updateExpedition();
  const next = nextDestination(levelIndex);
  byId("expedition-album").hidden = next >= 0;
  byId("completion-title").textContent = next < 0 ? "Expedition complete" : "Restoration complete";
  byId("next-site").textContent = next < 0 ? "Review expedition" : "Travel to " + LEVELS[next].name;
  byId("snapshot-next-site").setAttribute("aria-label", byId("next-site").textContent);
  byId("snapshot-next-site").title = byId("next-site").textContent;
  completion.hidden = false;
  if (keyboard) byId("completion-title").focus({preventScroll: true});
  const completedIndex = levelIndex;
  setTimeout(() => {
    if (complete && levelIndex === completedIndex) {
      tone(392, .035, .9);
      tone(587, .018, 1.1, "triangle");
    }
  }, 240);
}

function pathOf(part) {
  const shape = new Path2D();
  for (let i = 0; i < part.polygon.length; i++) {
    const [x, y] = part.polygon[i];
    if (i === 0) shape.moveTo(x * size.w / 100, y * size.h / 100);
    else shape.lineTo(x * size.w / 100, y * size.h / 100);
  }
  shape.closePath();
  return shape;
}

function paintGuides(time, result) {
  const holding = currentHold?.part;
  const target = result?.target, fit = !!result?.fit;
  let seated = 0, fading = false;
  for (const part of parts) {
    if (!part.placed) continue;
    seated++;
    if (!motionReduced && time - part.seatedAt <= 630) fading = true;
  }
  // The outlines are static between interaction changes. A seating flash alone updates every frame.
  const last = lastGuidePaint;
  if (!fading && last && last.parts === parts && last.seated === seated && last.holding === holding &&
      last.target === target && last.fit === fit && last.suggested === suggestedPart && last.examining === examining) return;
  lastGuidePaint = fading ? null : {parts, seated, holding, target, fit, suggested:suggestedPart, examining};
  ink.clearRect(0, 0, size.w, size.h);
  if (levelIndex < 0) return;
  for (const part of parts) {
    const age = time - part.seatedAt;
    if (part.placed) {
      if (age > 630 || motionReduced) continue;
      ink.save();
      ink.globalAlpha = 1 - age / 630;
      ink.strokeStyle = "#f1e3a0";
      ink.shadowColor = "#ffc97d";
      ink.shadowBlur = 14;
      ink.lineWidth = 2;
      ink.stroke(pathOf(part));
      ink.restore();
      continue;
    }
    const correct = holding === part;
    const ready = correct && result?.fit;
    const wrong = holdOverOther(result, part);
    const focus = examining || correct || wrong || (!holding && part === suggestedPart);
    const available = isSupported(part);
    ink.save();
    ink.lineJoin = "round";
    ink.strokeStyle = ready ? "#caf6a2" : wrong ? "#eda48a" : focus ? "#ffe0a0" : available ? "#fff0b69e" : "#f8dca85c";
    ink.fillStyle = ready ? "#befd932f" : wrong ? "#b9564224" : correct ? "#f5bd4c28" : "#20160f1a";
    ink.lineWidth = focus ? 2 : 1.1;
    if (!ready && !wrong) ink.setLineDash(focus ? [6, 3] : [3, 4]);
    ink.shadowColor = ready ? "#a8ffd0" : "#37250f";
    ink.shadowBlur = ready ? 16 : 4;
    const shape = pathOf(part);
    ink.fill(shape);
    ink.stroke(shape);
    ink.restore();
  }
}

function holdOverOther(result, part) {
  return !!currentHold && result?.target === part && currentHold.part !== part;
}

function drawArm(arm, aimX, aimY) {
  const closed = (camera ? trackingActive : showCameraHands()) ? (trackedHands.get(arm.side)?.pinched ?? visibleHands.get(arm.side)?.pinched) : !camera && currentHold && (currentHold.grips.has(arm.side) || currentHold.grips.has("keyboard") || (arm.side === "left" && currentHold.grips.has("touch")));
  const src = asset("assets/arm-" + arm.side + (closed ? "-closed" : "") + ".webp");
  if (arm.node.getAttribute("src") !== src) arm.node.src = src;
  arm.node.style.opacity = "1";
  if (arm.node.naturalWidth === 0) return;
  const width = arm.node.naturalWidth;
  const height = arm.node.naturalHeight;
  const relativeSize = !camera && showCameraHands() ? (visibleHands.get(arm.side)?.depthScale ?? 1) : 1;
  const scale = size.h * .40 * relativeSize / height;
  const x = aimX - arm.tip[0] * width * scale;
  const y = aimY - arm.tip[1] * height * scale;
  arm.node.style.transform = "matrix(" + [scale, 0, 0, scale, x, y].join(",") + ")";
}

function updateVisibleHands(now) {
  for (const {side} of arms) {
    const hand = trackedHands.get(side);
    const visible = visibleHands.get(side);
    if (!trackingActive || !hand || now - hand.seenAt > 450) {
      if (!trackingActive || !visible || now-visible.seenAt > 175) visibleHands.delete(side);
      continue;
    }
    if (hand.missing) continue;
    if (now > mouseLeadUntil) cameraHandsInUse = true;
    const point = displayedHandPoint(hand.steady, now);
    visibleHands.set(side, {x:point.x*100, y:point.y*100,
      depthScale:clamp(displayedHandAxis(hand.depth, now), .72, 1.45), turn:displayedHandAxis(hand.turn, now),
      seenAt:hand.seenAt, pinched:hand.pinched});
  }
}

function displayedGripPoint(hand) {
  const contacts = arms.filter(arm => hand.grips.has("camera-" + arm.side))
    .map(arm => visibleHands.get(arm.side)).filter(Boolean);
  if (!contacts.length) return cursor;
  if (contacts.length === 1) return contacts[0];
  return {x:(contacts[0].x+contacts[1].x)/2, y:(contacts[0].y+contacts[1].y)/2};
}

function displayedGripAngle(hand) {
  const left = hand.grips.has("camera-left"), right = hand.grips.has("camera-right");
  const a = visibleHands.get("left"), b = visibleHands.get("right");
  if ((left && (!a || trackedHands.get("left")?.missing)) ||
      (right && (!b || trackedHands.get("right")?.missing))) return null;
  if (!left || !right) return (left ? a : b).turn;
  const dx = (b.x-a.x)*size.w/100, dy = (b.y-a.y)*size.h/100;
  return Math.hypot(dx,dy) > Math.min(size.w,size.h)*.07 ? Math.atan2(dy,dx)*180/Math.PI : null;
}

function autoInstall(hand, time) {
  const lostGrip = arms.some(({side}) => {
    if (!hand.grips.has("camera-" + side)) return false;
    const contact = trackedHands.get(side);
    return !contact || contact.missing || time-contact.seenAt > 260;
  });
  if (!hand.renderedPlacement?.fit || lostGrip) {
    hand.greenSince = null;
    return;
  }
  hand.greenSince ??= time;
  if (time-hand.greenSince >= 1000) {
    for (const grip of [...hand.grips]) release(grip);
  }
}

function animate(time) {
  const dt = Math.min(.035, (time - lastTime) / 1000 || .016);
  lastTime = time;
  siteAudio.setScene(levelIndex < 0 || atlas.open || loading ? "quiet" : complete ? "restored" : "restoring");
  if (!currentHold || !canPlay()) siteAudio.move(0);
  frame.classList.toggle("playing", canPlay());
  if (levelIndex >= 0) {
    updateVisibleHands(time);
    let state = null;
    if (canPlay() && currentHold) {
      const hand = currentHold;
      let point = cursor;
      if (cameraHold()) {
        point = displayedGripPoint(hand);
        cursor = {x:point.x, y:point.y};
        const angle = displayedGripAngle(hand);
        if (angle != null && hand.lastGripAngle != null) {
          const delta = ((angle-hand.lastGripAngle+540)%360)-180;
          hand.angle = ((hand.angle+delta+540)%360)-180;
        }
        hand.lastGripAngle = angle;
      }
      hand.visualAngle = hand.angle;
      positionCarry(hand, point, hand.visualAngle);
      state = placement(point, hand.visualAngle);
      // Average over successive input samples. A camera or mouse may publish
      // less often than the animation loop, even throughout a continuous drag.
      const previous = hand.lastSoundPose;
      if (!previous || time - previous.time >= 100) {
        if (previous) {
          const turn = Math.abs(((hand.visualAngle - previous.angle + 540) % 360) - 180);
          const distance = Math.hypot(point.x - previous.x, point.y - previous.y) + turn * .07;
          siteAudio.move(distance * 1000 / (time - previous.time));
        }
        hand.lastSoundPose = {x:point.x, y:point.y, angle:hand.visualAngle, time};
      }
      if (state.fit && !hand.alignmentChimed) {
        siteAudio.align();
        hand.alignmentChimed = true;
      }
      hand.renderedPlacement = state;
      carried.classList.toggle("fitted",state.fit);
      autoInstall(hand,time);
      if (!currentHold) state = null;
    }
    paintGuides(time, state);
    if (camera) {
      animatePhotoCrop(dt, time);
      const {x, y, w, h} = camera.crop;
      const targetSpread = camera.handFraming ? 0 : camera.grip === null ? 4 : 0.6;
      camera.spread += (targetSpread - camera.spread) * (motionReduced ? 1 : 1 - Math.exp(-14 * dt));
      arms.forEach(arm => {
        const left = arm.side === "left";
        const margin = camera.spread;
        const targetX = left ? x - margin : x + w + margin;
        const targetY = left ? y : y + h;
        drawArm(arm, size.w * targetX / 100, size.h * targetY / 100);
      });
    } else if (canPlay()) {
      if (motionReduced) handPoint = {...cursor};
      else {
        const gain = 1 - Math.exp(-dt / .026);
        handPoint.x += (cursor.x - handPoint.x) * gain;
        handPoint.y += (cursor.y - handPoint.y) * gain;
      }
      const spread = currentHold ? 10.6 : 7;
      const registered = currentHold && state?.target === currentHold.part;
      const [slotX, slotY, slotW, slotH] = registered ? currentHold.part.bounds : [0, 0, 0, 0];
      const centre = registered ? {x: slotX + slotW / 2, y: slotY + slotH / 2} : handPoint;
      const reach = registered ? Math.max(6, slotW / 2 + 1) : spread;
      for (let i = 0; i < arms.length; i++) {
        if (showCameraHands()) {
          const tracked = visibleHands.get(arms[i].side);
          if (tracked) drawArm(arms[i], size.w * tracked.x / 100, size.h * tracked.y / 100);
          else arms[i].node.style.opacity = "0";
          continue;
        }
        const x = clamp(centre.x + (i === 0 ? -reach : reach), 2, 98);
        drawArm(arms[i], size.w * x / 100, size.h * clamp(centre.y + 2, 4, 96) / 100);
      }
      if (currentHold && state) {
        const point = cameraHold() ? displayedGripPoint(currentHold) : cursor;
        const hint = currentHold.hint ??= {below:point.y<16, text:state.message, pending:null};
        if (point.y < 13) hint.below = true;
        if (point.y > 19) hint.below = false;
        const targetX = clamp(point.x,17,83);
        const targetY = point.y + (hint.below ? 11 : -7.5);
        const gain = 1-Math.exp(-dt/.12);
        hint.x = hint.x == null ? targetX : hint.x + (targetX-hint.x)*gain;
        hint.y = hint.y == null ? targetY : hint.y + (targetY-hint.y)*gain;
        position(prompt,hint);
        // Green and its matching text always reflect the current install verdict.
        if (state.fit || hint.wasFit || !trackingActive) hint.text = state.message;
        if (hint.pending !== state.message) { hint.pending = state.message; hint.since = time; }
        if (time-hint.since >= 120) hint.text = state.message;
        hint.wasFit = state.fit;
        if (prompt.textContent !== hint.text) prompt.textContent = hint.text;
        prompt.classList.add("visible");
        prompt.classList.toggle("fit", state.fit);
        prompt.classList.toggle("blocked", !!state.target && !state.fit);
      }
    } else {
      if (complete) arms.forEach(arm => { arm.node.style.opacity = "0"; });
    }
  }
  requestAnimationFrame(animate);
}

frame.addEventListener("contextmenu", event => event.preventDefault());
frame.addEventListener("pointermove", event => {
  if (!cameraHold() && canPlay()) {
    if (!currentHold && trackingActive && [...trackedHands.values()].some(hand => !hand.missing && performance.now() - hand.seenAt < 450)) return;
    mouseLeadUntil = performance.now() + 850;
    cameraHandsInUse = false;
    cursor = coordinate(event);
  }
});
frame.addEventListener("mousedown", event => {
  if (cameraHold() || !canPlay() || ![0, 2].includes(event.button)) return;
  event.preventDefault();
  cursor = coordinate(event);
  if (!currentHold) handPoint = {...cursor};
  lift(currentHold?.part || partAtTarget(event), event.button === 0 ? "left" : "right");
});
window.addEventListener("mouseup", event => {
  if (cameraHold() || !currentHold || ![0, 2].includes(event.button)) return;
  cursor = coordinate(event);
  release(event.button === 0 ? "left" : "right");
});
window.addEventListener("blur", () => {
  if (camera) releasePhotoGrip(camera.grip);
  if (currentHold) {
    resetCarry();
    setStatus(suggestedPart ? nextStep(suggestedPart) : LEVELS[levelIndex].task);
  }
});
frame.addEventListener("pointerdown", event => {
  if (cameraHold() || !["touch", "pen"].includes(event.pointerType) || !canPlay()) return;
  event.preventDefault();
  cursor = coordinate(event);
  handPoint = {...cursor};
  if (currentHold) release("touch");
  else lift(partAtTarget(event), "touch");
});
byId("rotate-left").onclick = () => rotate(-1);
byId("rotate-right").onclick = () => rotate(1);

document.addEventListener("keydown", event => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  if (camera) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeCamera();
    } else if ((event.key === " " && event.target !== byId("close-camera")) ||
               (event.key === "Enter" && event.target === shutter)) {
      event.preventDefault();
      if (!event.repeat) holdPhotoGrip("keyboard");
    }
    return;
  }
  if (complete && event.key.toLowerCase() === "c" && !event.repeat) {
    event.preventDefault();
    openCamera();
    return;
  }
  if (event.key === "Escape" && canPlay()) {
    event.preventDefault();
    openMenu();
    return;
  }
  if (!canPlay()) return;
  const key = event.key.toLowerCase();
  if (cameraHold() && key === " " && currentHold?.renderedPlacement?.fit) {
    event.preventDefault();
    if (!event.repeat) {
      for (const grip of [...currentHold.grips]) release(grip);
    }
    return;
  }
  if (!cameraHold() && (key === " " || key === "enter") && !event.repeat) {
    if (currentHold?.grips.has("keyboard")) {
      event.preventDefault();
      release("keyboard");
    } else if (!currentHold) {
      const part = partAtTarget(event);
      if (!part) return;
      event.preventDefault();
      cursor = {...part.home};
      handPoint = {...cursor};
      lift(part, "keyboard");
      frame.focus({preventScroll: true});
    }
    return;
  }
  if (key === "g") examining = true;
  if (!currentHold) return;
  if (key === "q" || key === "e") {
    event.preventDefault();
    rotate(key === "q" ? -1 : 1);
  }
  if (currentHold.grips.has("keyboard")) {
    const directions = {arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1]};
    if (directions[key]) {
      event.preventDefault();
      const [x, y] = directions[key];
      const step = event.shiftKey ? 4 : 1.7;
      cursor = {x: clamp(cursor.x + x * step, 0, 100), y: clamp(cursor.y + y * step, 0, 100)};
    }
  }
});
document.addEventListener("keyup", event => {
  if (camera && (event.key === " " || event.key === "Enter")) releasePhotoGrip("keyboard");
  if (event.key.toLowerCase() === "g") examining = false;
});

function openMenu() {
  if (loading || levelIndex < 0 || menu.open || atlas.open || snapshot.open || camera) return;
  resetCarry();
  byId("paused-site").textContent = LEVELS[levelIndex].name;
  byId("restart").textContent = "Restart site";
  menu.showModal();
}

function openAtlas() {
  if (loading || atlas.open) return;
  resetCarry();
  if (menu.open) menu.close();
  closeCamera(false);
  if (snapshot.open) snapshot.close();
  atlas.showModal();
}

function clearPhoto() {
  if (photoURL) URL.revokeObjectURL(photoURL);
  photoURL = null;
  if (printURL) URL.revokeObjectURL(printURL);
  printURL = null;
  byId("download-original").removeAttribute("href");
  byId("snapshot-image").removeAttribute("src");
  byId("download").removeAttribute("href");
}

function paintCrop(crop) {
  position(photoFrame, crop);
  photoFrame.style.width = crop.w + "%";
  photoFrame.style.height = crop.h + "%";
}

function photoHint() {
  return trackingActive ? "Left ↖  ·  Right ↘  ·  Pinch for 2s" : "Hold shutter or Space";
}

function resetPhotoHands(keepLastFrame = false) {
  if (!camera) return;
  releasePhotoGrip("hands");
  camera.target = null;
  camera.armed = false;
  if (!keepLastFrame) {
    camera.handFraming = false;
    camera.lastSample = null;
  }
}

// function trackPhotoHands(left, right, now) {
//   if (!camera || camera.capturing) return;
//   // Cancel the shutter immediately while preserving the visible composition on a dropout.
//   if (!left || !right) { resetPhotoHands(true); return; }
//   if (camera.lastSample != null && now - camera.lastSample > 400) resetPhotoHands();
//   camera.lastSample = now;
//   const closed = left.pinched && right.pinched;
//   if (!closed || left.openSince != null || right.openSince != null) releasePhotoGrip("hands");
//   if (camera.grip === "hands") {
//     const elapsed = now - camera.lockedAt;
//     if (elapsed >= 2000) capturePhoto(camera);
//     else countdown.textContent = String(Math.ceil((2000 - elapsed) / 1000));
//     return;
//   }
//   if (camera.grip !== null) return;
//   // Freeze the visible rectangle at pinch onset, before closing fingers moves the tips.
//   if (closed && camera.armed && left.openSince == null && right.openSince == null) {
//     camera.armed = false;
//     camera.lockedAt = now;
//     holdPhotoGrip("hands");
//     return;
//   }
//   const rect = frame.getBoundingClientRect();
//   const frameX = x => clamp(x * innerWidth, rect.left, rect.right);
//   const frameY = y => clamp(y * innerHeight, rect.top, rect.bottom);
//   const width = frameX(right.pointerX) - frameX(left.pointerX);
//   const height = frameY(right.pointerY) - frameY(left.pointerY);
//   if (width < 24 || height < 24) {
//     camera.armed = false;
//     camera.target = null;
//     return;
//   }
//   if (!closed) camera.armed = true;
//   camera.target = {left:left.fingertip, right:right.fingertip, rect};
//   camera.handFraming = true;
// }

// Annie
function trackPhotoHands(left, right, now) {
  if (!camera || camera.capturing) return;
  if (!left || !right) {
    // 倒數鎖定後若只剩不到 0.6 秒，不因短暫漏偵測而取消
    if (camera.grip === "hands" && now - camera.lockedAt > 1400) return;
    resetPhotoHands(true);
    return;
  }
  if (camera.lastSample != null && now - camera.lastSample > 400 && camera.grip !== "hands") {
    resetPhotoHands();
  }
  camera.lastSample = now;
  const closed = left.pinched && right.pinched;

  // 倒數鎖定中：只有雙手都明顯張開時才取消，避免倒數完瞬間微動就失敗
  if (camera.grip === "hands") {
    if (!left.pinched && !right.pinched && now - camera.lockedAt < 1600) {
      releasePhotoGrip("hands");
    }
    return;
  }

  if (camera.grip !== null) return;
  if (closed && camera.armed && left.openSince == null && right.openSince == null) {
    camera.armed = false;
    camera.lockedAt = now;
    holdPhotoGrip("hands");
    return;
  }
  const rect = frame.getBoundingClientRect();
  const frameX = x => clamp(x * innerWidth, rect.left, rect.right);
  const frameY = y => clamp(y * innerHeight, rect.top, rect.bottom);
  const width = frameX(right.pointerX) - frameX(left.pointerX);
  const height = frameY(right.pointerY) - frameY(left.pointerY);
  if (width < 24 || height < 24) {
    camera.armed = false;
    camera.target = null;
    return;
  }
  if (!closed) camera.armed = true;
  camera.target = {left: left.fingertip, right: right.fingertip, rect};
  camera.handFraming = true;
}

function holdPhotoGrip(grip) {
  if (!camera || camera.grip !== null || camera.capturing) return;
  const shot = camera;
  shot.grip = grip;
  let remaining = grip === "hands" ? 2 : 3;
  photoFrame.classList.add("framed");
  photoControls.classList.add("holding");
  countdown.hidden = false;
  shutter.setAttribute("aria-label", "Keep holding to capture");

  const tick = () => {
    if (camera !== shot || shot.grip === null) return;
    if (remaining === 0) {
      capturePhoto(shot);
      return;
    }
    countdown.textContent = String(remaining);
    byId("camera-status").textContent = grip === "hands" ? "Frame locked" : "Release to cancel";
    tone(440, .017, .15);
    remaining -= 1;
    shot.timer = setTimeout(tick, 1000);
  };
  tick();
}

function animatePhotoCrop(dt, now) {
  if (camera.lastSample != null && now-camera.lastSample > 400) resetPhotoHands();
  if (!camera.target || camera.grip !== null || camera.capturing) return;
  const {crop, target} = camera;
  const a = displayedHandPoint(target.left, now), b = displayedHandPoint(target.right, now);
  const {rect} = target;
  const x = norm => clamp(norm * innerWidth - rect.left, 0, rect.width);
  const y = norm => clamp(norm * innerHeight - rect.top, 0, rect.height);
  if (x(b.x)-x(a.x)<24 || y(b.y)-y(a.y)<24) return;
  const gain = 1 - Math.exp(-dt / .018);
  const follow = (current, desired) => current + (desired-current)*gain;
  const right = follow(crop.x + crop.w, x(b.x)*100/rect.width);
  const bottom = follow(crop.y + crop.h, y(b.y)*100/rect.height);
  crop.x = follow(crop.x, x(a.x)*100/rect.width);
  crop.y = follow(crop.y, y(a.y)*100/rect.height);
  crop.w = right - crop.x;
  crop.h = bottom - crop.y;
  paintCrop(camera.crop);
}

function openCamera() {
  if (!complete || loading || camera || menu.open || atlas.open || snapshot.open) return;
  clearPhoto();
  const crop = {x: 10, y: levelIndex === 0 ? 1.2 : 4.8, w: 80, h: 80};
  camera = {crop, spread: 4, grip: null, timer: null, capturing: false};
  paintCrop(crop);
  photoFrame.hidden = false;
  photoControls.hidden = false;
  completion.hidden = true;
  byId("hud").hidden = true;
  byId("photo-flash").classList.remove("shutter");
  byId("camera-status").textContent = photoHint();
  shutter.focus({preventScroll: true});
}

function closeCamera(restoreControls = true) {
  if (!camera) return;
  clearTimeout(camera.timer);
  camera = null;
  photoFrame.hidden = true;
  photoFrame.classList.remove("framed");
  countdown.hidden = true;
  photoControls.classList.remove("holding");
  photoControls.hidden = true;
  shutter.setAttribute("aria-label","Hold to take a photo");
  if (restoreControls) {
    byId("hud").hidden = false;
    completion.hidden = false;
    byId("take-photo").focus({preventScroll: true});
  }
}

// function holdPhotoGrip(grip) {
//   if (!camera || camera.grip !== null || camera.capturing) return;
//   const shot = camera;
//   shot.grip = grip;
//   let remaining = 3;
//   photoFrame.classList.add("framed");
//   photoControls.classList.add("holding");
//   countdown.hidden = false;
//   shutter.setAttribute("aria-label","Keep holding to capture");
//   if (grip === "hands") {
//     countdown.textContent = "2";
//     byId("camera-status").textContent = "Frame locked";
//     return;
//   }
//   const tick = () => {
//     if (camera !== shot || shot.grip === null) return;
//     if (remaining === 0) {
//       capturePhoto(shot);
//       return;
//     }
//     countdown.textContent = String(remaining);
//     byId("camera-status").textContent = "Release to cancel";
//     tone(440, .017, .15);
//     remaining -= 1;
//     shot.timer = setTimeout(tick, 1000);
//   };
//   tick();
// }

function releasePhotoGrip(grip) {
  if (!camera || camera.capturing || grip === null || camera.grip !== grip) return;
  clearTimeout(camera.timer);
  camera.grip = null;
  camera.timer = null;
  photoFrame.classList.remove("framed");
  photoControls.classList.remove("holding");
  countdown.hidden = true;
  shutter.setAttribute("aria-label","Hold to take a photo");
  byId("camera-status").textContent = photoHint();
}

function capturePhoto(shot) {
  shot.capturing = true;
  countdown.hidden = true;
  shutter.setAttribute("aria-label","Capturing");
  byId("camera-status").textContent = "Capturing…";
  byId("photo-flash").classList.add("shutter");
  tone(675, .04, .18, "triangle");
  const width = landscape.naturalWidth;
  const height = landscape.naturalHeight;
  const {x, y, w, h} = shot.crop;
  const left = Math.round(x / 100 * width);
  const top = Math.round(y / 100 * height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w / 100 * width);
  canvas.height = Math.round(h / 100 * height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(landscape, -left, -top);
  for (const part of parts) {
    if (!part.placed) continue;
    const [px, py, pw, ph] = part.bounds;
    ctx.drawImage(part.patch, Math.round(px / 100 * width) - left, Math.round(py / 100 * height) - top,
                  Math.round(pw / 100 * width), Math.round(ph / 100 * height));
  }
  ctx.drawImage(fieldJournal.overlay, -left, -top, width, height);
  const fail = () => {
    if (camera !== shot) return;
    shot.capturing = false;
    releasePhotoGrip(shot.grip);
    byId("photo-flash").classList.remove("shutter");
    byId("camera-status").textContent = "The photo couldn’t be captured. Hold to try again.";
  };
  try {
    const spec = LEVELS[levelIndex];
    const sheet = composeInstantPrint(canvas, spec);
    const png = source => new Promise((resolve, reject) => {
      source.toBlob(blob => blob ? resolve(blob) : reject(new Error("Empty photo")), "image/png");
    });
    Promise.all([png(canvas), png(sheet)]).then(([original, printed]) => {
      if (camera !== shot) return;
      photoURL = URL.createObjectURL(original);
      printURL = URL.createObjectURL(printed);
      byId("snapshot-image").src = photoURL;
      byId("photo-caption").textContent = spec.name + " · " + spec.place;
      byId("download-original").href = photoURL;
      byId("download-original").download = "Time Restorer - " + spec.name + ".png";
      byId("download").href = printURL;
      byId("download").download = "Time Restorer - " + spec.name + " - print.png";
      // shot.timer = setTimeout(() => {
      //   if (camera !== shot) return;
      //   closeCamera();

      //   // Annie
      //   albumPageIndex = 0;
      //   albumStoryRead = false;
      //   renderAlbumPage();
      //   snapshot.showModal();
      //   byId("download").focus({preventScroll: true});
      // }, motionReduced ? 0 : 280);
      // Annie
      shot.timer = setTimeout(() => {
        if (camera !== shot) return;
        closeCamera();
        albumPageIndex = 0;
        albumStoryRead = false;
        renderAlbumPage();
        snapshot.showModal();
        snapshot.focus({preventScroll: true});
      }, motionReduced ? 0 : 280);
    }).catch(fail);
  } catch {
    fail();
  }
}

const clearedSites = new Set();
try {
  const saved = JSON.parse(localStorage.getItem("timeRestorer.expedition"));
  if (Array.isArray(saved)) for (const name of saved) {
    if (LEVELS.some(site => site.name === name)) clearedSites.add(name);
  }
} catch {}

function nextDestination(from = -1) {
  for (let step = 1; step <= LEVELS.length; step++) {
    const index = (from + step) % LEVELS.length;
    if (!clearedSites.has(LEVELS[index].name)) return index;
  }
  return -1;
}

function updateExpedition() {
  const count = clearedSites.size;
  const percent = Math.round(100 * count / LEVELS.length) + "%";
  byId("journey-percent").textContent = percent;
  const progress = percent + " · " + count + " / " + LEVELS.length + " sites restored";
  for (const node of document.querySelectorAll(".expedition-progress")) node.textContent = progress;
  const next = nextDestination();
  byId("begin").textContent = next < 0 ? "Revisit Stonehenge" : count ? "Continue to " + LEVELS[next].name : "Begin at Stonehenge";
  byId("launch-label").textContent = next < 0 ? "Revisit" : count ? "Continue" : "Begin";
  const destination = LEVELS[Math.max(0, next)];
  byId("arrival-site").textContent = destination.name;
  arrival.style.setProperty("--arrival-scene", 'url("' + asset(destination.scene) + '")');
  byId("journey-meter").value = count;
  byId("journey-meter").setAttribute("aria-valuetext", progress);
}

function advanceSite() {
  const next = nextDestination(levelIndex);
  if (next >= 0) start(next);
  else openAtlas();
}

// The atlas tiles tip toward the pointer. The playable landscape stays fixed.
const tiltAtlas = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
function addAtlasRelief(button) {
  button.addEventListener("pointermove", event => {
    if (!tiltAtlas.matches || event.pointerType !== "mouse") return;
    const box = button.getBoundingClientRect();
    const across = clamp((event.clientX-box.left)/box.width,0,1);
    const down = clamp((event.clientY-box.top)/box.height,0,1);
    button.style.setProperty("--pitch", (0.5-down)*5 + "deg");
    button.style.setProperty("--yaw", (across-0.5)*6 + "deg");
    button.style.setProperty("--glint-x", across*100 + "%");
    button.style.setProperty("--glint-y", down*100 + "%");
  });
  button.addEventListener("pointerleave", () => {
    for (const name of ["--pitch","--yaw","--glint-x","--glint-y"]) button.style.removeProperty(name);
  });
}

function makeAtlas() {
  const grid = byId("site-grid");
  LEVELS.forEach((site, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "site-card";
    addAtlasRelief(button);
    const img = new Image();
    img.src = asset(site.thumb);
    img.alt = "";
    const caption = document.createElement("span");
    caption.className = "caption";
    const name = document.createElement("strong");
    name.textContent = site.name;
    const place = document.createElement("small");
    place.textContent = site.place;
    caption.append(name, place);
    const marker = document.createElement("span");
    marker.className = "completed";
    marker.dataset.icon = "check";
    marker.setAttribute("aria-label", "Restored");
    marker.hidden = !clearedSites.has(site.name);
    button.append(img, caption, marker);
    button.onclick = () => start(index);
    grid.append(button);
    const entry = document.createElement("figure");
    const thumbnail = img.cloneNode();
    const label = document.createElement("figcaption");
    label.textContent = site.name;
    entry.append(thumbnail, label);
    byId("album-sites").append(entry);
  });
}

const continueExpedition = () => start(Math.max(0, nextDestination()));
byId("begin").onclick = continueExpedition;
byId("launch").onclick = () => {
  arrival.close();
  if (nextDestination() < 0) openAtlas();
  else continueExpedition();
};
byId("browse").onclick = () => { arrival.close(); openAtlas(); };
arrival.addEventListener("cancel", event => event.preventDefault());
byId("site-button").onclick = openAtlas;
byId("choose-site").onclick = openAtlas;
function closeAtlas() {
  atlas.close();
  if (levelIndex < 0) arrival.showModal();
}
byId("atlas-close").onclick = closeAtlas;
byId("pause").onclick = openMenu;
byId("resume").onclick = () => {
  menu.close();
  if (!complete) setStatus(suggestedPart ? nextStep(suggestedPart) : LEVELS[levelIndex].task);
  frame.focus({preventScroll: true});
};
byId("restart").onclick = () => {
  const button = byId("restart");
  if (button.textContent === "Confirm restart") start(levelIndex);
  else button.textContent = "Confirm restart";
};
byId("fullscreen").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
byId("take-photo").onclick = openCamera;
byId("close-camera").onclick = () => closeCamera();
byId("next-site").onclick = advanceSite;
byId("snapshot-next-site").onclick = advanceSite;
byId("snapshot-close").onclick = () => snapshot.close();
byId("retake-photo").onclick = () => {
  snapshot.close();
  openCamera();
};
shutter.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !camera || camera.grip !== null || camera.capturing) return;
  event.preventDefault();
  shutter.setPointerCapture(event.pointerId);
  holdPhotoGrip(event.pointerId);
});
for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
  shutter.addEventListener(event, change => releasePhotoGrip(change.pointerId));
}
atlas.addEventListener("cancel", event => {
  if (levelIndex < 0) { event.preventDefault(); closeAtlas(); }
});
document.addEventListener("fullscreenchange", () => {
  byId("fullscreen").setAttribute("aria-label", document.fullscreenElement ? "Exit full screen" : "Full screen");
});
byId("fullscreen").hidden = !document.documentElement.requestFullscreen;
new ResizeObserver(refreshDimensions).observe(frame);
makeAtlas();
landscape.src = asset(LEVELS[0].scene);
byId("backdrop").style.backgroundImage = 'url("' + landscape.src + '")';
for (const arm of arms) {
  arm.node.src = asset("assets/arm-" + arm.side + ".webp");
  bitmap("assets/arm-" + arm.side + "-closed.webp").catch(() => {});
}
refreshDimensions();
updateExpedition();
arrival.showModal();
requestAnimationFrame(animate);

// Annie
// === 雙頁歷史相簿分頁邏輯 ===
const STORY_PAGES = {
  "Stonehenge": [
    "Stonehenge is a prehistoric monument in the United Kingdom, built around 4,500 years ago. Its exact purpose remains a mystery.",
    "The knob on each upright is a tenon. It fits into a socket beneath the lintel, keeping the horizontal stone from slipping sideways.",
    "Aligned with the movements of the sun, Stonehenge still gathers visitors every summer and winter solstice."
  ],
  "Great Wall": [
    "Along the ridgeline of northern China, the Great Wall rises above the passage to guard the ancient frontier.",
    "Each horizontal row is a course of masonry. The row you set carries the weight of the one above it down into the rampart.",
    "The coping stones along the top shield the masonry below from wind and rain across the centuries."
  ],
  "Giza Pyramid": [
    "The Great Pyramid of Giza was built over 4,500 years ago, its stepped core once hidden behind a smooth limestone face.",
    "The face of each casing stone is bevelled. When neighbouring faces meet, they form a continuous gleaming slope up the pyramid.",
    "Precision cutting allowed thousands of massive blocks to align seamlessly under the Egyptian desert sun."
  ],
  "Chichén Itzá": [
    "At El Castillo in Mexico, broad stairways cross the nine stepped terraces of the Maya temple up to the summit.",
    "Each restored tread lines up with the stonework on either side, continuing the climb across the face of the pyramid.",
    "During the equinoxes, sunlight casts a shadow along the balustrade that resembles a descending feathered serpent."
  ],
  "Parthenon": [
    "Crowning the Acropolis of Athens, the Parthenon frames a triangular pediment space high above its Doric columns.",
    "A sturdy low plinth supported marble sculptures that filled the triangular space beneath the sloping roof.",
    "Subtle optical curves in its columns and steps make the entire temple appear balanced to the human eye."
  ],
  "Colosseum": [
    "Rows of arches open through the outer walls of Rome's great amphitheatre, completed in 80 CE.",
    "The sloping sides of each wedge-shaped voussoir press against its neighbours, carrying the load around the curve to the piers.",
    "Setting the central keystone closes the ring at the crown and locks the archway into self-supporting tension."
  ],
  "Machu Picchu": [
    "High in the Andes Mountains of Peru, Inca builders fitted courses of andesite stone directly into the mountainside.",
    "Neighbouring stones share carved notches and irregular joints, locking together tightly without any mortar.",
    "This interlocking stonework allows the terrace walls to flex and settle safely during mountain earthquakes."
  ],
  "Angkor Wat": [
    "At Angkor Wat in Cambodia, intricately carved sandstone lintels frame the passages into the temple galleries.",
    "Reconnecting these three segments restores the continuous lotus vine relief watching over the doorway.",
    "Built in the twelfth century, the temple remains the largest religious monument in the world."
  ]
};

// let albumPageIndex = 0;

// function renderAlbumPage() {
//   const spec = LEVELS[levelIndex];
//   const pages = STORY_PAGES[spec.name] || [spec.record];
//   byId("album-place").textContent = spec.place;
//   byId("album-story-title").textContent = "The Story of " + spec.name;
//   byId("album-story-body").textContent = pages[albumPageIndex] || "";
//   byId("album-page-num").textContent = (albumPageIndex + 1) + " / " + pages.length;
//   byId("album-prev").disabled = albumPageIndex === 0;
//   byId("album-next").disabled = albumPageIndex >= pages.length - 1;
// }

// Annie

let albumPageIndex = 0;
let albumStoryRead = false;

// function renderAlbumPage() {
//   const spec = LEVELS[levelIndex];
//   const pages = STORY_PAGES[spec.name] || [spec.record];
//   byId("album-place").textContent = spec.place;
//   byId("album-story-title").textContent = "The Story of " + spec.name;
//   byId("album-story-body").textContent = pages[albumPageIndex] || "";
//   byId("album-page-num").textContent = (albumPageIndex + 1) + " / " + pages.length;
//   byId("album-prev").disabled = albumPageIndex === 0;
//   byId("album-next").disabled = albumPageIndex >= pages.length - 1;

//   if (albumPageIndex >= pages.length - 1) {
//     albumStoryRead = true;
//   }
//   const footer = byId("album-footer-actions");
//   if (footer) footer.hidden = !albumStoryRead;
// }

function renderAlbumPage() {
  const spec = LEVELS[levelIndex];
  const pages = STORY_PAGES[spec.name] || [spec.record];
  byId("album-place").textContent = spec.place;
  byId("album-story-title").textContent = "The Story of " + spec.name;
  byId("album-story-body").textContent = pages[albumPageIndex] || "";
  byId("album-page-num").textContent = (albumPageIndex + 1) + " / " + pages.length;
  byId("album-prev").disabled = albumPageIndex === 0;
  byId("album-next").disabled = albumPageIndex >= pages.length - 1;

  if (albumPageIndex >= pages.length - 1) {
    albumStoryRead = true;
  }

  const footer = byId("album-footer-actions") || document.querySelector(".album-footer-actions");
  if (footer) {
    footer.hidden = !albumStoryRead;
    footer.style.display = albumStoryRead ? "flex" : "none";
  }
}

byId("album-prev").onclick = () => {
  if (albumPageIndex > 0) {
    albumPageIndex -= 1;
    renderAlbumPage();
  }
};

byId("album-next").onclick = () => {
  const pages = STORY_PAGES[LEVELS[levelIndex].name] || [];
  if (albumPageIndex < pages.length - 1) {
    albumPageIndex += 1;
    renderAlbumPage();
  }
};

byId("album-return-map").onclick = () => {
  snapshot.close();
  openAtlas();
};