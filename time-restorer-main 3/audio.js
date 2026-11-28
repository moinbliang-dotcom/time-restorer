// Synthesize the landscape locally. All sound passes through one of three mix channels.
const siteAudio = (() => {
  const defaults = {music: 65, ambience: 60, effects: 80};
  const settings = {...defaults, muted: false};
  try {
    const saved = JSON.parse(localStorage.getItem("timeRestorer.mix"));
    if (saved) {
      for (const channel of Object.keys(defaults)) {
        if (Number.isFinite(saved[channel])) settings[channel] = Math.max(0, Math.min(100, saved[channel]));
      }
      settings.muted = saved.muted === true;
    }
  } catch {}
  const buses = {};
  let ctx, noiseBuffer, wind, scrape, musicBed;
  let scene = "quiet", beat = 0, nextNote = 0, lastFit = -1;
  let glideTarget = 0;
  const melody = [293.66, 369.99, 440, 554.37, 493.88, 440, 369.99, 329.63];
  const durations = [1.2, 1.2, 2.4, 1.2, 1.2, 2.4, 1.2, 2.4];
  const soundButton = document.getElementById("sound");

  function save() {
    try { localStorage.setItem("timeRestorer.mix", JSON.stringify(settings)); } catch {}
  }
  function syncVolumes() {
    soundButton.textContent = settings.muted ? "Sound off" : "Sound on";
    soundButton.setAttribute("aria-pressed", String(!settings.muted));
    for (const channel of Object.keys(defaults)) {
      if (buses[channel]) buses[channel].gain.setTargetAtTime(settings.muted ? 0 : settings[channel] / 100, ctx.currentTime, .025);
    }
  }
  function gain(output, value) {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(output);
    return node;
  }
  function noise(type, frequency, q, output) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(output);
    source.start();
    return filter;
  }
  function startGraph() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    ctx = new Audio();
    for (const channel of Object.keys(defaults)) buses[channel] = gain(ctx.destination, 0);
    syncVolumes();
    const rate = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, Math.round(rate * 3), rate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    wind = gain(buses.ambience, 0);
    const air = noise("lowpass", 720, .48, wind);
    const breeze = ctx.createOscillator();
    breeze.frequency.value = .11;
    breeze.connect(gain(air.frequency, 310));
    breeze.start();
    scrape = gain(buses.effects, 0);
    // A broad, low texture with no periodic modulation. Keep the source running
    // so changes in movement only affect loudness, never the playback position.
    const lowCut = ctx.createBiquadFilter();
    lowCut.type = "highpass";
    lowCut.frequency.value = 85;
    lowCut.Q.value = .64;
    lowCut.connect(scrape);
    noise("lowpass", 490, .6, lowCut);
    musicBed = gain(buses.music, 0);
    for (const frequency of [146.83, 220, 277.18]) {
      const pad = ctx.createOscillator();
      pad.frequency.value = frequency;
      pad.connect(gain(musicBed, .012));
      pad.start();
    }
    // Allow a previously muted game to enter the current soundscape immediately.
    const current = scene;
    scene = null;
    setScene(current);
  }
  function wake() {
    if (settings.muted || document.hidden) return;
    try {
      if (!ctx) startGraph();
      if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
    } catch { /* The rest of the game works when a browser disables audio. */ }
  }
  function ring(frequency, volume, length, type = "sine", delay = 0, output = buses.effects) {
    if (!ctx || !output || ctx.state !== "running" || settings.muted || document.hidden) return;
    const start = ctx.currentTime + delay;
    const voice = ctx.createOscillator();
    const envelope = gain(output, 0);
    voice.type = type;
    voice.frequency.value = frequency;
    envelope.gain.setValueAtTime(.00004, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + Math.min(.045, length * .15));
    envelope.gain.exponentialRampToValueAtTime(.00004, start + length);
    voice.connect(envelope);
    voice.onended = () => { voice.disconnect(); envelope.disconnect(); };
    voice.start(start);
    voice.stop(start + length + .02);
  }
  function setScene(next) {
    if (next !== scene) {
      scene = next;
      beat = 0;
      if (!ctx) return;
      const time = ctx.currentTime;
      wind.gain.setTargetAtTime(next === "restoring" ? .145 : next === "restored" ? .038 : 0, time, .7);
      musicBed.gain.setTargetAtTime(next === "restored" ? 1 : 0, time, next === "restored" ? .95 : .16);
      nextNote = time + .7;
    }
    if (ctx?.state === "running" && !settings.muted && next === "restored" && ctx.currentTime >= nextNote) {
      ring(melody[beat], .037, 2.7, "sine", 0, musicBed);
      nextNote = ctx.currentTime + durations[beat];
      beat = (beat + 1) % melody.length;
    }
  }
  function move(speed) {
    if (!scrape) return;
    const strength = 1 - Math.exp(-Math.max(0, speed - 1.3) / 16);
    const target = .11 * strength;
    if (Math.abs(target - glideTarget) < .001 && (target > 0 || glideTarget === 0)) return;
    const fade = target > glideTarget ? .095 : .12;
    glideTarget = target;
    scrape.gain.setTargetAtTime(target, ctx.currentTime, fade);
  }
  function align() {
    if (!ctx || ctx.currentTime - lastFit < .45) return;
    lastFit = ctx.currentTime;
    ring(392, .038, .26);
    ring(493.88, .028, .38, "sine", .10);
  }
  function place() {
    ring(82.4, .085, .26, "triangle");
    ring(126, .036, .14, "sine", .035);
    ring(369.99, .018, .6, "sine", .13);
  }
  function discovery() {
    ring(554.37, .028, .85, "sine", .22);
    ring(739.99, .02, 1.05, "sine", .44);
  }
  for (const input of document.querySelectorAll("[data-sound-channel]")) {
    const channel = input.dataset.soundChannel;
    const output = document.querySelector('output[for="' + input.id + '"]');
    input.value = settings[channel];
    function showLevel() {
      output.textContent = input.value + "%";
      input.setAttribute("aria-valuetext", output.textContent);
    }
    showLevel();
    input.addEventListener("input", () => {
      settings[channel] = Number(input.value);
      showLevel();
      syncVolumes();
      save();
    });
  }
  syncVolumes();
  soundButton.addEventListener("click", () => {
    settings.muted = !settings.muted;
    if (!settings.muted) wake();
    syncVolumes();
    save();
  });
  // Unlock audio on the player's first physical interaction. Later pinches click UI
  // synthetically, which cannot unlock a suspended audio context on some browsers.
  const unlock = event => {
    if (event.isTrusted && ctx?.state !== "running") wake();
  };
  document.addEventListener("pointerdown", unlock, {passive:true});
  document.addEventListener("keydown", unlock);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) ctx?.suspend().catch(() => {});
    else if (ctx) wake();
  });
  return {wake, setScene, move, align, place, discovery, tone: ring};
})();
