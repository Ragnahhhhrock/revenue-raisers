import { LENGTH, PATH, SPOTS, at, nearest } from './road.js';

const C = {
  ground: '#f3c766', patch: '#ecbb52', verge: '#dba63f', road: '#434a5e', line: '#fff6de',
  wall: '#fff3e0', leaf: '#3f9a78', leaf2: '#58b08a', trunk: '#8a5a3c', dark: '#262c3d', red: '#e5352b',
};
const ROOFS = ['#d9573c', '#c94b52', '#4f7fb5', '#e07b3a'];
const CARS = ['#fffaf0', '#e5352b', '#2f8fce', '#35b39a', '#ff8a3c', '#8d6fd1', '#c9d2dc'];
const WRECKS = [{ x: 9.7, y: 2.2, a: 0.5 }, { x: 6.3, y: 10.9, a: 1.1 }];

const PIN_HEIGHT = { sign: 2.3, bus: 2, tree: 2.6, bend1: 2.3, bend2: 2.3 };

const shades = new Map();
function shade(hex, f) {
  const key = hex + f.toFixed(2);
  if (!shades.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    shades.set(key, `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * f)).join()})`);
  }
  return shades.get(key);
}

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  const ground = document.createElement('canvas');
  const scenery = makeScenery();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, u = 20, ox = 0, oy = 0;
  let pops = [];

  const X = (x, y) => ox + (x - y) * u;
  const Y = (x, y, z = 0) => oy + (x + y) * u / 2 - z * u;

  function resize(top, bottom) {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = ground.width = W * dpr;
    canvas.height = ground.height = H * dpr;
    u = Math.min(W / 14.6, (H - top - bottom) / 20);
    ox = W / 2 - 1.5 * u;
    oy = top + (H - top - bottom) / 2 - 14.5 * u / 2 + u * 0.6;
    drawGround();
  }

  function drawGround() {
    const g = ground.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.ground;
    g.fillRect(0, 0, W, H);
    // From here on, draw flat shapes in tile units.
    g.setTransform(dpr * u, dpr * u / 2, -dpr * u, dpr * u / 2, dpr * ox, dpr * oy);
    g.fillStyle = C.patch;
    for (let i = -16; i < 32; i += 4) for (let j = -16; j < 32; j += 4)
      if (((i + j) / 4) % 2 === 0) g.fillRect(i, j, 4, 4);
    g.lineJoin = 'round';
    const road = (w, colour, dash = []) => {
      g.beginPath();
      PATH.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
      g.lineWidth = w; g.strokeStyle = colour; g.setLineDash(dash); g.stroke();
    };
    road(2.3, C.verge); road(1.72, C.line); road(1.6, C.road); road(0.06, C.line, [0.5, 0.45]);
    g.setLineDash([]);
    g.fillStyle = 'rgba(90,50,10,.16)';
    for (const o of scenery) {
      const r = o.size || 0.5;
      g.beginPath(); g.ellipse(o.x + r * 0.5, o.y - r * 0.1, r * 1.25, r * 0.8, 0, 0, 7); g.fill();
    }
  }

  function poly(points, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    points.forEach(([x, y, z], i) => i ? ctx.lineTo(X(x, y), Y(x, y, z)) : ctx.moveTo(X(x, y), Y(x, y, z)));
    ctx.closePath();
    ctx.fill();
  }

  // An upright block with any rotation. Only sides facing the viewer are drawn.
  function block(x, y, len, wid, z, h, colour, angle = 0, topColour = colour) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const p = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) =>
      [x + (a * len * c - b * wid * s) / 2, y + (a * len * s + b * wid * c) / 2]);
    for (let i = 0; i < 4; i++) {
      const a = p[i], b = p[(i + 1) % 4];
      const nx = b[1] - a[1], ny = a[0] - b[0], n = Math.hypot(nx, ny);
      if (nx + ny <= 0) continue;
      poly([[...a, z], [...b, z], [...b, z + h], [...a, z + h]], shade(colour, 0.76 - 0.1 * (nx - ny) / n));
    }
    poly(p.map(q => [...q, z + h]), topColour);
  }

  function ball(x, y, z, r, colour, light) {
    const px = X(x, y), py = Y(x, y, z);
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(px, py, r * u, 0, 7); ctx.fill();
    ctx.fillStyle = light; ctx.beginPath(); ctx.arc(px - r * u * 0.25, py - r * u * 0.28, r * u * 0.62, 0, 7); ctx.fill();
  }

  const art = {
    tree(o) {
      const k = o.k || 1;
      block(o.x, o.y, 0.14, 0.14, 0, 0.8 * k, C.trunk);
      ball(o.x, o.y, 1.15 * k, 0.52 * k, C.leaf, C.leaf2);
      ball(o.x + 0.25, o.y - 0.2, 1.5 * k, 0.36 * k, C.leaf, C.leaf2);
    },
    bush(o) { ball(o.x, o.y, 0.2, 0.28, C.leaf, C.leaf2); },
    house(o) {
      const { x, y } = o, a = 0.95, b = 0.75, h = 0.85, r = 1.45, e = 0.12;
      block(x, y, a * 2, b * 2, 0, h, C.wall);
      poly([[x + a, y - 0.2, 0], [x + a, y + 0.2, 0], [x + a, y + 0.2, 0.6], [x + a, y - 0.2, 0.6]], C.dark);
      for (const wx of [-0.5, 0.45])
        poly([[x + wx - 0.2, y + b, 0.3], [x + wx + 0.2, y + b, 0.3], [x + wx + 0.2, y + b, 0.65], [x + wx - 0.2, y + b, 0.65]], '#79b8d4');
      poly([[x - a - e, y - b - e, h], [x + a + e, y - b - e, h], [x + a + e, y, r], [x - a - e, y, r]], shade(o.roof, 0.8));
      poly([[x + a, y - b, h], [x + a, y + b, h], [x + a, y, r]], shade(C.wall, 0.68));
      poly([[x - a - e, y + b + e, h], [x + a + e, y + b + e, h], [x + a + e, y, r], [x - a - e, y, r]], o.roof);
    },
    verge(o) { block(o.x + 0.5, o.y, 0.5, 0.06, 0.55, 0.35, C.line); block(o.x + 0.5, o.y, 0.07, 0.07, 0, 0.55, C.trunk); },
    bus(o) {
      block(o.x, o.y + 0.3, 1.5, 0.08, 0, 0.95, '#79b8d4');
      block(o.x - 0.7, o.y, 0.08, 0.6, 0, 0.95, '#2f8fce');
      block(o.x, o.y + 0.1, 0.9, 0.22, 0.15, 0.1, C.trunk);
      block(o.x, o.y, 1.7, 0.85, 0.95, 0.12, '#2f8fce');
    },
    bins(o) {
      [['#35b39a', '#e5352b'], ['#3a4256', '#f3c766'], ['#3a4256', '#58b08a']].forEach(([body, lid], i) => {
        block(o.x, o.y - 0.4 + i * 0.4, 0.3, 0.3, 0, 0.5, body);
        block(o.x, o.y - 0.4 + i * 0.4, 0.35, 0.35, 0.5, 0.09, lid);
      });
    },
    sign(o) {
      for (const d of [-0.6, 0.6]) block(o.x, o.y + d, 0.1, 0.1, 0, 0.8, C.trunk);
      block(o.x, o.y, 0.12, 1.7, 0.8, 0.9, '#ff8a3c');
      poly([[o.x + 0.07, o.y - 0.7, 0.92], [o.x + 0.07, o.y + 0.7, 0.92], [o.x + 0.07, o.y + 0.7, 1.58], [o.x + 0.07, o.y - 0.7, 1.58]], C.line);
    },
    hedge(o) { block(o.x, o.y, 1.7, 0.45, 0, 0.6, C.leaf, 0, C.leaf2); },
    van(o) {
      block(o.x, o.y, 1.4, 0.62, 0.05, 0.16, C.dark);
      block(o.x - 0.12, o.y, 1.15, 0.62, 0.2, 0.68, '#fffaf0');
      block(o.x + 0.58, o.y, 0.28, 0.6, 0.2, 0.36, '#fffaf0', 0, '#79b8d4');
    },
    bend(o) {
      const { x, y } = o;
      block(x, y, 0.07, 0.07, 0, 0.6, C.dark);
      const px = X(x, y), py = Y(x, y, 0.95), r = u * 0.42;
      ctx.fillStyle = '#ffd21f'; ctx.strokeStyle = C.dark; ctx.lineWidth = u * 0.07;
      ctx.beginPath(); ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - r * 0.2, py + r * 0.45); ctx.lineTo(px - r * 0.2, py - r * 0.1); ctx.lineTo(px + r * 0.3, py - r * 0.1); ctx.stroke();
    },
    camera(o) {
      block(o.x, o.y, 0.1, 0.1, 0, o.z, C.dark);
      block(o.x, o.y, 0.34, 0.3, o.z, 0.3, o.ready ? C.dark : '#8a90a0');
      const px = X(o.x, o.y + 0.15), py = Y(o.x, o.y + 0.15, o.z + 0.15);
      ctx.fillStyle = o.ready ? C.red : '#fff'; ctx.beginPath(); ctx.arc(px, py, u * 0.09, 0, 7); ctx.fill();
    },
    car(o) {
      const { x, y, a } = o;
      block(x, y, 0.92, 0.46, 0.03, 0.12, C.dark, a);
      block(x, y, 0.94, 0.46, 0.13, 0.17, o.colour, a);
      const c = Math.cos(a), s = Math.sin(a);
      block(x - c * 0.06, y - s * 0.06, 0.5, 0.4, 0.3, 0.16, '#5f7f9c', a, o.colour);
      if (o.braking) for (const d of [-0.15, 0.15]) {
        ctx.fillStyle = '#ff2a1f';
        ctx.beginPath(); ctx.arc(X(x - c * 0.47 - s * d, y - s * 0.47 + c * d), Y(x - c * 0.47 - s * d, y - s * 0.47 + c * d, 0.24), u * 0.075, 0, 7); ctx.fill();
      }
    },
    wreck(o) {
      art.car(o);
      for (let i = 0; i < 3; i++) {
        const k = still ? i / 3 : (o.time * 0.5 + i / 3) % 1;
        ctx.globalAlpha = 0.6 * (1 - k);
        ctx.fillStyle = '#5b6070';
        ctx.beginPath(); ctx.arc(X(o.x, o.y) + Math.sin(k * 5 + i) * u * 0.2, Y(o.x, o.y, 0.5 + k * 1.8), u * (0.14 + k * 0.35), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };

  function draw(g, now, dt) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ground, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const items = scenery.slice();
    for (const cam of g.cameras) {
      const spot = SPOTS.find(s => s.id === cam.spot);
      if (!spot) continue;
      // Visible cameras stand tall. Sneaky ones stay low beside their cover.
      const side = 0.55;
      const alongX = !['bins', 'sign'].includes(spot.id);
      items.push({
        kind: 'camera', x: spot.x + (alongX ? side : 0), y: spot.y + (alongX ? 0 : side + 0.3),
        z: [1, 0.6, 0.35, 0.2][spot.sneak], ready: cam.setup === 0,
      });
    }
    for (const c of g.cars) {
      const p = at(c.dir ? LENGTH - c.p : c.p);
      const a = p.angle + (c.dir ? Math.PI : 0);
      items.push({ kind: 'car', x: p.x + Math.sin(a) * 0.38, y: p.y - Math.cos(a) * 0.38, a, colour: CARS[c.look % CARS.length], braking: c.braking });
    }
    for (const w of g.wrecks) {
      const p = WRECKS[w.bend];
      items.push({ kind: 'wreck', x: p.x, y: p.y, a: p.a + w.look % 3, colour: CARS[w.look % CARS.length], time: now });
    }
    items.sort((a, b) => a.x + a.y - b.x - b.y);
    for (const o of items) art[o.kind](o);

    ctx.textAlign = 'center';
    for (const p of pops) {
      p.age += dt;
      const spot = SPOTS.find(s => s.id === p.spot), x = X(spot.x, spot.y), y = Y(spot.x, spot.y);
      const road = at(spot.s), rx = X(road.x, road.y), ry = Y(road.x, road.y, 0.3);
      if (p.age < 0.14 && !still) {
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.beginPath(); ctx.moveTo(x, y - u * 0.4); ctx.lineTo(rx - u, ry + u * 0.4); ctx.lineTo(rx + u, ry - u * 0.4); ctx.fill();
      }
      ctx.globalAlpha = Math.min(1, (1.3 - p.age) * 3);
      const ty = ry + u * 0.9 - (still ? 0 : p.age * 14);
      ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = C.dark; ctx.fillStyle = '#fff';
      ctx.font = '800 19px Overpass, sans-serif';
      ctx.strokeText(`$${p.amount}`, rx, ty); ctx.fillText(`$${p.amount}`, rx, ty);
      ctx.font = '700 13px Overpass, sans-serif'; ctx.fillStyle = '#ffd21f';
      ctx.strokeText(`${p.over} over`, rx, ty + 15); ctx.fillText(`${p.over} over`, rx, ty + 15);
      ctx.globalAlpha = 1;
    }
    pops = pops.filter(p => p.age < 1.3);
  }

  return {
    resize, draw,
    pop: e => pops.push({ ...e, age: 0 }),
    clear: () => { pops = []; },
    pin: spot => ({ x: Math.max(28, Math.min(W - 28, X(spot.x, spot.y))), y: Y(spot.x, spot.y, PIN_HEIGHT[spot.id] || 1.6) }),
  };
}

function makeScenery() {
  let seed = 11;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const list = SPOTS.map(s => ({ kind: s.sneak ? s.id : 'bend', id: s.id, x: s.x, y: s.y, size: 0.6 }));
  const clear = (x, y, road, gap) =>
    // Also check behind, so tall things never cover the road.
    [0, 1, 2].every(k => nearest(x - k, y - k).d > road) &&
    list.every(o => Math.hypot(o.x - x, o.y - y) > gap + (o.kind === 'house' ? 0.9 : 0));
  for (let i = 0; i < 900 && list.length < 150; i++) {
    const x = -17 + rnd() * 48, y = -17 + rnd() * 48;
    if (Math.abs(x - y - 1.5) > 22) continue;
    if (i < 260) { if (clear(x, y, 2.2, 2.4)) list.push({ kind: 'house', x, y, size: 1.2, roof: ROOFS[i % 4] }); }
    else if (i % 4 === 0) { if (clear(x, y, 1.4, 0.9)) list.push({ kind: 'bush', x, y, size: 0.3 }); }
    else if (clear(x, y, 1.7, 1.2)) list.push({ kind: 'tree', x, y, k: 0.8 + rnd() * 0.5 });
  }
  return list;
}
