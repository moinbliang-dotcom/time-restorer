// Site records stay attached to the repair that reveals them.
const fieldJournal = (() => {
  const sites = {
    Stonehenge: {
      arrival: "Sarsen uprights on Salisbury Plain.",
      intro: [
        "Thousands of years ago, people built a mysterious stone circle on the grasslands of what is now southern England.",
        "Known as Stonehenge, this ancient monument was constructed in several stages between approximately 3000 BC and 1500 BC.",
        "Its builders transported enormous stones from distant places and carefully arranged them into a remarkable structure.",
        "But why did they build it? How did they move such enormous stones? And what happened to the people who created it?",
        "Many mysteries remain hidden within these ancient stones.",
        "Your mission is to restore the monument and uncover its forgotten history."
      ],
      milestones: [
        {count: 1, text: "Restored the first stone: Some stones came from Wales, over 250 km away."},
        {count: 3, text: "Restored the stone lintel at the top: Ancient builders used special stone joints."}
      ],
      title: "A joint carved in stone",
      note: "The knob on each upright is a tenon. It fits into a socket beneath the lintel, keeping the horizontal stone from slipping sideways.",
      dossier: [
        ["Where and when", "Stonehenge stands on Salisbury Plain in Wiltshire, southern England. It was built and changed in several phases over many centuries. The first major henge earthwork dates to about 3000 BCE; the famous central stone settings were raised around 2500 BCE, in the late Neolithic period."],
        ["The stones", "The larger sarsens are a type of silcrete. Most probably came from West Woods near Marlborough, about 32 km (20 miles) away; many average around 25 tonnes. The smaller stones grouped under the name “bluestones” include several rock types from the Preseli Hills in south-west Wales, more than 240 km (150 miles) away."],
        ["How it was built", "People first shaped a circular earthwork with a ditch and banks. Later builders hauled, shaped and raised the stones using stone tools, timber, ropes and careful planning. The sarsen uprights and lintels were dressed to fit: raised tenons on the uprights slot into mortises (sockets) in the lintels. The lintels also meet one another with shaped joints, making the outer ring a continuous structure."],
        ["The arrangement", "The sarsens form an outer circle capped by horizontal lintels and an inner horseshoe of five trilithons—pairs of uprights topped by a lintel. Bluestones were arranged in arcs and later rearranged. The monument’s main axis aligns with the midsummer sunrise and midwinter sunset."],
        ["People and purpose", "Stonehenge was used over a long period for ceremonies and burials; cremated human remains were placed in and around the early monument. Its exact meaning and purpose are not known. The solar alignments are clear, while explanations of what they meant to the builders remain interpretations."],
        ["The wider landscape", "Stonehenge is part of a wider prehistoric landscape that includes the Avenue, burial mounds and other monuments. Together with Avebury and associated sites, it is a UNESCO World Heritage property recognized for its Neolithic and Bronze Age monuments." ]
      ],
      sources: [
        ["English Heritage: Building Stonehenge", "https://www.english-heritage.org.uk/visit/places/stonehenge/history-and-stories/building-stonehenge/"],
        ["English Heritage: Understanding Stonehenge", "https://www.english-heritage.org.uk/visit/places/stonehenge/history-and-stories/understanding-stonehenge/"],
        ["UNESCO World Heritage Centre", "https://whc.unesco.org/en/list/373/"]
      ],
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
  let shownMilestones = new Set();
  let finalMilestonePending = false;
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
    shownMilestones = new Set();
    finalMilestonePending = false;
    overlay.style.opacity = "0";
    lightScene(image, spec.name === "Stonehenge");
    showCard(site.arrival);
  }

  function repair(count, total) {
    overlay.style.opacity = String(count / total);
    const milestone = site.milestones?.find(item => item.count === count && !shownMilestones.has(item.count));
    if (milestone) {
      shownMilestones.add(milestone.count);
      unlocked = true;
      finalMilestonePending = count === total;
      showCard(milestone.text);
      if (typeof siteAudio !== "undefined") siteAudio.discovery();
      return;
    }
    if (unlocked || count < (site.trigger || 1)) return;
    unlocked = true;
    showCard(site.discovery);
    if (typeof siteAudio !== "undefined") siteAudio.discovery();
  }

  function finish() {
    if (!finalMilestonePending) hideCard();
    overlay.style.opacity = "1";
    const intro = document.getElementById("journal-intro");
    intro.replaceChildren();
    for (const text of Array.isArray(site.intro) ? site.intro : [site.intro]) {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      intro.append(paragraph);
    }
    const note = document.getElementById("journal-entry");
    note.hidden = !unlocked;
    document.getElementById("journal-title").textContent = site.title;
    document.getElementById("journal-copy").textContent = site.note;
    const source = document.getElementById("journal-source");
    source.hidden = !site.source;
    if (site.source) source.href = site.source;
    else source.removeAttribute("href");
    const details = document.getElementById("journal-full-details");
    details.replaceChildren();
    if (site.dossier) {
      const heading = document.createElement("h4");
      heading.textContent = "Stonehenge: building record";
      details.append(heading);
      for (const [title, copy] of site.dossier) {
        const sectionTitle = document.createElement("h4");
        sectionTitle.textContent = title;
        const paragraph = document.createElement("p");
        paragraph.textContent = copy;
        details.append(sectionTitle, paragraph);
      }
      const sourcesHeading = document.createElement("h4");
      sourcesHeading.textContent = "Sources";
      const sources = document.createElement("ul");
      for (const [label, href] of site.sources) {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.textContent = label;
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener";
        item.append(link);
        sources.append(item);
      }
      details.append(sourcesHeading, sources);
    }
  }

  return {begin, repair, finish, hideCard, overlay};
})();
