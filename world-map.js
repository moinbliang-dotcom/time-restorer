// Interactive 3D world map for the site atlas.
// Drag to turn the globe, scroll or pinch to zoom, and choose a site (stage) to travel to.
// Reads the shared game state (LEVELS, clearedSites, levelIndex, start, nextDestination) from game.js.
const worldMap = (() => {
  const COORDS = {
    "Stonehenge": [51.1789, -1.8262],
    "Great Wall": [40.4319, 116.5704],
    "Giza Pyramid": [29.9792, 31.1342],
    "Chichén Itzá": [20.6843, -88.5678],
    "Parthenon": [37.9715, 23.7267],
    "Colosseum": [41.8902, 12.4922],
    "Machu Picchu": [-13.1631, -72.5450],
    "Angkor Wat": [13.4125, 103.8670],
  };
  const TAU = Math.PI * 2;
  const rad = degrees => degrees * Math.PI / 180;
  const wrap = angle => ((angle + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const clampTo = (value, min, max) => Math.max(min, Math.min(max, value));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stage = document.getElementById("world-stage");
  const canvas = document.getElementById("world-globe");
  let ctx = canvas.getContext("2d");
  const pinLayer = document.getElementById("world-pins");
  const card = document.getElementById("world-card");
  const grid = document.getElementById("site-grid");

  // Unit vectors with longitude 0 facing the viewer.
  const toVector = (lat, lon) => {
    const phi = rad(lat), lambda = rad(lon);
    return [Math.cos(phi) * Math.sin(lambda), Math.sin(phi), Math.cos(phi) * Math.cos(lambda)];
  };
  const land = (() => {
    const bytes = Uint8Array.from(atob(WORLD_LAND), c => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const count = bytes.length / 4;
    const points = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const v = toVector(view.getInt16(i * 4, true) / 100, view.getInt16(i * 4 + 2, true) / 100);
      points.set(v, i * 3);
    }
    return points;
  })();

  const sites = LEVELS.map((level, index) => {
    const [lat, lon] = COORDS[level.name] || [0, 0];
    return {index, level, lat, lon, vector: toVector(lat, lon), pin: null, screen: null};
  });

  // Stars are fixed to the backdrop, not to the globe.
  const stars = (() => {
    let seed = 41;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return Array.from({length: 140}, () => ({x: random(), y: random(), r: .3 + random() * 1.1, a: .15 + random() * .45}));
  })();

  const view = {yaw: rad(10), pitch: rad(28), zoom: 1};
  let target = null;
  let spin = {yaw: 0, pitch: 0};
  let selected = -1;
  let dragging = null;
  const pointers = new Map();
  let idleSince = 0;
  let size = {w: 0, h: 0, dpr: 1};
  let wasOpen = false;
  let flying = false;
  const flightDialog = document.getElementById("flight-transition");
  flightDialog.addEventListener("cancel", event => event.preventDefault());

  function rotate(v) {
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const x1 = v[0] * cy + v[2] * sy;
    const z1 = -v[0] * sy + v[2] * cy;
    return [x1, v[1] * cp - z1 * sp, v[1] * sp + z1 * cp];
  }

  function layout() {
    const box = stage.getBoundingClientRect();
    size.dpr = Math.min(2, devicePixelRatio || 1);
    size.w = box.width;
    size.h = box.height;
    canvas.width = Math.round(box.width * size.dpr);
    canvas.height = Math.round(box.height * size.dpr);
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  }

  const globe = () => ({cx: size.w / 2, cy: size.h * .5, r: Math.min(size.w, size.h) * .4 * view.zoom});

  function project(v, g, lift = 1) {
    const [x, y, z] = rotate(v);
    return {x: g.cx + x * g.r * lift, y: g.cy - y * g.r * lift, z, front: z > 0 || (z > -.2 && (x * x + y * y) * lift * lift > 1)};
  }

  function slerp(a, b, t) {
    const dot = clampTo(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
    const omega = Math.acos(dot);
    if (omega < 1e-4) return a;
    const s = Math.sin(omega);
    const wa = Math.sin((1 - t) * omega) / s, wb = Math.sin(t * omega) / s;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
  }

  function draw(time, isFlight = false) {
    const g = globe();
    ctx.clearRect(0, 0, size.w, size.h);
    for (const star of stars) {
      ctx.fillStyle = "rgba(255,244,214," + (star.a * (reduced ? 1 : .75 + .25 * Math.sin(time / 900 + star.x * 40))).toFixed(3) + ")";
      ctx.fillRect(star.x * size.w, star.y * size.h, star.r, star.r);
    }
    // Atmosphere
    const halo = ctx.createRadialGradient(g.cx, g.cy, g.r * .96, g.cx, g.cy, g.r * 1.22);
    halo.addColorStop(0, "rgba(246,214,150,.30)");
    halo.addColorStop(.35, "rgba(214,190,130,.10)");
    halo.addColorStop(1, "rgba(214,190,130,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(g.cx, g.cy, g.r * 1.22, 0, TAU); ctx.fill();
    // Ocean
    const sea = ctx.createRadialGradient(g.cx - g.r * .38, g.cy - g.r * .42, g.r * .05, g.cx, g.cy, g.r * 1.05);
    sea.addColorStop(0, "#3a5a4a");
    sea.addColorStop(.45, "#1d3229");
    sea.addColorStop(1, "#0b1510");
    ctx.fillStyle = sea;
    ctx.beginPath(); ctx.arc(g.cx, g.cy, g.r, 0, TAU); ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(g.cx, g.cy, g.r, 0, TAU); ctx.clip();
    drawGraticule(g);
    drawLand(g);
    // Night side toward the lower right.
    const shade = ctx.createLinearGradient(g.cx - g.r * .6, g.cy - g.r * .7, g.cx + g.r, g.cy + g.r);
    shade.addColorStop(0, "rgba(6,12,9,0)");
    shade.addColorStop(.55, "rgba(6,12,9,.12)");
    shade.addColorStop(1, "rgba(6,12,9,.62)");
    ctx.fillStyle = shade;
    ctx.fillRect(g.cx - g.r, g.cy - g.r, g.r * 2, g.r * 2);
    ctx.restore();

    ctx.strokeStyle = "rgba(255,236,190,.22)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(g.cx, g.cy, g.r, 0, TAU); ctx.stroke();

    if (!isFlight) {
      drawRoutes(g, time);
      drawSites(g, time);
    }
  }

  function drawGraticule(g) {
    ctx.strokeStyle = "rgba(240,226,190,.07)";
    ctx.lineWidth = 1;
    const trace = points => {
      let open = false;
      ctx.beginPath();
      for (const v of points) {
        const p = project(v, g);
        if (p.z > 0) { open ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); open = true; }
        else open = false;
      }
      ctx.stroke();
    };
    for (let lon = -180; lon < 180; lon += 30) {
      const line = [];
      for (let lat = -80; lat <= 80; lat += 5) line.push(toVector(lat, lon));
      trace(line);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const line = [];
      for (let lon = -180; lon <= 180; lon += 5) line.push(toVector(lat, lon));
      trace(line);
    }
  }

  function drawLand(g) {
    // Dots are grouped by brightness so the whole continent layer fills in a few draw calls.
    const buckets = Array.from({length: 7}, () => new Path2D());
    const light = [-.45, .55, .7];
    const dot = Math.max(1.1, g.r * .0074);
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    for (let i = 0; i < land.length; i += 3) {
      const x0 = land[i], y0 = land[i + 1], z0 = land[i + 2];
      const x = x0 * cy + z0 * sy;
      const z1 = -x0 * sy + z0 * cy;
      const z = y0 * sp + z1 * cp;
      if (z <= .02) continue;
      const y = y0 * cp - z1 * sp;
      const lit = .3 + .7 * Math.max(0, x * light[0] + y * light[1] + z * light[2]);
      const level = Math.min(6, Math.floor(lit * Math.min(1, z * 3) * 7));
      const s = dot * (.55 + .45 * z);
      buckets[level].rect(g.cx + x * g.r - s / 2, g.cy - y * g.r - s / 2, s, s);
    }
    buckets.forEach((path, level) => {
      ctx.fillStyle = "rgba(244,230,196," + (.14 + level * .13).toFixed(2) + ")";
      ctx.fill(path);
    });
  }

  function cleared(index) {
    return clearedSites.has(LEVELS[index].name);
  }

  function drawRoutes(g, time, flightLeg = -1) {
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i + 1 < sites.length; i++) {
      const a = sites[i].vector, b = sites[i + 1].vector;
      const done = cleared(i) && cleared(i + 1);
      const toNext = cleared(i) && !cleared(i + 1);
      const inFlight = flightLeg >= 0;
      const angle = Math.acos(clampTo(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
      const steps = Math.max(12, Math.round(angle * 40));
      ctx.beginPath();
      let open = false;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const p = project(slerp(a, b, t), g, 1 + Math.sin(Math.PI * t) * Math.min(.07, angle * .045));
        if (p.front) { open ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); open = true; }
        else open = false;
      }
      ctx.setLineDash(done ? [] : [3, 6]);
      ctx.lineDashOffset = toNext && !reduced ? -time / 50 : 0;
      ctx.strokeStyle = inFlight ? "rgba(236,230,210,.22)" : done ? "rgba(240,207,148,.85)" : toNext ? "rgba(240,207,148,.6)" : "rgba(236,230,210,.22)";
      ctx.lineWidth = done ? 1.8 : 1.3;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSites(g, time) {
    const next = nextDestination();
    for (const site of sites) {
      const p = project(site.vector, g);
      site.screen = p;
      const pin = site.pin;
      pin.style.transform = "translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px)";
      pin.classList.toggle("back", p.z < .05);
      pin.classList.toggle("restored", cleared(site.index));
      pin.classList.toggle("next", site.index === next);
      if (p.z < .05) continue;
      // A soft glow on the surface beneath each pin.
      const restored = cleared(site.index);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 22);
      const pulse = reduced ? 1 : .8 + .2 * Math.sin(time / 420 + site.index);
      glow.addColorStop(0, restored ? "rgba(255,206,120," + (.55 * pulse).toFixed(2) + ")" : "rgba(230,230,215,.18)");
      glow.addColorStop(1, "rgba(255,206,120,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(p.x, p.y, 22, 0, TAU); ctx.fill();
    }
  }

  function makePins() {
    for (const site of sites) {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "world-pin";
      pin.setAttribute("aria-pressed", "false");
      const dot = document.createElement("span");
      dot.className = "pin-dot";
      const label = document.createElement("span");
      label.className = "pin-label";
      const number = document.createElement("small");
      number.textContent = String(site.index + 1).padStart(2, "0");
      label.append(number, document.createTextNode(site.level.name));
      pin.append(dot, label);
      pin.addEventListener("click", () => {
        if (selected === site.index) travel(site.index);
        else select(site.index);
      });
      pin.addEventListener("focus", () => { if (selected !== site.index) select(site.index); });
      pinLayer.append(pin);
      site.pin = pin;
    }
  }

  function formatCoords(lat, lon) {
    return Math.abs(lat).toFixed(2) + "° " + (lat >= 0 ? "N" : "S") + "  ·  " +
      Math.abs(lon).toFixed(2) + "° " + (lon >= 0 ? "E" : "W");
  }

  function renderCard(index) {
    const site = sites[index];
    const level = site.level;
    const restored = cleared(index);
    const isNext = index === nextDestination();
    card.querySelector("img").src = asset(level.thumb);
    card.querySelector("img").alt = level.name;
    card.querySelector(".world-stage-no").textContent = "Stage " + (index + 1) + " of " + LEVELS.length;
    card.querySelector("h3").textContent = level.name;
    card.querySelector(".world-place").textContent = level.place;
    card.querySelector(".world-coords").textContent = formatCoords(site.lat, site.lon);
    card.querySelector(".world-task").textContent = level.task;
    const status = card.querySelector(".world-status");
    status.textContent = restored ? "Restored" : isNext ? "Next on the expedition" : "Awaiting restoration";
    status.dataset.state = restored ? "restored" : isNext ? "next" : "waiting";
    card.querySelector(".world-pieces").textContent = level.parts.length + " missing pieces";
    document.getElementById("world-travel-label").textContent = restored ? "Revisit " + level.name : "Travel to " + level.name;
    card.classList.remove("swap");
    void card.offsetWidth;
    card.classList.add("swap");
  }

  function select(index, fly = true) {
    selected = index;
    sites.forEach(site => site.pin.setAttribute("aria-pressed", String(site.index === index)));
    [...grid.children].forEach((row, i) => {
      if (i === index) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    });
    // Keep the chosen row in view inside the side panel without scrolling the whole dialog.
    const panel = grid.closest(".atlas-sites");
    const row = grid.children[index];
    if (row && panel.scrollHeight > panel.clientHeight + 4 && getComputedStyle(panel).overflowY !== "visible") {
      const top = row.offsetTop - panel.offsetTop, bottom = top + row.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top - 8;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight + 8;
    }
    renderCard(index);
    if (fly) {
      const site = sites[index];
      target = {
        yaw: view.yaw + wrap(-rad(site.lon) - view.yaw),
        pitch: clampTo(rad(site.lat) * .9, -1.1, 1.1),
        zoom: Math.max(view.zoom, 1.12),
      };
      spin = {yaw: 0, pitch: 0};
      if (reduced) { Object.assign(view, target); target = null; }
    }
  }

  function travel(index) {
    if (loading) return;
    start(index);
  }

  async function fly(fromIndex, toIndex, loadDestination) {
    if (flying) return;
    flying = true;
    const savedView = {...view};
    const flightCanvas = document.getElementById("flight-globe");
    const flightContext = flightCanvas.getContext("2d");
    const from = sites[fromIndex], to = sites[toIndex];
    const fromVector = from.vector, toVector = to.vector;
    const route = t => slerp(fromVector, toVector, t);
    const ease = t => t * t * (3 - 2 * t);
    const cover = document.getElementById("flight-curtain");
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const fade = (node, opacity, duration) => node.animate(
      [{opacity: getComputedStyle(node).opacity}, {opacity}], {duration, easing:"ease-in-out", fill:"forwards"}
    ).finished;
    try {
      document.getElementById("flight-from").textContent = from.level.place + " · " + from.level.name;
      document.getElementById("flight-to").textContent = to.level.place + " · " + to.level.name;
      flightDialog.showModal();
      flightDialog.style.opacity = "1";
      cover.style.opacity = "0";
      await fade(cover, 1, 480);
      flightDialog.classList.add("flight-visible");
      const render = (t, time) => {
        const atlasContext = ctx, atlasSize = size;
        const box = flightCanvas.getBoundingClientRect();
        const dpr = Math.min(2, devicePixelRatio || 1);
        const w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
        if (flightCanvas.width !== w || flightCanvas.height !== h) {
          flightCanvas.width = w; flightCanvas.height = h;
        }
        ctx = flightContext;
        size = {w:box.width, h:box.height, dpr};
        ctx.setTransform(dpr,0,0,dpr,0,0);
        try {
        // Track the middle half of the journey so the aircraft visibly
        // traverses the globe instead of staying fixed at its centre.
        const camera = route(.25 + .5*t);
        const lon = Math.atan2(camera[0], camera[2]);
        const lat = Math.asin(camera[1]);
        view.yaw = -lon;
        view.pitch = lat * .85;
        view.zoom = 1.03 + .16 * Math.sin(Math.PI*t);
        draw(time, true);
        const g = globe();
        drawRoutes(g,time,fromIndex);
        const point = k => project(route(k), g, 1 + .10*Math.sin(Math.PI*k));
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#f5d591";
        ctx.setLineDash([4,7]);
        ctx.beginPath();
        let open = false;
        for (let i=0;i<=100;i++) {
          const p=point(i/100);
          if (p.front) {open ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y);open=true;}
          else open=false;
        }
        ctx.stroke();
        ctx.setLineDash([]);
        for (const k of [0,1]) {
          const p=point(k);
          if (!p.front) continue;
          ctx.fillStyle="#ffdf9a";ctx.beginPath();ctx.arc(p.x,p.y,5,0,TAU);ctx.fill();
          const destination = k === 1 ? to : from;
          ctx.font = "600 15px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.shadowColor = "#080e0b";
          ctx.shadowBlur = 9;
          ctx.fillStyle = "#fff5dc";
          ctx.fillText(destination.level.name, p.x, p.y - 12);
          ctx.shadowBlur = 0;
        }
        const plane=point(t), a=point(Math.max(0,t-.004)), b=point(Math.min(1,t+.004));
        ctx.translate(plane.x,plane.y);
        ctx.rotate(Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2);
        ctx.shadowColor="#ffdc9b";ctx.shadowBlur=16;
        ctx.fillStyle="#fff7e5";
        ctx.beginPath();
        ctx.moveTo(0,-19);ctx.lineTo(3,-13);ctx.lineTo(3,-4);ctx.lineTo(17,7);
        ctx.lineTo(17,11);ctx.lineTo(3,5);ctx.lineTo(2,13);ctx.lineTo(8,17);
        ctx.lineTo(8,20);ctx.lineTo(0,17);ctx.lineTo(-8,20);ctx.lineTo(-8,17);
        ctx.lineTo(-2,13);ctx.lineTo(-3,5);ctx.lineTo(-17,11);ctx.lineTo(-17,7);
        ctx.lineTo(-3,-4);ctx.lineTo(-3,-13);ctx.closePath();ctx.fill();
        ctx.restore();
        } finally {
          ctx = atlasContext;
          size = atlasSize;
        }
      };
      render(0, performance.now());
      await fade(cover, 0, 580);
      await sleep(330);
      await new Promise((resolve, reject) => {
        const started = performance.now();
        function travelFrame(now) {
          try {
            const t = Math.min(1,(now-started)/3800);
            render(ease(t),now);
            if (t<1) requestAnimationFrame(travelFrame); else resolve();
          } catch (error) {
            reject(error);
          }
        }
        requestAnimationFrame(travelFrame);
      });
      await sleep(450);
      await fade(cover, 1, 480);
      flightDialog.classList.remove("flight-visible");
      await loadDestination();
      await fade(flightDialog, 0, 650);
    } finally {
      Object.assign(view,savedView);
      flightDialog.classList.remove("flight-visible");
      flightDialog.close();
      flightDialog.getAnimations().forEach(animation => animation.cancel());
      cover.getAnimations().forEach(animation => animation.cancel());
      flying = false;
      wasOpen = false;
      if (atlas.open) layout();
      else byId("frame").focus({preventScroll:true});
    }
  }

  function step(dt, time) {
    if (target) {
      const k = 1 - Math.exp(-dt * 5);
      view.yaw += (target.yaw - view.yaw) * k;
      view.pitch += (target.pitch - view.pitch) * k;
      view.zoom += (target.zoom - view.zoom) * k;
      if (Math.abs(target.yaw - view.yaw) + Math.abs(target.pitch - view.pitch) + Math.abs(target.zoom - view.zoom) < .001) target = null;
    } else if (!dragging) {
      view.yaw += spin.yaw * dt;
      view.pitch = clampTo(view.pitch + spin.pitch * dt, -1.2, 1.2);
      const decay = Math.exp(-dt * 2.4);
      spin.yaw *= decay;
      spin.pitch *= decay;
      // Drift slowly when nobody has touched the globe for a while.
      if (!reduced && time - idleSince > 6000 && Math.abs(spin.yaw) < .02) view.yaw += dt * .06;
    }
  }

  function onPointerDown(event) {
    if (event.target.closest(".world-pin, .world-controls")) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    target = null;
    idleSince = performance.now();
    if (pointers.size === 1) {
      dragging = {x: event.clientX, y: event.clientY, t: performance.now()};
      spin = {yaw: 0, pitch: 0};
      stage.classList.add("dragging");
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      dragging = {pinch: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom};
    }
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
    idleSince = performance.now();
    if (dragging?.pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      view.zoom = clampTo(dragging.zoom * Math.hypot(a.x - b.x, a.y - b.y) / dragging.pinch, .75, 2.6);
      return;
    }
    if (!dragging || dragging.pinch) return;
    const g = globe();
    const now = performance.now();
    const dx = (event.clientX - dragging.x) / g.r;
    const dy = (event.clientY - dragging.y) / g.r;
    view.yaw += dx;
    view.pitch = clampTo(view.pitch + dy, -1.2, 1.2);
    const dt = Math.max(.008, (now - dragging.t) / 1000);
    spin = {yaw: dx / dt, pitch: dy / dt};
    dragging = {x: event.clientX, y: event.clientY, t: now};
  }

  function onPointerUp(event) {
    pointers.delete(event.pointerId);
    if (pointers.size) return;
    if (dragging && performance.now() - (dragging.t || 0) > 90) spin = {yaw: 0, pitch: 0};
    dragging = null;
    stage.classList.remove("dragging");
  }

  function zoomBy(factor) {
    const base = target ? target.zoom : view.zoom;
    const next = clampTo(base * factor, .75, 2.6);
    if (target) target.zoom = next;
    else if (reduced) view.zoom = next;
    else target = {yaw: view.yaw, pitch: view.pitch, zoom: next};
    idleSince = performance.now();
  }

  function onKey(event) {
    if (event.target !== stage) return;
    const turn = {ArrowLeft: [.25, 0], ArrowRight: [-.25, 0], ArrowUp: [0, .2], ArrowDown: [0, -.2]}[event.key];
    if (turn) {
      event.preventDefault();
      target = {yaw: (target?.yaw ?? view.yaw) + turn[0], pitch: clampTo((target?.pitch ?? view.pitch) + turn[1], -1.2, 1.2), zoom: target?.zoom ?? view.zoom};
      idleSince = performance.now();
    } else if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomBy(1.2); }
    else if (event.key === "-") { event.preventDefault(); zoomBy(1 / 1.2); }
  }

  function decorateList() {
    // The existing atlas grid becomes the stage list beside the globe.
    [...grid.children].forEach((row, index) => {
      if (!row.querySelector(".stage-no")) {
        const number = document.createElement("span");
        number.className = "stage-no";
        number.textContent = String(index + 1).padStart(2, "0");
        row.prepend(number);
        const place = row.querySelector("small");
        if (place) place.textContent = LEVELS[index].place + " · " + LEVELS[index].parts.length + " pieces";
      }
      row.onclick = () => select(index);
      row.ondblclick = () => travel(index);
    });
  }

  function opened() {
    layout();
    decorateList();
    const preferred = levelIndex >= 0 ? levelIndex : Math.max(0, nextDestination());
    const site = sites[preferred];
    // Arrive with a short spin toward the current destination.
    view.yaw = -rad(site.lon) + (reduced ? 0 : 1.4);
    view.pitch = rad(site.lat) * .5;
    view.zoom = reduced ? 1.12 : .82;
    atlas.scrollTop = 0;
    select(preferred);
    idleSince = performance.now();
  }

  let last = 0;
  function frame(time) {
    const dt = Math.min(.05, (time - last) / 1000 || .016);
    last = time;
    const open = atlas.open && !flying;
    if (open && !wasOpen) opened();
    wasOpen = open;
    if (open && !document.hidden) {
      step(dt, time);
      draw(time);
    }
    requestAnimationFrame(frame);
  }

  makePins();
  stage.addEventListener("pointerdown", onPointerDown);
  stage.addEventListener("pointermove", onPointerMove);
  for (const type of ["pointerup", "pointercancel"]) stage.addEventListener(type, onPointerUp);
  stage.addEventListener("wheel", event => {
    event.preventDefault();
    zoomBy(Math.exp(-event.deltaY * .0015));
  }, {passive: false});
  stage.addEventListener("keydown", onKey);
  new ResizeObserver(() => { if (atlas.open) layout(); }).observe(stage);
  document.getElementById("world-zoom-in").onclick = () => zoomBy(1.25);
  document.getElementById("world-zoom-out").onclick = () => zoomBy(1 / 1.25);
  document.getElementById("world-recenter").onclick = () => select(selected < 0 ? 0 : selected);
  document.getElementById("world-prev").onclick = () => select((selected - 1 + LEVELS.length) % LEVELS.length);
  document.getElementById("world-next").onclick = () => select((selected + 1) % LEVELS.length);
  document.getElementById("world-travel").onclick = () => travel(selected);
  requestAnimationFrame(frame);

  return {select, travel, fly, get flying(){return flying;}};
})();

