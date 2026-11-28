// The visible sheet and the souvenir download share the same rendered paper.
function composeInstantPrint(image, site) {
  const sheet = byId("print-sheet");
  const paperWidth = Math.max(720, image.width * 1.075, image.height * .72);
  const margin = Math.round(paperWidth * .04);
  sheet.width = Math.round(paperWidth);
  const innerWidth = sheet.width - 2 * margin;
  const imageScale = Math.min(innerWidth / image.width, (1.28 * paperWidth) / image.height);
  const w = Math.round(image.width * imageScale);
  const h = Math.round(image.height * imageScale);
  const apertureHeight = Math.max(h, Math.round(paperWidth * .43));
  const x = Math.round((sheet.width - w) / 2);
  const y = margin + Math.round((apertureHeight - h) / 2);
  sheet.height = margin + apertureHeight + Math.round(paperWidth * .178);
  const ctx = sheet.getContext("2d");
  const wash = ctx.createLinearGradient(0, 0, sheet.width, sheet.height);
  wash.addColorStop(0, "#fffcf3");
  wash.addColorStop(.60, "#f4efe2");
  wash.addColorStop(1, "#e8dfcd");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  // Fine paper flecks stay outside the photograph.
  ctx.fillStyle = "rgba(88,64,38,.08)";
  let grain = 907;
  const random = () => (grain = (grain * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 4200; i++) ctx.fillRect(random()*sheet.width, random()*sheet.height, 1, 1);
  ctx.drawImage(image, x, y, w, h);
  ctx.lineWidth = Math.max(1, sheet.width / 1000);
  ctx.strokeStyle = "#302f2540";
  ctx.strokeRect(x, y, w, h);
  const baseline = margin + apertureHeight;
  ctx.fillStyle = "#2c3932";
  ctx.font = "italic " + Math.round(paperWidth*.068) + "px Georgia, serif";
  ctx.fillText(site.name, margin, baseline + paperWidth * .087, innerWidth * .85);
  ctx.fillStyle = "#5f665a";
  ctx.font = "500 " + Math.round(paperWidth*.025) + "px system-ui, sans-serif";
  ctx.fillText(site.place.toUpperCase(), margin + 1, baseline + paperWidth * .136);
  // A small impressed compass in the lower right echoes the expedition atlas.
  ctx.save();
  ctx.translate(sheet.width - margin - paperWidth*.039, baseline + paperWidth*.091);
  ctx.scale(paperWidth*.033, paperWidth*.033);
  ctx.strokeStyle = "#8c937d"; ctx.lineWidth = .046;
  ctx.beginPath(); ctx.arc(0,0,.88,0,2*Math.PI); ctx.stroke();
  ctx.rotate(Math.PI*.20);
  ctx.fillStyle = "#727d66"; ctx.beginPath(); ctx.moveTo(0,-1);ctx.lineTo(.28,.06);ctx.lineTo(-.28,-.06);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(.28,.06);ctx.lineTo(0,1);ctx.lineTo(-.28,-.06);ctx.closePath();ctx.stroke();
  ctx.restore();
  snapshot.style.setProperty("--paper-ratio", String(sheet.width/sheet.height));
  const print = sheet.parentElement;
  print.style.setProperty("--photo-inset", [y/sheet.height, (sheet.width-x-w)/sheet.width, (sheet.height-y-h)/sheet.height, x/sheet.width].map(v => v*100+"%").join(" "));
  sheet.setAttribute("aria-label", "Restored " + site.name + ", " + site.place + ". Instant photograph.");
  return sheet;
}
