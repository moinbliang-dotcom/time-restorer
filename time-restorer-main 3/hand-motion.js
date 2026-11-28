// The detector publishes on the camera clock. The screen reads the same trajectory at each refresh.
function displayedHandAxis(axis, now) {
  const age = Math.max(0, now - axis.at);
  const fraction = Math.min(1, age / Math.min(50, axis.interval));
  return axis.from + (axis.value - axis.from) * fraction;
}

function stabilizeHandAxis(previous, sample, now, quietBand, fastDistance, period = 0) {
  const elapsed = previous ? now - previous.at : 0;
  if (!previous || elapsed > 260 || elapsed <= 0) {
    return {value:sample, raw:sample, older:sample, travel:0, at:now, from:sample, interval:40, speed:0};
  }
  if (period) sample -= Math.round((sample - previous.raw) / period) * period;
  const step = sample - previous.raw;
  const priorStep = previous.raw - previous.older;
  // A consistent direction also reveals a deliberate slow movement below the per-frame noise band.
  const sweeping = step * priorStep > 0 && Math.abs(step) <= 2.5 * Math.abs(priorStep) + quietBand;
  const travel = sweeping && Math.abs(step) > quietBand * .09 ? previous.travel + 1 : 0;
  const moving = travel >= 4 || (travel >= 2 && Math.abs(step) > quietBand);
  const settled = Math.max(Math.abs(step), Math.abs(priorStep)) < quietBand * .25;
  const target = sweeping ? sample : Math.max(Math.min(previous.older, previous.raw),
    Math.min(Math.max(previous.older, previous.raw), sample));
  const offset = target - previous.value;
  const distance = Math.abs(offset);
  const mix = Math.min(1, Math.max(0, (distance - quietBand) / (fastDistance - quietBand)));
  const ease = mix * mix * (3 - 2 * mix);
  const tau = Math.min(140 * (1 - ease) + 12 * ease, moving ? 18 : settled ? 80 : 140);
  const gain = 1 - Math.exp(-Math.min(elapsed, 110) / tau);
  const movement = settled || moving ? distance : Math.max(0, distance - quietBand * (1 - ease));
  const value = previous.value + Math.sign(offset) * movement * gain;
  const interval = Math.max(16, Math.min(100, previous.interval * .75 + elapsed * .25));
  const speed = moving ? (step / elapsed * .75 + priorStep / (previous.span || elapsed) * .25) : 0;
  const speedLimit = fastDistance / 38;
  return {value, raw:sample, older:previous.raw, travel, at:now, span:elapsed, interval,
    from:displayedHandAxis(previous, now), speed:Math.max(-speedLimit, Math.min(speedLimit,speed))};
}

function stabilizeHandPoint(previous, x, y, now) {
  const horizontal = stabilizeHandAxis(previous?.horizontal, x, now, .0032, .034);
  const vertical = stabilizeHandAxis(previous?.vertical, y, now, .0032, .034);
  return {x:horizontal.value, y:vertical.value, horizontal, vertical};
}

function displayedHandPoint(point, now) {
  return {x:clamp(displayedHandAxis(point.horizontal, now), 0, 1),
          y:clamp(displayedHandAxis(point.vertical, now), 0, 1)};
}
