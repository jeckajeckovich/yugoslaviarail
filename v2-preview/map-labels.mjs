const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

export const nearestBoxPoint = (point, box) => ({
  x: clamp(point.x, box.x, box.x + box.width),
  y: clamp(point.y, box.y, box.y + box.height)
});

const toBox = (point, box) => {
  const nearest = nearestBoxPoint(point, box);
  return Math.hypot(nearest.x - point.x, nearest.y - point.y);
};

const intersects = (a, b, padding = 0) =>
  a.x < b.x + b.width + padding && a.x + a.width + padding > b.x &&
  a.y < b.y + b.height + padding && a.y + a.height + padding > b.y;

const anchorBox = (point, radius) => ({
  x: point.x - radius, y: point.y - radius, width: 2 * radius, height: 2 * radius
});

// All distances are in rendered pixels. Use the nearest edge of each label
// rather than its center, so a long label can still sit next to its own pin.
export const placeMapLabels = (items, viewport, {
  edge = 4, markerRadius = 4, labelGap = 3, maxLeader = 23, omitCrowded = false
} = {}) => {
  const blocked = [];
  const placed = [];
  const available = items.filter(({ anchor }) => anchor.x >= 0 && anchor.x <= viewport.width &&
    anchor.y >= 0 && anchor.y <= viewport.height);
  for (const item of available) {
    const { anchor, width, height } = item;
    if (width > viewport.width - edge * 2 || height > viewport.height - edge * 2) continue;
    const candidates = [];
    const add = (x, y, preference) => {
      const box = {
        x: clamp(x, edge, viewport.width - edge - width),
        y: clamp(y, edge, viewport.height - edge - height), width, height
      };
      const distance = toBox(anchor, box);
      if (distance > maxLeader || distance + .05 < markerRadius) return;
      // Never put the text physically over a pin, intentionally between pins
      // when the other one is closer, or on an already accepted label.
      if (available.some(({ anchor: other }) => intersects(box, anchorBox(other, markerRadius)) ||
        (other !== anchor && toBox(other, box) + .1 < distance))) return;
      if (blocked.some((other) => intersects(box, other, labelGap))) return;
      candidates.push({ box, score: distance * 3 + preference
        + Math.hypot(anchor.x - (box.x + width / 2), anchor.y - (box.y + height / 2)) * .12 });
    };
    for (const gap of [markerRadius + 2, markerRadius + 5, markerRadius + 9, markerRadius + 14, maxLeader]) {
      for (const align of [.5, .25, .75, 0, 1]) {
        const deviation = Math.abs(align - .5) * 7;
        add(anchor.x + gap, anchor.y - height * align, deviation);
        add(anchor.x - width - gap, anchor.y - height * align, deviation + .5);
        add(anchor.x - width * align, anchor.y - height - gap, deviation + 1);
        add(anchor.x - width * align, anchor.y + gap, deviation + 1.5);
      }
    }
    const best = candidates.reduce((best, next) => !best || next.score < best.score ? next : best, null);
    if (!best) {
      // The matching numbered pin remains visible if a very tightly zoomed
      // layout cannot hold another safe text label. Browse uses no pin numbers.
      if (!omitCrowded) placed.push({ item, box: null });
      continue;
    }
    blocked.push(best.box);
    placed.push({ item, box: best.box });
  }
  return placed;
};
