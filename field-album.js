// Field album: every instant print the player takes is kept here, one per site, in expedition order.
// Prints are stored as small JPEGs in localStorage so the album survives a reload.
const fieldAlbum = (() => {
  const KEY = "timeRestorer.album";
  const dialog = byId("album");
  const grid = byId("album-grid");
  const viewer = byId("album-viewer");
  let entries = {};
  let viewing = -1;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved === "object") entries = saved;
  } catch {}

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(entries));
      return true;
    } catch {
      return false;
    }
  }

  function updateBadge() {
    const count = LEVELS.filter(site => entries[site.name]).length;
    const badge = byId("album-count");
    badge.textContent = String(count);
    badge.hidden = count === 0;
    byId("album-open").setAttribute("aria-label", "Album, " + count + " photographs");
  }

  function keep(siteName, sheet) {
    const width = Math.min(560, sheet.width);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round(sheet.height * width / sheet.width);
    canvas.getContext("2d").drawImage(sheet, 0, 0, canvas.width, canvas.height);
    entries[siteName] = {src: canvas.toDataURL("image/jpeg", .84), takenAt: Date.now()};
    if (!persist()) {
      // Storage is full: keep this print for the session and drop the oldest saved one.
      const oldest = Object.entries(entries).sort((a, b) => a[1].takenAt - b[1].takenAt)[0];
      if (oldest && oldest[0] !== siteName) { delete entries[oldest[0]]; persist(); }
    }
    updateBadge();
    const button = byId("album-open");
    button.classList.remove("new-photo");
    void button.offsetWidth;
    button.classList.add("new-photo");
  }

  function dateLabel(time) {
    try {
      return new Date(time).toLocaleDateString(undefined, {month: "short", day: "numeric"});
    } catch {
      return "";
    }
  }

  function render() {
    const photographed = LEVELS.filter(site => entries[site.name]).length;
    byId("album-summary").textContent = photographed + " of " + LEVELS.length + " sites photographed";
    grid.replaceChildren(...LEVELS.map((site, index) => {
      const entry = entries[site.name];
      const restored = clearedSites.has(site.name);
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "album-slot " + (entry ? "has-photo" : restored ? "restored" : "locked");
      slot.style.setProperty("--tilt", ((index % 3) - 1) * 1.6 + "deg");
      const img = new Image();
      img.alt = "";
      img.src = entry ? entry.src : asset(site.thumb);
      const caption = document.createElement("span");
      caption.className = "album-caption";
      const name = document.createElement("strong");
      name.textContent = site.name;
      const note = document.createElement("small");
      note.textContent = entry ? site.place + " · " + dateLabel(entry.takenAt)
        : restored ? "Restored · visit to take a photo" : "Not yet restored";
      caption.append(name, note);
      slot.append(img, caption);
      slot.setAttribute("aria-label", site.name + ". " + note.textContent);
      slot.onclick = () => entry ? view(index) : visit(index);
      return slot;
    }));
  }

  function view(index) {
    const site = LEVELS[index];
    const entry = entries[site.name];
    if (!entry) return;
    viewing = index;
    byId("album-view-img").src = entry.src;
    byId("album-view-img").alt = "Instant photograph of " + site.name;
    byId("album-view-caption").textContent = site.name + " · " + site.place;
    const download = byId("album-download");
    download.href = entry.src;
    download.download = "Time Restorer - " + site.name + " - album.jpg";
    grid.hidden = true;
    viewer.hidden = false;
    byId("album-back").focus({preventScroll: true});
  }

  function back() {
    viewer.hidden = true;
    grid.hidden = false;
    grid.children[viewing]?.focus({preventScroll: true});
  }

  function visit(index) {
    dialog.close();
    if (arrival.open) arrival.close();
    start(index);
  }

  function open() {
    if (loading) return;
    if (levelIndex >= 0 && currentHold) resetCarry();
    render();
    viewer.hidden = true;
    grid.hidden = false;
    if (!dialog.open) dialog.showModal();
  }

  // Keep every print the camera produces.
  const basePrint = composeInstantPrint;
  composeInstantPrint = function (image, site) {
    const sheet = basePrint(image, site);
    try { keep(site.name, sheet); } catch (error) { console.warn("Album could not keep this print", error); }
    return sheet;
  };

  // Escape closes the album only. It must not also reach the game's pause shortcut.
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    if (!viewer.hidden) { event.preventDefault(); back(); }
  });
  byId("album-close").onclick = () => dialog.close();
  byId("album-back").onclick = back;
  byId("album-visit").onclick = () => visit(viewing);
  for (const id of ["album-open", "arrival-album", "menu-album", "snapshot-album"]) {
    byId(id).addEventListener("click", open);
  }
  updateBadge();
  return {open};
})();

