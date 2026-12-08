// Site records stay attached to the repair that reveals them.
const fieldJournal = (() => {
  const sites = {
    Stonehenge: {
      arrival: "Sarsen uprights on Salisbury Plain.",
      discovery: "Stone tenons anchor the lintel.",
      intro: "On Salisbury Plain, ancient builders raised a ring of stones and bridged the uprights with horizontal lintels.",
      title: "A joint carved in stone",
      note: "The knob on each upright is a tenon. It fits into a socket beneath the lintel, keeping the horizontal stone from slipping sideways.",
      trigger: 2,
      source: "https://www.english-heritage.org.uk/visit/places/stonehenge/history-and-stories/building-stonehenge/"
    },
    "Great Wall": {
      arrival: "A parapet follows the ridgeline.",
      discovery: "Each stone course supports the next.",
      intro: "Along the ridgeline, the outer edge of the wall rises above the passage. Rebuild this stretch of parapet course by course.",
      title: "Reading a course of masonry",
      note: "Each horizontal row is a course. The row you set carries the one above it, all the way down to the body of the wall."
    },
    "Giza Pyramid": {
      arrival: "Limestone once covered these steps.",
      discovery: "Bevelled stones form a continuous slope.",
      intro: "The stepped core of the pyramid once lay behind a smooth limestone face. Look at the angle on each loose casing stone.",
      title: "The slope inside a stone",
      note: "The face of a casing stone is bevelled. When neighbouring faces meet, they form a continuous slope up the pyramid."
    },
    "Chichén Itzá": {
      arrival: "Temple stairs cross the terraces.",
      discovery: "Each tread continues the terrace stairway.",
      intro: "At El Castillo, broad stairways cross the stepped terraces of a Maya temple. Here, three treads have come loose.",
      title: "A stair through the terraces",
      note: "Look along the edge of the tread you set. Each step continues the stairway across the stepped face of the temple."
    },
    Parthenon: {
      arrival: "A pediment rises above the columns.",
      discovery: "Sculpture filled the triangular pediment.",
      intro: "At this temple in Athens, look above the columns. The sloping roof frames a triangular space for sculpture.",
      title: "Sculpture above the columns",
      note: "The triangle under the roof is a pediment. Its low base supported figures that filled the space between the slopes."
    },
    Colosseum: {
      arrival: "Rows of arches open through the walls.",
      discovery: "Stone wedges carry weight around the arch.",
      intro: "Rows of arches open through the outer walls of Rome’s amphitheatre. Follow the curve of the missing stones.",
      title: "How an arch carries weight",
      note: "The sloping sides of a wedge stone press against its neighbours. Together the wedges carry weight around the curve to the supports."
    },
    "Machu Picchu": {
      arrival: "Stone terraces follow the mountainside.",
      discovery: "Neighbouring stones share a fitted edge.",
      intro: "High in the Andes, Inca builders fitted courses of stone into the mountain landscape. Follow the edges in this terrace wall.",
      title: "An edge shared by two stones",
      note: "Follow the notch in one stone. Its neighbour meets the same turn, fitting the two irregular edges closely together."
    },
    "Angkor Wat": {
      arrival: "Carved sandstone frames the doorway.",
      discovery: "The carving continues across the lintel.",
      intro: "At Angkor Wat in Cambodia, carved sandstone frames the temple’s doorways. Look for a pattern that runs across the opening.",
      title: "Reading a carved lintel",
      note: "The stone above the doorway is its lintel. Here the lotus carving continues across it, so a break in the pattern helps you locate the adjoining fragment."
    }
  };

  const card = document.getElementById("field-caption");
  const overlay = document.getElementById("recovery-light");
  let site;
  let unlocked = false;
  let timer;

  function hideCard() {
    clearTimeout(timer);
    card.hidden = true;
  }

  function showCard(text) {
    hideCard();
    document.getElementById("field-copy").textContent = text;
    card.hidden = false;
    timer = setTimeout(hideCard, 4400);
  }

  function lightScene(image, meadow) {
    // Paint one transparent, scene-aligned layer for both the viewfinder and the saved photograph.
    const w = overlay.width = Math.min(1440, image.naturalWidth);
    const h = overlay.height = Math.round(w * image.naturalHeight / image.naturalWidth);
    const ctx = overlay.getContext("2d", {willReadFrequently: true});
    if (meadow) {
      ctx.drawImage(image, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h);
      const data = pixels.data;
      for (let y = 0; y < h; y++) {
        const foreground = Math.min(1, Math.max(0, (y / h - .72) / .12));
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          // Preserve the photograph's texture and leave grey stone and sky untouched.
          const grass = Math.min(1, Math.max(0, (g - b - 8) / 26));
          data[i] = r * .83;
          data[i + 1] = g * 1.16 + 2;
          data[i + 2] = b * .91 + 1;
          data[i + 3] = 230 * grass * foreground;
        }
      }
      ctx.putImageData(pixels, 0, 0);
      // Small meadow flowers are confined to the grassy foreground.
      let seed = 3087;
      const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
      for (let cluster = 0; cluster < 16; cluster++) {
        const cx = random() * w, cy = (.84 + .15 * random()) * h;
        for (let j = 0; j < 7; j++) {
          const x = cx + (random()-.5)*.042*w, y = cy + (random()-.5)*.018*h;
          const radius = (.0006 + random()*.0009) * w;
          ctx.fillStyle = j % 3 === 0 ? "#ebce8fbf" : "#eee7d1c4";
          ctx.beginPath();
          ctx.ellipse(x, y, radius*1.3, radius*.74, random()-.5, 0, Math.PI*2);
          ctx.fill();
        }
      }
    }
    const light = ctx.createRadialGradient(.18*w, -.08*h, 0, .18*w, -.08*h, .8*w);
    light.addColorStop(0, "rgba(255,223,156,.30)");
    light.addColorStop(.56, "rgba(255,222,158,.09)");
    light.addColorStop(1, "rgba(255,223,156,0)");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
  }

  function begin(spec, image) {
    site = sites[spec.name];
    unlocked = false;
    overlay.style.opacity = "0";
    lightScene(image, spec.name === "Stonehenge");
    showCard(site.arrival);
  }

  function repair(count, total) {
    overlay.style.opacity = String(count / total);
    if (unlocked || count < (site.trigger || 1)) return;
    unlocked = true;
    showCard(site.discovery);
    if (typeof siteAudio !== "undefined") siteAudio.discovery();
  }

  function finish() {
    hideCard();
    overlay.style.opacity = "1";
    document.getElementById("journal-intro").textContent = site.intro;
    const note = document.getElementById("journal-entry");
    note.hidden = !unlocked;
    document.getElementById("journal-title").textContent = site.title;
    document.getElementById("journal-copy").textContent = site.note;
    const source = document.getElementById("journal-source");
    source.hidden = !site.source;
    if (site.source) source.href = site.source;
    else source.removeAttribute("href");
  }

  return {begin, repair, finish, hideCard, overlay};
})();
