// Screens and recordings: the desktop layout of several screens, and where each recording goes in the frame.
// Desktop layout: the box around all screens, and each screen's place in it (0..1).
export function layoutOf(displays) {
  if (!displays.length) return null;
  const x0 = Math.min(...displays.map((d) => d.bounds.x)), y0 = Math.min(...displays.map((d) => d.bounds.y)), x1 = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width)), y1 = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height));
  const W = x1 - x0, H = y1 - y0;
  return { bounds: { x: x0, y: y0, width: W, height: H }, screens: displays.map((d) => ({ id: String(d.id), x: (d.bounds.x - x0) / W, y: (d.bounds.y - y0) / H, w: d.bounds.width / W, h: d.bounds.height / H })) };
}


// Clip settings that place a recording of a box (0..1 of the layout) in a frame of W x H, keeping the layout's shape.
// media is the recording's own size in pixels. Answers { scale, x, y } in VideoScrive clip units (scale 1 = fit inside).
export function placeIn(box, media, W, H) {
  const k = Math.min(W / box.lw, H / box.lh), offX = (W - box.lw * k) / 2, offY = (H - box.lh * k) / 2;
  const tw = box.w * box.lw * k, fit = Math.min(W / media.width, H / media.height), scale = tw / (media.width * fit);
  const cx = offX + (box.x + box.w / 2) * box.lw * k, cy = offY + (box.y + box.h / 2) * box.lh * k;
  return { scale: +scale.toFixed(4), x: +((cx - W / 2) / W).toFixed(4), y: +((cy - H / 2) / H).toFixed(4) };
}

// Clip settings that show only an area (0..1 of the recording) filling the frame as much as it can.
export function cropTo(area, media, W, H) {
  const fit = Math.min(W / media.width, H / media.height), aw = area.w * media.width * fit, ah = area.h * media.height * fit, scale = Math.min(W / aw, H / ah);
  const ox = (area.x + area.w / 2 - 0.5) * media.width * fit * scale, oy = (area.y + area.h / 2 - 0.5) * media.height * fit * scale;
  return { scale: +scale.toFixed(4), x: +(-ox / W).toFixed(4), y: +(-oy / H).toFixed(4), cropL: +area.x.toFixed(4), cropR: +(1 - area.x - area.w).toFixed(4), cropT: +area.y.toFixed(4), cropB: +(1 - area.y - area.h).toFixed(4) };
}
