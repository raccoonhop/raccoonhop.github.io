'use strict';
// Oyun App Store'a çıkınca adresi buraya yaz: "Coming soon" yazıları indirme butonuna döner.
const STORE = '';

const $ = (s, r = document) => r.querySelector(s);
const all = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const noise = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

if (STORE) for (const el of all('.soon')) el.outerHTML = `<a class="get" href="${STORE}">Get it on the App Store</a>`;

// --- Bölüm: g çim, r yol, w su, p park, d park yolu, k scooter yolu ---
const KINDS = 'gggrgrrgwggrgrrggrgg' + 'ppdppkpwpp' + 'rgrrgggg' + 'rggrrggrggg';
const TURNS = { 4: 1, 9: 0, 12: -1, 16: 0, 18: 1, 23: 0, 29: -1, 31: 0 }; // satır: geçilecek sütun
const SNACKS = { 2: 'burger', 4: 'donut', 7: 'pizza', 10: 'taco', 12: 'cake', 15: 'cheese', 18: 'hotdog', 23: 'fish', 29: 'burger' };
const SKIPPED = 19, END = 35, DEN = 36; // atlanan konteyner, son adım, yemeklerin atıldığı konteyner
const STEP_PX = 72; // bir zıplama için gereken kaydırma
const kind = r => KINDS[r] || 'g';
const isRoad = r => 'rdk'.includes(kind(r));

const path = [{ c: 0, r: 0 }];
const colAt = { 0: 0 };
for (let r = 1, c = 0; r <= END; r++) {
  path.push({ c, r });
  while (r in TURNS && c !== TURNS[r]) path.push({ c: c += Math.sign(TURNS[r] - c), r });
  colAt[r] = c;
}
const LAST = path.length - 1;
const stepOf = r => r > END ? 999 : path.findIndex(p => p.r === r);
const snacks = Object.entries(SNACKS).map(([r, name]) => ({ name, r: +r, c: colAt[r], step: path.findIndex(p => p.r === +r && p.c === colAt[r]), pop: 0 }));

// Genişlik, hücre cinsinden.
const SIZE = { car: 1.75, car_blue: 1.75, taxi: 1.7, van: 1.85, truck: 2, scooter: 1.25, tree: 1.3, bush: 1, house_red: 1.8, house_blue: 1.9,
  lamp: .42, bench: 1.15, fence: 1.1, hydrant: .6, trashcan: .66, flowers: 1.1, picnic: 1.35, statue: .8, hedge: 1.35, dumpster: 1.42,
  burger: .58, pizza: .66, donut: .6, taco: .6, cake: .52, cheese: .58, hotdog: .68, fish: .7,
  raccoon_back: 1.08, raccoon_jump: 1.08, raccoon_side: 1.2, raccoon_cheer: 1.12, dog: 1.25, dog_run1: 1.35, dog_run2: 1.2 };
const TOWN = ['bush', 'trashcan', 'hydrant', 'fence', 'bench', 'lamp', 'house_red', 'house_blue', 'bush', 'flowers', 'fence', 'lamp'];
const PARK = ['tree', 'tree', 'flowers', 'picnic', 'statue', 'hedge', 'lamp', 'bench'];
const RIDES = ['car', 'taxi', 'car_blue', 'van', 'truck'];

const pics = {};
for (const name in SIZE) { pics[name] = new Image(); pics[name].src = `img/${name}.webp`; }

const stage = $('.stage'), view = $('.view'), canvas = $('canvas'), ctx = canvas.getContext('2d');
const hero = $('.hero'), hint = $('.hint');
const signs = all('.sign').map(el => ({ el, from: stepOf(+el.dataset.from), to: stepOf(+el.dataset.to) }));

let W, H, cell, midX, baseY, wide, lanes, quiet;
let at = 0, hop = null, cam = 0, seen = 0, lean = 0, leanV = 0, stash = 0, clock = 0;
let bits = [], notes = [];

function layout() {
  W = view.clientWidth; H = view.clientHeight;
  wide = W >= 900;
  cell = wide ? clamp(W / 16, 70, 92) : clamp(W / 7.2, 50, 74);
  midX = wide ? W * .66 : W / 2;
  baseY = H * (wide ? .7 : .73);
  const dpr = Math.min(devicePixelRatio || 1, W > 1500 ? 1.5 : 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  stage.style.height = `calc(100vh + ${LAST * STEP_PX}px + 70vh)`;
  quiet = { left: hero.offsetLeft - cell, right: hero.offsetLeft + hero.offsetWidth + cell * .6, low: wide ? -5 : Math.floor((baseY - hero.offsetTop - hero.offsetHeight) / cell) - 1, high: wide ? 5 : 12 };
  hint.style.left = midX + 'px'; hint.style.top = baseY + cell * .75 + 'px';
  const left = -midX / cell - 4, span = W / cell + 8;
  lanes = {};
  for (let r = 0; r < KINDS.length; r++) {
    if (kind(r) !== 'r' && kind(r) !== 'k') continue;
    const cars = [], bike = kind(r) === 'k';
    for (let x = left + noise(r, 1) * 3; x < left + span - 3; x += 4.6 + noise(r, x) * 3.4)
      cars.push({ x, name: bike ? 'scooter' : RIDES[Math.floor(noise(x, r) * RIDES.length)] });
    lanes[r] = { dir: noise(r, 7) < .5 ? -1 : 1, speed: (bike ? 2.6 : 1.7) + noise(r, 3) * 1.1, cars, left, span };
  }
}

const X = c => midX + c * cell;
const Y = r => baseY - (r - cam) * cell;
const place = () => { // rakunun şu anki yeri; zıplarken iki kare arası
  const a = path[at];
  if (!hop) return { c: a.c, r: a.r, k: 0 };
  const b = path[hop.to], k = clamp(hop.t, 0, 1);
  return { c: a.c + (b.c - a.c) * k, r: a.r + (b.r - a.r) * k, k };
};
const carried = () => snacks.filter(s => s.step <= at);
const doubled = () => path[at].r > SKIPPED;
const worth = n => n * (n + 1) / 2 * (doubled() ? 2 : 1); // oyundaki puan kuralı

function goalStep() {
  return Math.round(clamp(-stage.getBoundingClientRect().top / STEP_PX, 0, LAST));
}

function isClear(p) {
  const lane = lanes[p.r];
  return !lane || lane.cars.every(car => Math.abs(car.x - p.c) > SIZE[car.name] / 2 + .55);
}

function moveRaccoon(dt) {
  const goal = goalStep(), far = Math.abs(goal - at);
  if (calm || far > 14) { at = calm ? goal : goal - Math.sign(goal - at) * 5; hop = null; }
  if (!hop && at !== goal) {
    const to = at + Math.sign(goal - at);
    if (far > 4 || isClear(path[to])) hop = { to, t: 0 };
  }
  if (hop) {
    hop.t += dt / (.17 / (1 + far * .22));
    if (hop.t >= 1) land();
  }
}

function land() {
  const forward = hop.to > at, was = at;
  at = hop.to; hop = null;
  leanV += (noise(at, 5) < .5 ? -1 : 1) * (.9 + carried().length * .16);
  if (!forward) return;
  for (const s of snacks) if (s.step === at) s.pop = 1;
  if (path[at].r === SKIPPED + 1 && path[was].r === SKIPPED) notes.push({ text: 'x2', c: path[at].c, r: path[at].r + 1.9, age: 0, size: .8 });
}

function moveCars(dt) {
  const me = path[at], to = hop ? path[hop.to] : path[clamp(at + Math.sign(goalStep() - at), 0, LAST)];
  for (const r in lanes) {
    if (Math.abs(r - cam) > H / cell) continue;
    const { dir, speed, cars, left, span } = lanes[r];
    const here = +r === me.r ? me : +r === to.r ? to : null;
    for (const car of cars) {
      const half = SIZE[car.name] / 2, nose = car.x + dir * half;
      let pace = 1;
      if (here) { // rakun yoldaysa nazikçe dururlar
        const gap = (here.c - dir * .72 - nose) * dir;
        if (gap > -.15 && gap < 2.6) pace = clamp(gap / 1.3, 0, 1);
      }
      for (const other of cars) if (other !== car) {
        const gap = (other.x - dir * SIZE[other.name] / 2 - nose) * dir;
        if (gap > -1 && gap < 1.2) pace = Math.min(pace, clamp((gap - .3) / .9, 0, 1));
      }
      car.x += dir * speed * pace * dt;
      if ((car.x - left) * dir > (dir > 0 ? span : 0)) car.x -= dir * span;
    }
  }
}

function moveRest(dt) {
  leanV += (-70 * lean - 3.4 * leanV) * dt;
  lean += leanV * dt;
  for (const s of snacks) s.pop = Math.max(0, s.pop - dt * 4);
  const before = stash;
  stash = at === LAST ? stash + dt : 0;
  if (before < .75 && stash >= .75) {
    notes.push({ text: '+' + worth(snacks.length), c: path[LAST].c, r: DEN + 1.1, age: 0, size: 1.15 });
    for (let i = 0; i < 70; i++) {
      const a = Math.PI * (1 + Math.random()), v = 3 + Math.random() * 7;
      bits.push({ x: path[LAST].c, y: -DEN - .5, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 1.2, spin: Math.random() * 9, age: 0, color: ['#ffd659', '#ff851a', '#08ad80', '#8099ff', '#fff'][i % 5] });
    }
  }
  for (const b of bits) { b.age += dt; b.vy += 11 * dt; b.vx *= 1 - dt * 1.4; b.x += b.vx * dt; b.y += b.vy * dt; }
  bits = bits.filter(b => b.age < 2);
  for (const o of notes) o.age += dt;
  notes = notes.filter(o => o.age < 1.7);
}

// --- Çizim ---
const LOOK = { // [gündüz, gece]
  g0: [[115, 189, 89], [26, 69, 69]], g1: [[130, 201, 99], [31, 79, 77]], blade: [[87, 156, 69], [51, 110, 94]],
  p0: [[97, 179, 87], [36, 92, 56]], p1: [[112, 194, 97], [43, 105, 64]],
  r: [[110, 115, 138], [41, 43, 69]], d: [[204, 173, 130], [107, 87, 77]], k: [[194, 115, 107], [92, 51, 69]],
  w: [[61, 158, 224], [26, 69, 117]], wood: [[194, 138, 89], [158, 107, 69]], curb: [[209, 209, 222], [115, 120, 153]],
};
const NIGHT = [128, 140, 217], DUSK = [255, 219, 168]; // bütün sahnenin üstüne çarpılan ışık
let dusk = 0, night = 0;
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = (c, k = 1) => `rgb(${c.map(v => Math.round(clamp(v * k, 0, 255))).join()})`;
// Zemin sonradan gece ışığıyla çarpılacağı için gece rengi önceden bölünür.
const tone = (name, k) => rgb(mix(LOOK[name][0], LOOK[name][1].map((v, i) => v / NIGHT[i] * 255), night), k);

const glow = document.createElement('canvas');
glow.width = glow.height = 128;
{
  const g = glow.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(255,200,100,1)'); fade.addColorStop(.45, 'rgba(255,200,100,.3)'); fade.addColorStop(1, 'rgba(255,200,100,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
}
let lights = [];
const light = (x, y, size, power) => power > .02 && lights.push([x, y, size * cell, power]);

function draw(name, x, foot, { flip = 1, sx = 1, sy = 1, turn = 0, size = 1, shadow = true, dim = 1 } = {}) {
  const pic = pics[name];
  if (!pic.complete || !pic.naturalWidth) return 0;
  const w = SIZE[name] * cell * size, h = w * pic.naturalHeight / pic.naturalWidth;
  if (shadow) { ctx.fillStyle = 'rgba(18,20,41,.2)'; ctx.beginPath(); ctx.ellipse(x, foot - h * .02, w * .46, cell * .1, 0, 0, 7); ctx.fill(); }
  ctx.save();
  ctx.translate(x, foot); ctx.rotate(turn); ctx.scale(flip * sx, sy);
  ctx.globalAlpha = dim;
  ctx.drawImage(pic, -w / 2, -h, w, h);
  ctx.restore();
  return h;
}

function drawGround(r) {
  const k = kind(r), y = Y(r) - cell / 2, u = cell / 92, park = r >= 20 && r < 30;
  const fill = (color, top, height) => { ctx.fillStyle = color; ctx.fillRect(0, y + top, W, height); };
  fill(k === 'g' || k === 'p' ? tone(k + (r & 1)) : tone(k), 0, cell + 1);
  if (k === 'g' || k === 'p') {
    ctx.strokeStyle = tone('blade'); ctx.lineWidth = 3 * u; ctx.beginPath();
    for (let i = 0; i < W / 70; i++) {
      const x = noise(r, i) * W, f = y + (.2 + noise(i, r) * .7) * cell;
      ctx.moveTo(x - 4 * u, f - 9 * u); ctx.lineTo(x, f); ctx.lineTo(x + 4 * u, f - 10 * u);
    }
    ctx.stroke();
    if (park) for (let i = 0; i < W / 160; i++) // ateş böcekleri
      light(noise(r, i + 50) * W + Math.sin(clock * .7 + i) * 30, y + noise(i + 50, r) * cell + Math.sin(clock * 1.1 + i * 2) * 10, .22, (.5 + .5 * Math.sin(clock * 3 + i * 4 + r)) * (night + dusk * .4));
    return;
  }
  if (k === 'w') {
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 4 * u; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0; i < W / 120; i++) {
      const x = ((noise(r, i) * W + clock * 16) % (W + 60)) - 30, f = y + (.25 + noise(i, r) * .55) * cell;
      ctx.moveTo(x, f); ctx.lineTo(x + 26 * u, f);
    }
    ctx.stroke();
    const w = cell * 1.05, x = X(colAt[r]) - w / 2;
    ctx.fillStyle = tone('wood', .62); ctx.fillRect(x, y - 4 * u, w, cell + 14 * u);
    ctx.fillStyle = tone('wood');
    for (let i = 0; i < 5; i++) ctx.fillRect(x + 3 * u, y - 2 * u + i * cell / 5, w - 6 * u, cell / 5 - 4 * u);
  } else {
    if (isRoad(r + 1)) { ctx.fillStyle = 'rgba(255,255,255,.35)'; for (let x = 20; x < W; x += 74 * u) ctx.fillRect(x, y - 3 * u, 34 * u, 6 * u); }
    if (k === 'k') { ctx.fillStyle = 'rgba(255,255,255,.3)'; for (let x = 10; x < W; x += 58 * u) ctx.fillRect(x, y + cell / 2 - 2, 26 * u, 5 * u); }
  }
  if (!isRoad(r + 1)) { fill(tone('curb'), -6 * u, 12 * u); fill(tone('curb', .55), 6 * u, 5 * u); }
  if (!isRoad(r - 1)) fill(tone('curb'), cell - 10 * u, 12 * u);
}

function drawThings(r) {
  const k = kind(r), foot = Y(r) + cell * .36, left = Math.floor(-midX / cell) - 1, right = Math.ceil((W - midX) / cell) + 1;
  if (k === 'g' || k === 'p') {
    const list = k === 'p' ? PARK : TOWN, road = colAt[r] ?? 0, from = colAt[r - 1] ?? 0;
    for (let c = left; c <= right; c++) {
      if (c >= Math.min(road, from) - 1 && c <= Math.max(road, from) + 1 && r <= DEN + 1 && r > -2) continue;
      if ((r === SKIPPED && Math.abs(c - road - 2) < 2) || noise(r, c) > .27) continue;
      if (r >= quiet.low && r <= quiet.high && X(c) > quiet.left && X(c) < quiet.right) continue; // ilk ekranda yazıların arkası boş kalır
      const name = list[Math.floor(noise(c + 9, r) * list.length)];
      const h = draw(name, X(c), foot);
      if (name === 'lamp') light(X(c), foot - h * .78, 1.7, night * .85 + dusk * .3);
      if (name.startsWith('house')) { light(X(c), foot - h * .35, 1.5, night * .5); c++; }
    }
  }
  if (r === SKIPPED) {
    const x = X(colAt[r] + 2), used = path[at].r > SKIPPED;
    draw('dumpster', x, foot, { dim: used ? .55 : 1 });
    if (!used) light(x, foot - cell * .6, 1.8, .4);
  }
  if (r === DEN) {
    const bump = stash > .2 && stash < 1 ? Math.sin(stash * 40) * .05 : 0;
    light(X(colAt[END]), foot - cell * .6, 2.6, .55 + (stash ? .3 : 0));
    draw('dumpster', X(colAt[END]), foot, { sx: 1 + bump, sy: 1 - bump });
  }
  for (const s of snacks) if (s.r === r && s.step > at) draw(s.name, X(s.c), foot - cell * .06 - Math.abs(Math.sin(clock * 2.6 + r)) * cell * .07);
  if (lanes[r]) for (const car of lanes[r].cars) {
    draw(car.name, X(car.x), foot, { flip: lanes[r].dir, sy: 1 + Math.sin(clock * 16 + car.x) * .008 });
    light(X(car.x + lanes[r].dir * SIZE[car.name] * .52), foot - cell * .32, .9, night * .8);
  }
}

function drawText(text, x, y, size, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.font = `${size}px Lilita, sans-serif`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#121429'; ctx.lineWidth = size * .28; ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffd659'; ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
}

function drawRaccoon() {
  const p = place(), jump = Math.sin(p.k * Math.PI), x = X(p.c), foot = Y(p.r) + cell * .34;
  const side = hop && path[hop.to].c - path[at].c, done = at === LAST;
  ctx.fillStyle = 'rgba(18,20,41,.25)'; ctx.beginPath(); ctx.ellipse(x, foot, cell * .4 * (1 - jump * .3), cell * .1, 0, 0, 7); ctx.fill();
  const cheer = done ? Math.abs(Math.sin(clock * 6)) * .16 : 0;
  const top = foot - (jump * .34 + cheer) * cell;
  const h = draw(done ? 'raccoon_cheer' : side ? 'raccoon_side' : hop ? 'raccoon_jump' : 'raccoon_back', x, top,
    { flip: side < 0 ? -1 : 1, sx: 1 - jump * .06, sy: 1 + jump * .08, shadow: false });

  // Kule: her yemek bir alttakinin üstünde, eğim yukarı doğru artar.
  const pile = carried(), sway = lean * .16 + (calm ? 0 : Math.sin(clock * 2.3) * .004 * pile.length);
  let px = x, py = top - h * .86;
  pile.forEach((s, i) => {
    const pic = pics[s.name], tall = SIZE[s.name] * cell * pic.naturalHeight / (pic.naturalWidth || 1), turn = sway * (i + 1);
    let spot = { x: px, y: py, turn, size: 1 + s.pop * .45 };
    if (done) { // en üstteki önce uçar
      const k = clamp((stash - (pile.length - 1 - i) * .05) / .42, 0, 1);
      if (k >= 1) return;
      spot = { x: px + (X(colAt[END]) - px) * k, y: py + (Y(DEN) - cell * .1 - py) * k - Math.sin(k * Math.PI) * cell * 1.6, turn: turn + k * 5, size: 1 - k * .35 };
    }
    draw(s.name, spot.x, spot.y, { turn: spot.turn, size: spot.size, shadow: false });
    px += Math.sin(turn) * tall * .7; py -= Math.cos(turn) * tall * .7;
  });
  if (pile.length && !done) drawText('+' + worth(pile.length), px, py - cell * .3, cell * .42);
}

function drawDog() {
  const r = path[at].r;
  const lag = 8 - smooth(16, 22, cam) * 3.6 - smooth(22, 33, cam) * 2 + (at === LAST ? .3 : 0);
  if (lag > 7.8) return;
  const running = Math.abs(cam - r) > .04 || hop, frame = Math.floor(clock * 9) % 2;
  draw(!running ? 'dog' : frame ? 'dog_run1' : 'dog_run2', X(colAt[clamp(Math.round(cam - lag), 0, END)]), Y(cam - lag) + cell * .34 - (running && frame ? cell * .12 : 0));
}

function render() {
  dusk = smooth(16, 21, cam) * (1 - smooth(26, 31, cam)); night = smooth(26, 32, cam);
  lights = [];
  const low = Math.floor(cam - (H - baseY) / cell) - 1, high = Math.ceil(cam + baseY / cell) + 2;
  for (let r = high; r >= low; r--) drawGround(r);
  for (let r = high; r >= low; r--) drawThings(r);
  if (dusk + night > .01) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = rgb(mix(mix([255, 255, 255], DUSK, dusk), NIGHT, night)); ctx.fillRect(0, 0, W, H);
  }
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, y, size, power] of lights) { ctx.globalAlpha = power * .5; ctx.drawImage(glow, x - size, y - size, size * 2, size * 2); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  drawRaccoon();
  drawDog();
  for (const b of bits) {
    ctx.save(); ctx.translate(X(b.x), Y(0) + b.y * cell); ctx.rotate(b.spin * b.age); ctx.globalAlpha = clamp(2 - b.age, 0, 1);
    ctx.fillStyle = b.color; ctx.fillRect(-5, -3, 10, 6); ctx.restore();
  }
  for (const o of notes) drawText(o.text, X(o.c), Y(o.r) - o.age * cell * .5, cell * o.size * Math.min(1, o.age * 7), clamp((1.7 - o.age) * 2, 0, 1));
}

function moveSigns() {
  const out = clamp(seen / 2.5, 0, 1);
  hero.style.transform = `translateY(${-out * 140}px)`; hero.style.opacity = hint.style.opacity = 1 - out;
  hero.style.visibility = out >= 1 ? 'hidden' : '';
  for (const { el, from, to } of signs) {
    const come = clamp((from - seen) / 3, 0, 1), go = clamp((seen - to) / 1.6, 0, 1);
    el.style.visibility = come >= 1 || go >= 1 ? 'hidden' : 'visible';
    el.style.transform = `translateY(${-come * come * (el.offsetTop + el.offsetHeight + 20) + go * cell * 1.6}px)`;
    el.style.opacity = 1 - go;
  }
}

let last = 0, running = false;
function frame(now) {
  if (!running) return;
  const dt = Math.min((now - last) / 1000, .1);
  last = now; tick(dt);
  requestAnimationFrame(frame);
}
function tick(dt) {
  clock += dt;
  moveRaccoon(dt);
  if (!calm) moveCars(dt);
  moveRest(dt);
  const ease = calm ? 1 : 1 - Math.exp(-dt * 8), p = place();
  cam += (p.r - cam) * ease;
  seen += (at + (hop ? Math.sign(hop.to - at) * p.k : 0) - seen) * ease;
  moveSigns(); render();
}

layout();
addEventListener('resize', () => { layout(); if (calm) tick(0); });
if (calm) { // hareket istemeyenlere: yalnızca kaydırınca, animasyonsuz çizilir
  const still = () => { tick(0); if (at === LAST) stash = 9; };
  addEventListener('scroll', still, { passive: true });
  Promise.all(Object.values(pics).map(p => p.decode().catch(() => {}))).then(still);
} else new IntersectionObserver(([e]) => { // görünmeyince durur
  if (e.isIntersecting && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  running = e.isIntersecting;
}).observe(stage);

// --- Rakun geçidi ---
const CREW = [['raccoon', 'Bandit'], ['rusty', 'Rusty'], ['chef', 'Chef'], ['ninja', 'Ninja'], ['pirate', 'Pirate'], ['robot', 'Robot'], ['gold', 'Goldie'],
  ['cowboy', 'Cowboy'], ['detective', 'Detective'], ['viking', 'Viking'], ['wizard', 'Wizard'], ['astronaut', 'Astronaut'], ['dino', 'Dino'], ['vampire', 'Vampire'], ['rainbow', 'Rainbow']];
const FOODS = ['burger', 'donut', 'pizza', 'taco', 'cake', 'cheese', 'hotdog', 'fish'];
const march = CREW.map(([id, name], i) => `<li><div class="body" style="animation-delay:${-i * .13}s"><img class="snack" src="img/${FOODS[i % 8]}.webp" alt=""><img class="who" src="img/${id}_side.webp" alt=""></div>${name}</li>`).reverse().join('');
const dog = '<li class="last"><div class="body"><img class="who" src="img/dog_eat.webp" alt=""></div>The dog</li>';
$('.parade').innerHTML = dog + march + (calm ? '' : (dog + march).replaceAll('<li', '<li aria-hidden="true"'));

// --- Hediye ---
$('.can button').addEventListener('click', e => {
  const can = $('.can');
  if (can.classList.contains('done')) return;
  can.classList.add('done');
  e.currentTarget.setAttribute('aria-label', 'Gift opened');
  $('.can > p').textContent = '+20 food! Day 7 is the big one';
  if (calm) return;
  e.currentTarget.animate([{ transform: 'scale(1.18,.8)' }, { transform: 'scale(.92,1.12)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  FOODS.concat(FOODS).forEach((name, i) => {
    const pic = Object.assign(new Image(), { src: `img/${name}.webp`, alt: '', className: 'fly' });
    can.append(pic);
    const x = (i - 7.5) * 34 + Math.random() * 30, up = 150 + Math.random() * 150;
    pic.animate([
      { transform: 'translate(0,0) scale(.3)' },
      { transform: `translate(${x * .6}px,${-up}px) rotate(${x}deg) scale(1.1)`, easing: 'cubic-bezier(.5,0,.9,.6)', offset: .38 },
      { transform: `translate(${x * 1.5}px,420px) rotate(${x * 3}deg) scale(1)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.1,.7,.4,1)' }).onfinish = () => pic.remove();
  });
});
