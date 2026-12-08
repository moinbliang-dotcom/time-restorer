// Meta controller link.
// 1. Meta Quest Browser (2D page): the Touch controller is a laser pointer. Trigger already
//    picks up / places a stone through the normal mouse/touch path; here the thumbstick
//    (which the browser sends as wheel/scroll) rotates the held stone instead of scrolling.
// 2. Any controller the Gamepad API exposes (Bluetooth/USB pads, or Touch controllers where
//    the browser exposes them): a virtual cursor driven by the stick, with grab, rotate,
//    menu and haptics. It reuses the game's own mouse handlers through synthetic events.
(() => {
  const frame = document.getElementById("frame");
  const rotateLeft = document.getElementById("rotate-left");
  const rotateRight = document.getElementById("rotate-right");
  if (!frame || !rotateLeft || !rotateRight) return;

  const META_ID = /oculus|meta|quest|touch/i;
  const isQuestBrowser = /OculusBrowser|Quest/i.test(navigator.userAgent);

  // ---------- Status chip ----------
  const chip = document.createElement("div");
  chip.className = "controller-chip";
  chip.setAttribute("role", "status");
  chip.setAttribute("aria-live", "polite");
  chip.hidden = true;
  document.body.append(chip);
  let chipTimer = 0;
  // Modal dialogs sit in the browser's top layer, above any z-index, so the chip and the
  // cursor move into the topmost open modal to stay visible.
  function host() {
    const modals = [...document.querySelectorAll("dialog[open]")].filter(d => { try { return d.matches(":modal"); } catch { return false; } });
    return modals.pop() || document.body;
  }
  function lift(el) { const h = host(); if (el.parentNode !== h) h.append(el); }
  function announce(text, ms = 3600) {
    lift(chip);
    chip.textContent = text;
    chip.hidden = false;
    chip.classList.remove("show");
    void chip.offsetWidth;
    chip.classList.add("show");
    clearTimeout(chipTimer);
    chipTimer = setTimeout(() => { chip.hidden = true; }, ms);
  }

  // ---------- Thumbstick / wheel rotates the held stone ----------
  let wheelSum = 0, lastWheelStep = 0;
  frame.addEventListener("wheel", event => {
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * scale;
    wheelSum += delta;
    const now = performance.now();
    if (Math.abs(wheelSum) >= 36 && now - lastWheelStep > 70) {
      (wheelSum > 0 ? rotateRight : rotateLeft).click();
      wheelSum = 0;
      lastWheelStep = now;
    }
  }, {passive: false});

  if (isQuestBrowser) {
    setTimeout(() => announce("Meta controller · Trigger: pick up / place · Thumbstick: rotate", 6000), 1200);
  }

  // ---------- Gamepad API ----------
  const cursorEl = document.createElement("div");
  cursorEl.className = "pad-cursor";
  cursorEl.hidden = true;
  document.body.append(cursorEl);

  const pad = {
    index: -1,
    x: innerWidth / 2,
    y: innerHeight * .7,
    prev: [],
    grabbing: false,
    lastInput: 0,
    nextStickRotate: 0,
  };

  function pressed(gp, i) {
    const b = gp.buttons[i];
    return !!b && (b.pressed || b.value > .5);
  }

  // Button layout per mapping. xr-standard: 0 trigger, 1 squeeze, 3 stick, 4 A/X, 5 B/Y.
  function layout(gp) {
    if (gp.mapping === "xr-standard") {
      return {move: [2, 3], turn: null, grab: [0, 1, 4], left: [], right: [], back: [5]};
    }
    // "standard" (Xbox / PlayStation style) and unknown pads.
    return {move: [0, 1], turn: 2, grab: [0, 7], left: [4, 14], right: [5, 15], back: [1, 9]};
  }

  function rumble(gp, strength = .35, ms = 35) {
    try {
      if (gp.vibrationActuator?.playEffect) {
        gp.vibrationActuator.playEffect("dual-rumble", {duration: ms, strongMagnitude: strength, weakMagnitude: strength / 2}).catch(() => {});
      } else gp.hapticActuators?.[0]?.pulse?.(strength, ms);
    } catch {}
  }

  function target() {
    cursorEl.style.visibility = "hidden";
    const el = document.elementFromPoint(pad.x, pad.y);
    cursorEl.style.visibility = "";
    return el;
  }

  function mouse(type, el, button = 0) {
    const init = {bubbles: true, cancelable: true, clientX: pad.x, clientY: pad.y, button, buttons: pad.grabbing ? 1 : 0, view: window};
    if (type.startsWith("pointer")) {
      el.dispatchEvent(new PointerEvent(type, {...init, pointerId: 41, pointerType: "mouse", isPrimary: true}));
    } else el.dispatchEvent(new MouseEvent(type, init));
  }

  function moveCursor(dx, dy) {
    pad.x = Math.min(innerWidth - 2, Math.max(2, pad.x + dx));
    pad.y = Math.min(innerHeight - 2, Math.max(2, pad.y + dy));
    lift(cursorEl);
    cursorEl.style.transform = `translate(${pad.x}px, ${pad.y}px)`;
    const el = target();
    if (el) { mouse("pointermove", el); mouse("mousemove", el); }
  }

  function press(gp) {
    const el = target();
    if (!el) return;
    const control = el.closest("button, a[href], [role=button], summary, label, input, select, .piece, [tabindex]:not(#frame)");
    if (frame.contains(el) && (!control || control.classList.contains("piece"))) {
      pad.grabbing = true;
      mouse("mousedown", el, 0);
      rumble(gp, .4, 40);
    } else if (control) {
      control.focus?.({preventScroll: true});
      control.click();
      rumble(gp, .25, 25);
    }
  }

  function releaseGrab(gp) {
    if (!pad.grabbing) return;
    pad.grabbing = false;
    mouse("mouseup", target() || document.body, 0);
    rumble(gp, .55, 60);
  }

  function back() {
    const dialog = [...document.querySelectorAll("dialog[open]")].pop();
    const close = dialog?.querySelector("[data-close], .close, button[aria-label*='Close' i], button[aria-label*='Leave' i], button[aria-label*='Resume' i]");
    if (close) close.click();
    else document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}));
  }

  let lastTime = performance.now();
  function poll(now) {
    if (window.restorerQuestActive) { requestAnimationFrame(poll); return; }
    const dt = Math.min(.05, (now - lastTime) / 1000);
    lastTime = now;
    const gps = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    const gp = gps.find(g => g.index === pad.index) || gps[0];
    if (gp) {
      pad.index = gp.index;
      const map = layout(gp);
      const ax = gp.axes[map.move[0]] || 0, ay = gp.axes[map.move[1]] || 0;
      const mag = Math.hypot(ax, ay);
      if (mag > .16) {
        const speed = Math.min(innerWidth, innerHeight) * 1.25 * Math.pow((mag - .16) / .84, 1.6);
        moveCursor(ax / mag * speed * dt, ay / mag * speed * dt);
        pad.lastInput = now;
      }
      if (map.turn != null) {
        const tx = gp.axes[map.turn] || 0;
        if (Math.abs(tx) > .6 && now >= pad.nextStickRotate) {
          (tx > 0 ? rotateRight : rotateLeft).click();
          pad.nextStickRotate = now + 110;
          pad.lastInput = now;
        } else if (Math.abs(tx) < .3) pad.nextStickRotate = 0;
      }
      const down = gp.buttons.map((_, i) => pressed(gp, i));
      const edge = i => down[i] && !pad.prev[i];
      const anyGrab = map.grab.some(i => down[i]);
      if (map.grab.some(edge) && !pad.grabbing) press(gp);
      if (!anyGrab && pad.grabbing) releaseGrab(gp);
      if (map.left.some(edge)) rotateLeft.click();
      if (map.right.some(edge)) rotateRight.click();
      if (map.back.some(edge)) back();
      if (down.some((d, i) => d && !pad.prev[i])) pad.lastInput = now;
      pad.prev = down;
      cursorEl.hidden = now - pad.lastInput > 5000 && !pad.grabbing;
      if (!cursorEl.hidden) lift(cursorEl);
      cursorEl.classList.toggle("grabbing", pad.grabbing);
    }
    requestAnimationFrame(poll);
  }

  addEventListener("gamepadconnected", event => {
    pad.index = event.gamepad.index;
    pad.lastInput = performance.now();
    moveCursor(0, 0);
    cursorEl.hidden = false;
    announce(META_ID.test(event.gamepad.id) ? "Meta controller connected" : "Controller connected");
  });
  addEventListener("gamepaddisconnected", event => {
    if (event.gamepad.index !== pad.index) return;
    if (pad.grabbing) { pad.grabbing = false; mouse("mouseup", document.body, 0); }
    pad.index = -1;
    cursorEl.hidden = true;
    announce("Controller disconnected");
  });
  // A real mouse move hands control back to the mouse.
  addEventListener("mousemove", event => { if (event.isTrusted && !pad.grabbing) cursorEl.hidden = true; }, {passive: true});

  requestAnimationFrame(poll);
})();

