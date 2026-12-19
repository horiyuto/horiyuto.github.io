const { abs, max, round } = Math;

export function box(c, color, x, y, w = 1, h = 1) {
  c.fillStyle = color;
  c.fillRect(round(x), round(y), round(w), round(h));
}

// Connected square pixels, including the ends of diagonal strokes.
export function stroke(c, color, size, x, y, ...points) {
  c.fillStyle = color;
  const edge = Math.floor(size / 2);
  for (let i = 0; i < points.length; i += 2) {
    const dx = points[i] - x, dy = points[i + 1] - y;
    const steps = max(1, Math.ceil(max(abs(dx), abs(dy))));
    for (let j = 0; j <= steps; j++) {
      c.fillRect(round(x + dx * j / steps) - edge, round(y + dy * j / steps) - edge, size, size);
    }
    x += dx;
    y += dy;
  }
}

export function sprite(c, palette, x, y, rows) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const color = palette[row[i]];
      if (color) box(c, color, x + i, y + j);
    }
  });
}

export function glow(c, color, x, y, radius) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  box(c, g, x - radius, y - radius, 2 * radius, 2 * radius);
}
