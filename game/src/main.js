'use strict';
/* Ashen Banner — a complete turn-based squad tactics game.
   Four heroes, three missions, terrain that matters, abilities with
   cooldowns, and an enemy AI that hunts, takes cover and focus-fires.
   All art is drawn on the canvas; all sound is synthesised. */
(() => {
const $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const W = 10, H = 8, TILE = 80;
const params = new URLSearchParams(location.search);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const key = (x, y) => x + ',' + y;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const inBoard = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

/* deterministic RNG (mulberry32) so a mission replays fairly */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function tileHash(x, y, salt) { let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const G = {
  screen: 'menu', missionIdx: 0, map: [], units: [], round: 1, phase: 'player',
  selectedId: null, mode: 'move', hover: null, cursor: { x: 0, y: 0 },
  score: 0, kills: 0, busy: false, over: false, startedAt: 0,
  particles: [], floaters: [], projectiles: [], shake: 0, time: 0,
  seed: 20261213, rng: makeRng(20261213), dmgBonus: 0,
  unlocked: clamp(parseInt(localStorage.getItem('ashen-banner-unlocked') || '0', 10) || 0, 0, 2),
  cleared: JSON.parse(localStorage.getItem('ashen-banner-cleared') || '[]'),
  best: parseInt(localStorage.getItem('ashen-banner-best') || '0', 10) || 0,
};
let uidSeq = 1;

const mission = () => AB.MISSIONS[G.missionIdx];
const tileAt = (x, y) => inBoard(x, y) ? G.map[y][x] : '#';
const terrainAt = (x, y) => AB.TERRAIN[tileAt(x, y)];
const unitAt = (x, y) => G.units.find(u => u.alive && u.x === x && u.y === y) || null;
const byId = id => G.units.find(u => u.id === id) || null;
const heroes = () => G.units.filter(u => u.side === 'hero');
const enemies = () => G.units.filter(u => u.side === 'enemy');
const selected = () => byId(G.selectedId);
const rngInt = (a, b) => a + Math.floor(G.rng() * (b - a + 1));

function log(msg, cls = '') {
  const li = document.createElement('li');
  li.textContent = msg; if (cls) li.className = cls;
  const list = $('log'); list.prepend(li);
  while (list.children.length > 40) list.lastChild.remove();
}
function ribbon(main, sub = '') {
  const r = $('phase-ribbon');
  r.innerHTML = main + (sub ? `<small>${sub}</small>` : '');
  r.classList.remove('hidden');
  r.style.animation = 'none'; void r.offsetWidth; r.style.animation = '';
  setTimeout(() => r.classList.add('hidden'), 1550);
}

/* ---------------- setup ---------------- */
function makeUnit(side, spec, x, y, kind, name) {
  return { id: uidSeq++, side, kind, name, cls: spec.cls, color: spec.color, dark: spec.dark,
    hp: spec.hp, maxHp: spec.hp, move: spec.move, dmg: spec.dmg, range: spec.range.slice(),
    acc: spec.acc, x, y, px: x * TILE + TILE / 2, py: y * TILE + TILE / 2,
    ap: 2, cds: {}, burn: 0, stun: 0, mark: 0, alive: true, flash: 0, lunge: 0,
    abilities: spec.abilities || [], scoreVal: spec.score || 0, blurb: spec.blurb || '' };
}
function loadMission(idx, previewOnly = false) {
  G.missionIdx = idx;
  const m = mission();
  G.map = m.map.map(row => row.split(''));
  G.units = []; uidSeq = 1;
  m.heroes.forEach(([x, y], i) => {
    const h = AB.HEROES[i];
    const u = makeUnit('hero', h, x, y, h.id, h.name);
    u.dmg += G.dmgBonus; G.units.push(u);
  });
  const nameCount = {};
  m.enemies.forEach(([kind, x, y]) => {
    const spec = AB.ENEMIES[kind];
    const n = nameCount[kind] = (nameCount[kind] || 0) + 1;
    const names = AB.ENEMY_NAMES[kind];
    const name = names[(n - 1) % names.length] + (n > names.length ? ' ' + n : '');
    G.units.push(makeUnit('enemy', spec, x, y, kind, name));
  });
  G.round = 1; G.phase = 'player'; G.over = false; G.busy = false;
  G.mode = 'move'; G.hover = null;
  G.seed = (parseInt(params.get('seed') || '0', 10) || (20261213 + idx * 7919));
  G.rng = makeRng(G.seed);
  $('seed-label').textContent = G.seed;
  $('mission-banner').textContent = previewOnly ? 'Raise the banner' : m.name;
  $('objective').textContent = m.objective;
  selectUnit(heroes()[0], true);
  updatePanel();
}
function startMission(idx) {
  G.screen = 'battle'; G.score = 0; G.kills = 0; G.dmgBonus = idx; /* veterans hit harder */
  G.startedAt = Date.now();
  hideOverlay();
  loadMission(idx);
  $('log').innerHTML = '';
  log(mission().brief, 'sys');
  log('Your move. Blue tiles are reachable; red rings are in weapon range.', 'sys');
  ribbon(mission().name.split('·')[1].trim().toUpperCase(), 'round 1 — your move');
  AB.Audio.play('turn');
  canvas.focus();
}

/* ---------------- rules ---------------- */
function losClear(x1, y1, x2, y2) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(x1 + (x2 - x1) * i / steps);
    const y = Math.round(y1 + (y2 - y1) * i / steps);
    if ((x !== x2 || y !== y2) && tileAt(x, y) === '#') return false;
  }
  return true;
}
function reachable(unit) {
  /* Dijkstra over terrain costs; allies may be passed, foes block. */
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const queue = [best.get(key(unit.x, unit.y))];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const t = terrainAt(x, y);
      if (t.cost > 90) continue;
      const occ = unitAt(x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.move) continue;
      const prev = best.get(key(x, y));
      if (!prev || cost < prev.cost) {
        const node = { x, y, cost, path: cur.path.concat([{ x, y }]) };
        best.set(key(x, y), node); queue.push(node);
      }
    }
  }
  for (const [k, node] of [...best]) {
    const occ = unitAt(node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}
function canTarget(att, tx, ty, range) {
  const d = Math.abs(att.x - tx) + Math.abs(att.y - ty);
  if (d < range[0] || d > range[1]) return false;
  if (d > 1 && !losClear(att.x, att.y, tx, ty)) return false;
  return true;
}
function hitChance(att, def, ignoreCover = false) {
  let c = att.acc;
  if (tileAt(att.x, att.y) === 'H') c += 10;
  if (!ignoreCover) c -= terrainAt(def.x, def.y).cover;
  if (tileAt(def.x, def.y) === 'H' && tileAt(att.x, att.y) !== 'H') c -= 5;
  return clamp(c, 30, 98);
}
function damageRoll(att, base) {
  let dmg = base + rngInt(-2, 2);
  if (tileAt(att.x, att.y) === 'H') dmg += 2;
  const crit = G.rng() < 0.10;
  if (crit) dmg = Math.round(dmg * 1.5);
  return { dmg: Math.max(1, dmg), crit };
}
function floater(x, y, text, color, big = false) {
  G.floaters.push({ x: x * TILE + TILE / 2, y: y * TILE + 18, text, color, big, t: 0 });
}
function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.9);
    G.particles.push({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.55 + Math.random() * 0.5, t: 0, color, r: 2 + Math.random() * 3 });
  }
}
function applyDamage(target, amount, sourceName, opts = {}) {
  if (!target.alive) return 0;
  let total = amount + (target.mark > 0 && !opts.noMark ? 4 : 0);
  target.hp -= total; target.flash = 1;
  floater(target.x, target.y, (opts.crit ? 'CRIT ' : '') + '−' + total, opts.crit ? '#ffd34c' : '#ff8a7a', opts.crit);
  burst(target.x, target.y, opts.color || '#e05252', opts.crit ? 26 : 15);
  if (target.hp <= 0) {
    target.hp = 0; target.alive = false;
    burst(target.x, target.y, target.color, 34, 180);
    floater(target.x, target.y, 'FALLEN', '#ffffff', true);
    AB.Audio.play('death');
    if (target.side === 'enemy') { G.kills++; G.score += target.scoreVal; log(`${target.name} falls. +${target.scoreVal} renown.`, 'good'); }
    else log(`${target.name} has fallen!`, 'bad');
  } else if (sourceName) {
    log(`${sourceName} hits ${target.name} for ${total}.`, target.side === 'hero' ? 'bad' : 'good');
  }
  updatePanel();
  return total;
}
function applyHeal(target, amount, sourceName) {
  if (!target.alive) return;
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  floater(target.x, target.y, '+' + healed, '#9fe08a', healed >= 10);
  burst(target.x, target.y, '#9fe08a', 14, 80);
  log(`${sourceName} restores ${healed} to ${target.name}.`, 'good');
  updatePanel();
}
async function projectile(att, tx, ty, kind) {
  const p = { x1: att.px, y1: att.py - 14, x2: tx * TILE + TILE / 2, y2: ty * TILE + TILE / 2 - 10,
    t: 0, dur: kind === 'magic' ? 0.34 : 0.26, kind };
  G.projectiles.push(p);
  await sleep(p.dur * 1000);
  G.projectiles = G.projectiles.filter(q => q !== p);
}
async function animateMove(unit, path) {
  AB.Audio.play('move');
  for (const step of path) {
    const sx = unit.px, sy = unit.py;
    const ex = step.x * TILE + TILE / 2, ey = step.y * TILE + TILE / 2;
    const t0 = performance.now(), dur = 150;
    while (performance.now() - t0 < dur) {
      const k = (performance.now() - t0) / dur;
      unit.px = sx + (ex - sx) * k; unit.py = sy + (ey - sy) * k - Math.sin(k * Math.PI) * 5;
      await sleep(16);
    }
    unit.px = ex; unit.py = ey; unit.x = step.x; unit.y = step.y;
  }
}
async function strike(att, def, opts = {}) {
  /* one weapon attack (or a damaging ability with fixed base) */
  const ranged = dist(att, def) > 1;
  if (ranged) { AB.Audio.play(opts.sound || (att.kind === 'wren' || att.kind === 'archer' ? 'bow' : 'magic'));
    await projectile(att, def.x, def.y, opts.proj || (att.kind === 'wren' || att.kind === 'archer' ? 'arrow' : 'magic')); }
  else { AB.Audio.play('swing'); att.lunge = 1; await sleep(170); }
  const chance = opts.autoHit ? 100 : hitChance(att, def, opts.ignoreCover);
  if (G.rng() * 100 >= chance) {
    floater(def.x, def.y, 'MISS', '#cfc4a8'); AB.Audio.play('miss');
    log(`${att.name} misses ${def.name} (${chance}% to hit).`);
    return { hit: false };
  }
  const { dmg, crit } = damageRoll(att, opts.base != null ? opts.base : att.dmg);
  AB.Audio.play(crit ? 'crit' : 'hit');
  if (crit) G.shake = Math.max(G.shake, 5);
  applyDamage(def, dmg, att.name, { crit, color: opts.color });
  if (opts.onHit && def.alive) opts.onHit(def);
  return { hit: true, dmg, crit };
}
async function blast(att, tx, ty, base, opts = {}) {
  AB.Audio.play(opts.sound || 'boom');
  await projectile(att, tx, ty, 'magic');
  G.shake = Math.max(G.shake, 7);
  burst(tx, ty, opts.color || '#f2762e', 40, 220);
  const targets = G.units.filter(u => u.alive && u.side !== att.side &&
    Math.abs(u.x - tx) + Math.abs(u.y - ty) <= 1);
  if (!targets.length) log(`${att.name} blasts empty ground.`);
  for (const t of targets) {
    const { dmg, crit } = damageRoll(att, base);
    applyDamage(t, dmg, att.name, { crit, color: opts.color });
    if (opts.burn && t.alive) { t.burn = Math.max(t.burn, 2); floater(t.x, t.y, 'BURNING', '#ffb27a'); }
  }
  await sleep(260);
}

/* ---------------- player orders ---------------- */
function selectUnit(unit, silent = false) {
  if (!unit) return;
  G.selectedId = unit.id; G.mode = 'move';
  G.cursor = { x: unit.x, y: unit.y };
  if (!silent) AB.Audio.play('select');
  updatePanel();
}
function abilityOf(unit, id) { return unit.abilities.find(a => a.id === id); }
function abilityReady(unit, ab) { return unit.ap > 0 && !(unit.cds[ab.id] > 0); }

async function playerMove(unit, node) {
  G.busy = true; unit.ap--;
  await animateMove(unit, node.path);
  G.busy = false; G.mode = 'move';
  log(`${unit.name} moves to ${terrainAt(unit.x, unit.y).name.toLowerCase()}.`);
  afterPlayerAction(unit);
}
async function playerAttack(unit, target) {
  G.busy = true; unit.ap--;
  await strike(unit, target);
  G.busy = false; G.mode = 'move';
  afterPlayerAction(unit);
}
async function playerAbility(unit, ab, tx, ty) {
  const target = unitAt(tx, ty);
  G.busy = true; unit.ap--; unit.cds[ab.id] = ab.cd + 1; /* ticks down at round start */
  log(`${unit.name} uses ${ab.name}.`, 'sys');
  if (ab.id === 'bash') await strike(unit, target, { base: 6, onHit: d => {
    d.stun = 1; floater(d.x, d.y, 'STUNNED', '#c9bfff', true); AB.Audio.play('stun'); } });
  else if (ab.id === 'rally') {
    AB.Audio.play('heal'); burst(unit.x, unit.y, '#e8b64c', 30, 150);
    heroes().filter(h => h.alive && dist(h, unit) <= 2)
      .forEach(h => { h.burn = 0; applyHeal(h, 5, unit.name); });
  }
  else if (ab.id === 'volley') await blast(unit, tx, ty, 6, { sound: 'bow', color: '#ffd34c' });
  else if (ab.id === 'mark') {
    AB.Audio.play('bow'); await projectile(unit, tx, ty, 'arrow');
    target.mark = 2; floater(tx, ty, 'MARKED +4', '#ff9ec4', true);
    log(`${target.name} is marked — every hit on it deals +4.`, 'good');
  }
  else if (ab.id === 'fireball') await blast(unit, tx, ty, 9, { burn: true });
  else if (ab.id === 'immolate') await strike(unit, target, { base: 5, sound: 'magic', onHit: d => {
    d.burn = Math.max(d.burn, 2); floater(d.x, d.y, 'BURNING', '#ffb27a'); } });
  else if (ab.id === 'mend') { AB.Audio.play('heal'); applyHeal(target, 12, unit.name); }
  else if (ab.id === 'smite') await strike(unit, target,
    { base: 11, autoHit: true, ignoreCover: true, sound: 'magic', color: '#ffe9a8' });
  G.busy = false; G.mode = 'move';
  afterPlayerAction(unit);
}
function afterPlayerAction(unit) {
  updatePanel();
  if (checkEnd()) return;
  if (unit.ap <= 0 || !unit.alive) {
    const next = heroes().find(h => h.alive && h.ap > 0);
    if (next) selectUnit(next, true);
    else log('Every hero has acted — end the turn when ready.', 'sys');
  }
  updatePanel();
}
function validAbilityTarget(unit, ab, x, y) {
  if (!canTarget(unit, x, y, ab.range)) return false;
  const t = unitAt(x, y);
  if (ab.target === 'enemy') return !!t && t.side === 'enemy';
  if (ab.target === 'ally') return !!t && t.side === 'hero';
  if (ab.target === 'tile') return tileAt(x, y) !== '#' && tileAt(x, y) !== '~';
  return x === unit.x && y === unit.y;
}
async function handleTileClick(x, y) {
  if (G.screen !== 'battle' || G.busy || G.over || G.phase !== 'player') return;
  AB.Audio.unlock();
  const unit = selected();
  const clicked = unitAt(x, y);
  if (clicked && clicked.side === 'hero' && G.mode === 'move') { selectUnit(clicked); return; }
  if (!unit || !unit.alive || unit.ap <= 0) { AB.Audio.play('denied'); return; }
  if (G.mode === 'attack') {
    if (clicked && clicked.side === 'enemy' && canTarget(unit, x, y, unit.range)) return playerAttack(unit, clicked);
    AB.Audio.play('denied'); return;
  }
  if (G.mode !== 'move') {
    const ab = abilityOf(unit, G.mode);
    if (ab && validAbilityTarget(unit, ab, x, y)) return playerAbility(unit, ab, x, y);
    AB.Audio.play('denied'); return;
  }
  /* move mode: striking a foe in range is a valid click too */
  if (clicked && clicked.side === 'enemy') {
    if (canTarget(unit, x, y, unit.range)) return playerAttack(unit, clicked);
    log(`${clicked.name} is out of ${unit.name}’s reach — move closer or pick a longer-ranged order.`);
    AB.Audio.play('denied'); return;
  }
  const node = reachable(unit).get(key(x, y));
  if (node && node.path.length) return playerMove(unit, node);
  AB.Audio.play('denied');
}

/* ---------------- enemy AI ---------------- */
function expectedDamage(att, def, fromX = att.x, fromY = att.y) {
  const probe = { ...att, x: fromX, y: fromY };
  return hitChance(probe, def) / 100 * (att.dmg + (def.mark > 0 ? 4 : 0));
}
function bestTargetFrom(att, x, y) {
  let best = null, bestScore = -1;
  for (const h of heroes().filter(h => h.alive)) {
    const d = Math.abs(x - h.x) + Math.abs(y - h.y);
    if (d < att.range[0] || d > att.range[1]) continue;
    if (d > 1 && !losClear(x, y, h.x, h.y)) continue;
    let s = expectedDamage(att, h, x, y);
    if (h.hp <= att.dmg + 2) s += 14;              /* finish the wounded */
    if (h.kind === 'mira') s += 2.5;               /* silence the healer */
    s += (1 - h.hp / h.maxHp) * 4;                 /* focus fire */
    if (s > bestScore) { bestScore = s; best = h; }
  }
  return best ? { target: best, score: bestScore } : null;
}
function aiChooseTile(att) {
  const tiles = reachable(att);
  let best = null, bestScore = -Infinity;
  for (const node of tiles.values()) {
    let s = 0;
    const shot = bestTargetFrom(att, node.x, node.y);
    if (shot) s += 40 + shot.score * 3;
    const t = tileAt(node.x, node.y);
    s += terrainAt(node.x, node.y).cover * 0.22;   /* take cover */
    if (t === 'H') s += 6;                          /* take the hill */
    if (t === '*') s -= 16;                         /* do not stand in fire */
    const nearest = Math.min(...heroes().filter(h => h.alive)
      .map(h => Math.abs(node.x - h.x) + Math.abs(node.y - h.y)));
    s -= nearest * 2.2;                             /* close the distance */
    if (att.range[0] > 1) {                         /* ranged units keep spacing */
      const adjacent = heroes().filter(h => h.alive &&
        Math.abs(node.x - h.x) + Math.abs(node.y - h.y) <= 1).length;
      s -= adjacent * 9;
      if (nearest >= att.range[0] && nearest <= att.range[1]) s += 5;
    }
    s -= node.cost * 0.15;
    if (s > bestScore) { bestScore = s; best = node; }
  }
  return best;
}
async function enemySpecial(att) {
  /* returns true if a special order was used */
  const aliveHeroes = heroes().filter(h => h.alive);
  if (att.kind === 'cultist' && !(att.cds.immolate > 0)) {
    const t = aliveHeroes.filter(h => !h.burn && canTarget(att, h.x, h.y, [1, 3]))
      .sort((a, b) => a.hp - b.hp)[0];
    if (t && G.rng() < 0.8) { att.cds.immolate = 3; att.ap--;
      log(`${att.name} immolates ${t.name}.`, 'bad');
      await strike(att, t, { base: 5, sound: 'magic', onHit: d => { d.burn = Math.max(d.burn, 2); } });
      return true; }
  }
  if (att.kind === 'archer' && !(att.cds.volley > 0)) {
    for (const h of aliveHeroes) {
      const cluster = aliveHeroes.filter(o => Math.abs(o.x - h.x) + Math.abs(o.y - h.y) <= 1);
      if (cluster.length >= 2 && canTarget(att, h.x, h.y, [2, 4])) {
        att.cds.volley = 4; att.ap--;
        log(`${att.name} looses a volley into the squad!`, 'bad');
        await blast(att, h.x, h.y, 6, { sound: 'bow', color: '#c9bfff' });
        return true;
      }
    }
  }
  if (att.kind === 'boss' && !(att.cds.slam > 0)) {
    const near = aliveHeroes.filter(h => dist(att, h) <= 1);
    if (near.length >= 2 || (near.length === 1 && near[0].hp <= 13)) {
      att.cds.slam = 3; att.ap--;
      log('The Ashen King slams his burning blade down!', 'bad');
      await blast(att, att.x, att.y, 10, { color: '#e03e2d' });
      return true;
    }
  }
  if (att.kind === 'brute' && !(att.cds.bash > 0)) {
    const t = aliveHeroes.find(h => dist(att, h) === 1 && !h.stun);
    if (t && G.rng() < 0.45) { att.cds.bash = 3; att.ap--;
      log(`${att.name} shield-bashes ${t.name}.`, 'bad');
      await strike(att, t, { base: 6, onHit: d => { d.stun = 1; floater(d.x, d.y, 'STUNNED', '#c9bfff', true); } });
      return true; }
  }
  return false;
}
async function enemyAct(att) {
  if (!att.alive) return;
  tickStartOfTurn(att);
  if (!att.alive || checkEnd()) return;
  if (att.stun > 0) { att.stun = 0; att.ap = 0;
    floater(att.x, att.y, 'STUNNED', '#c9bfff'); log(`${att.name} is stunned and loses its turn.`, 'good');
    await sleep(420); return; }
  att.ap = 2;
  while (att.ap > 0 && att.alive && !G.over) {
    if (await enemySpecial(att)) { await sleep(220); if (checkEnd()) return; continue; }
    const shot = bestTargetFrom(att, att.x, att.y);
    if (shot) {
      att.ap--;
      await strike(att, shot.target);
      await sleep(240);
      if (checkEnd()) return;
      continue;
    }
    const node = aiChooseTile(att);
    if (!node || !node.path.length) { att.ap = 0; break; }
    att.ap--;
    await animateMove(att, node.path);
    await sleep(160);
  }
}
function tickStartOfTurn(unit) {
  if (tileAt(unit.x, unit.y) === '*') {
    floater(unit.x, unit.y, 'EMBER −3', '#ffb27a');
    log(`${unit.name} stands in an ember vent and burns.`, unit.side === 'hero' ? 'bad' : 'good');
    applyDamage(unit, 3, null, { noMark: true, color: '#f2762e' });
  }
  if (unit.alive && unit.burn > 0) {
    unit.burn--;
    floater(unit.x, unit.y, 'BURN −4', '#ffb27a');
    applyDamage(unit, 4, null, { noMark: true, color: '#f2762e' });
    log(`${unit.name} burns.`, unit.side === 'hero' ? 'bad' : 'good');
  }
}
async function endTurn() {
  if (G.screen !== 'battle' || G.busy || G.over || G.phase !== 'player') return;
  G.busy = true; G.phase = 'enemy'; G.mode = 'move';
  ribbon('ENEMY TURN', 'hold the line');
  AB.Audio.play('enemyTurn');
  log('— Enemy turn —', 'sys');
  updatePanel();
  await sleep(650);
  for (const e of enemies()) {
    await enemyAct(e);
    if (G.over) { G.busy = false; return; }
  }
  G.round++;
  G.phase = 'player';
  for (const u of G.units) {
    if (!u.alive) continue;
    for (const k in u.cds) if (u.cds[k] > 0) u.cds[k]--;
    if (u.mark > 0) u.mark--;
    if (u.side === 'hero') u.ap = 2;
  }
  for (const h of heroes().filter(h => h.alive)) {
    tickStartOfTurn(h);
    if (h.stun > 0) { h.stun = 0; h.ap = 0;
      floater(h.x, h.y, 'STUNNED', '#c9bfff'); log(`${h.name} is stunned and cannot act this round.`, 'bad'); }
  }
  G.busy = false;
  if (checkEnd()) return;
  ribbon('ROUND ' + G.round, 'your move');
  AB.Audio.play('turn');
  const first = heroes().find(h => h.alive && h.ap > 0) || heroes().find(h => h.alive);
  if (first) selectUnit(first, true);
  log(`— Round ${G.round}: your move —`, 'sys');
  updatePanel();
}
function checkEnd() {
  if (G.over || G.screen !== 'battle') return G.over;
  if (enemies().every(e => !e.alive)) { G.over = true; onVictory(); return true; }
  if (heroes().every(h => !h.alive)) { G.over = true; onDefeat(); return true; }
  return false;
}
function onVictory() {
  const survivors = heroes().filter(h => h.alive).length;
  const bonus = survivors * 50 + Math.max(0, 300 - G.round * 25);
  G.score += bonus;
  if (!G.cleared.includes(G.missionIdx)) G.cleared.push(G.missionIdx);
  G.unlocked = Math.max(G.unlocked, Math.min(2, G.missionIdx + 1));
  G.best = Math.max(G.best, G.score);
  localStorage.setItem('ashen-banner-unlocked', String(G.unlocked));
  localStorage.setItem('ashen-banner-cleared', JSON.stringify(G.cleared));
  localStorage.setItem('ashen-banner-best', String(G.best));
  AB.Audio.play('victory');
  heroes().filter(h => h.alive).forEach((h, i) =>
    setTimeout(() => burst(h.x, h.y, '#e8b64c', 26, 160), i * 160));
  log(`Victory in ${G.round} rounds. Renown ${G.score}.`, 'good');
  setTimeout(() => showEnd(true, bonus, survivors), 900);
  updatePanel();
}
function onDefeat() {
  AB.Audio.play('defeat');
  log('The Banner falls… this time.', 'bad');
  setTimeout(() => showEnd(false, 0, 0), 900);
  updatePanel();
}

/* ---------------- rendering ---------------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawTile(x, y) {
  const px = x * TILE, py = y * TILE, t = tileAt(x, y);
  const v = tileHash(x, y, 3);
  const base = { '.': ['#4a3d2a', '#443824'], 'F': ['#2e4426', '#2a3f23'], 'H': ['#6b5636', '#63502f'],
    '*': ['#3a2418', '#352116'], '~': ['#1d2f3d', '#1a2b38'], '#': ['#3d3833', '#37322d'] }[t];
  ctx.fillStyle = (x + y) % 2 ? base[0] : base[1];
  ctx.fillRect(px, py, TILE, TILE);
  /* scattered detail, stable per tile */
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i < 4; i++) {
    const dx = tileHash(x, y, 10 + i) * 68 + 6, dy = tileHash(x, y, 30 + i) * 68 + 6;
    ctx.beginPath(); ctx.ellipse(px + dx, py + dy, 3 + v * 4, 2, 0, 0, 7); ctx.fill();
  }
  if (t === 'F') { /* charred pines */
    for (const [ox, oy, s] of [[24, 30, 1], [52, 22, 0.8], [40, 54, 0.9]]) {
      ctx.fillStyle = '#241a10'; ctx.fillRect(px + ox - 2, py + oy + 12 * s, 4, 10 * s);
      ctx.fillStyle = '#1e3319';
      for (let i = 0; i < 3; i++) {
        const w = (26 - i * 6) * s, yy = py + oy + i * 9 * s;
        ctx.beginPath(); ctx.moveTo(px + ox - w / 2, yy + 16 * s);
        ctx.lineTo(px + ox, yy - 8 * s); ctx.lineTo(px + ox + w / 2, yy + 16 * s); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(127,201,107,0.5)';
      ctx.beginPath(); ctx.arc(px + ox, py + oy - 6 * s, 2.4, 0, 7); ctx.fill();
    }
  } else if (t === 'H') { /* contour rings + banner stone */
    ctx.strokeStyle = 'rgba(232,182,76,0.35)'; ctx.lineWidth = 2;
    for (const r of [30, 20, 11]) { ctx.beginPath(); ctx.ellipse(px + 40, py + 42, r, r * 0.62, 0, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#8a744a'; ctx.beginPath();
    ctx.moveTo(px + 30, py + 48); ctx.lineTo(px + 40, py + 26); ctx.lineTo(px + 52, py + 48); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8b64c'; ctx.font = 'bold 13px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('▲', px + 40, py + 20);
  } else if (t === '~') {
    ctx.strokeStyle = 'rgba(111,183,201,0.4)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const yy = py + 20 + i * 20 + Math.sin(G.time * 1.6 + x + i) * 2;
      ctx.beginPath(); ctx.moveTo(px + 10, yy);
      ctx.quadraticCurveTo(px + 40, yy - 6, px + 70, yy); ctx.stroke();
    }
  } else if (t === '*') {
    const glow = 0.55 + Math.sin(G.time * 4 + x * 2 + y) * 0.25;
    const g = ctx.createRadialGradient(px + 40, py + 42, 2, px + 40, py + 42, 34);
    g.addColorStop(0, `rgba(255,190,90,${glow})`); g.addColorStop(0.5, 'rgba(242,118,46,0.5)');
    g.addColorStop(1, 'rgba(242,118,46,0)');
    ctx.fillStyle = g; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#2a1a10';
    ctx.beginPath(); ctx.ellipse(px + 40, py + 46, 17, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffb27a'; ctx.font = '15px Georgia'; ctx.textAlign = 'center';
    ctx.fillText('♨', px + 40, py + 30 + Math.sin(G.time * 3 + x) * 2);
  } else if (t === '#') { /* broken ruin wall */
    ctx.fillStyle = '#57504a';
    ctx.fillRect(px + 8, py + 26, 64, 40);
    ctx.fillStyle = '#6a625a';
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
      ctx.fillRect(px + 11 + c * 16 + (r % 2) * 7, py + 29 + r * 12, 13, 9);
    ctx.fillStyle = '#45403b';
    ctx.beginPath(); ctx.moveTo(px + 8, py + 26); ctx.lineTo(px + 30, py + 12);
    ctx.lineTo(px + 48, py + 24); ctx.lineTo(px + 64, py + 14); ctx.lineTo(px + 72, py + 26);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}
function highlightTiles() {
  if (G.screen !== 'battle' || G.phase !== 'player' || G.busy || G.over) return;
  const unit = selected();
  if (!unit || !unit.alive || unit.ap <= 0) return;
  if (G.mode === 'move') {
    for (const node of reachable(unit).values()) {
      if (!node.path.length) continue;
      ctx.fillStyle = 'rgba(111,183,201,0.30)';
      ctx.fillRect(node.x * TILE + 3, node.y * TILE + 3, TILE - 6, TILE - 6);
      ctx.fillStyle = 'rgba(190,235,250,0.75)';
      ctx.beginPath(); ctx.arc(node.x * TILE + 40, node.y * TILE + 40, 4, 0, 7); ctx.fill();
    }
    /* path preview to hovered tile */
    if (G.hover) {
      const node = reachable(unit).get(key(G.hover.x, G.hover.y));
      if (node && node.path.length) {
        ctx.strokeStyle = '#bfe9fa'; ctx.lineWidth = 3; ctx.setLineDash([2, 7]); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(unit.px, unit.py);
        node.path.forEach(s => ctx.lineTo(s.x * TILE + 40, s.y * TILE + 40));
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
    for (const e of enemies().filter(e => e.alive && canTarget(unit, e.x, e.y, unit.range)))
      ring(e.x, e.y, '#e05252');
  } else if (G.mode === 'attack') {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (canTarget(unit, x, y, unit.range)) {
        ctx.fillStyle = 'rgba(224,82,82,0.20)'; ctx.fillRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
      }
    for (const e of enemies().filter(e => e.alive && canTarget(unit, e.x, e.y, unit.range)))
      ring(e.x, e.y, '#ff6b5e');
  } else {
    const ab = abilityOf(unit, G.mode);
    if (!ab) return;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      if (validAbilityTarget(unit, ab, x, y)) {
        ctx.fillStyle = 'rgba(232,182,76,0.26)'; ctx.fillRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
        ring(x, y, '#e8b64c');
      }
    if (ab.target === 'tile' && G.hover && validAbilityTarget(unit, ab, G.hover.x, G.hover.y))
      for (const [dx, dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) {
        const x = G.hover.x + dx, y = G.hover.y + dy;
        if (inBoard(x, y)) { ctx.fillStyle = 'rgba(242,118,46,0.4)';
          ctx.fillRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6); }
      }
  }
}
function ring(x, y, color) {
  const pulse = 3 + Math.sin(G.time * 5) * 1.6;
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(x * TILE + 40, y * TILE + 56, 27 + pulse, 12 + pulse * 0.5, 0, 0, 7); ctx.stroke();
}
const KIND_ICON = { kael:'⛨', wren:'➶', solenne:'✹', mira:'✚', brute:'♜', archer:'➶',
  cultist:'♨', wraith:'☽', boss:'♛' };
function drawUnit(u) {
  if (!u.alive) return;
  const bob = Math.sin(G.time * 2.4 + u.id * 1.7) * 1.6;
  const x = u.px, y = u.py + bob;
  const spent = u.side === 'hero' && G.phase === 'player' && u.ap <= 0;
  ctx.save();
  if (u.kind === 'wraith') ctx.globalAlpha = 0.82;
  /* shadow + team ring */
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(x, u.py + 24, 24, 8, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? 'rgba(127,201,107,0.85)' : 'rgba(224,82,82,0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(x, u.py + 24, 25, 9, 0, 0, 7); ctx.stroke();
  if (G.selectedId === u.id && G.screen === 'battle') {
    ctx.strokeStyle = '#ffd34c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, u.py + 24, 30 + Math.sin(G.time * 5) * 2, 12, 0, 0, 7); ctx.stroke();
  }
  const lungeX = u.lunge > 0 ? Math.sin(u.lunge * Math.PI) * 10 * (u.side === 'hero' ? 1 : -1) : 0;
  ctx.translate(x + lungeX, y);
  if (spent) ctx.globalAlpha *= 0.55;
  const big = u.kind === 'boss' ? 1.22 : u.kind === 'brute' ? 1.1 : 1;
  ctx.scale(big, big);
  /* cloak / body */
  const grad = ctx.createLinearGradient(0, -26, 0, 26);
  grad.addColorStop(0, u.flash > 0.4 ? '#ffffff' : u.color);
  grad.addColorStop(1, u.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-17, 24); ctx.quadraticCurveTo(-19, -8, -9, -20);
  ctx.lineTo(9, -20); ctx.quadraticCurveTo(19, -8, 17, 24);
  if (u.kind === 'wraith') { ctx.lineTo(9, 17); ctx.lineTo(2, 25); ctx.lineTo(-5, 17); ctx.lineTo(-11, 25); }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
  /* belt + emblem */
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-13, 6, 26, 5);
  ctx.fillStyle = '#fff3d6'; ctx.font = 'bold 15px Georgia'; ctx.textAlign = 'center';
  ctx.fillText(KIND_ICON[u.kind] || '✦', 0, 2);
  /* head */
  ctx.fillStyle = u.kind === 'wraith' ? '#dff4fa' : '#e8c39a';
  ctx.beginPath(); ctx.arc(0, -27, 9.5, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.stroke();
  /* headgear per kind */
  ctx.fillStyle = u.dark;
  if (u.kind === 'kael') { ctx.fillRect(-10, -38, 20, 7); ctx.fillStyle = '#e8b64c'; ctx.fillRect(-2, -44, 4, 8); }
  else if (u.kind === 'wren' || u.kind === 'cultist' || u.kind === 'archer') {
    ctx.beginPath(); ctx.moveTo(-11, -24); ctx.quadraticCurveTo(0, -46, 11, -24);
    ctx.quadraticCurveTo(0, -31, -11, -24); ctx.fill(); }
  else if (u.kind === 'solenne') { ctx.beginPath(); ctx.moveTo(-13, -32); ctx.lineTo(3, -52);
    ctx.lineTo(13, -32); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffb27a'; ctx.beginPath(); ctx.arc(3, -52, 3.5, 0, 7); ctx.fill(); }
  else if (u.kind === 'mira') { ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, -40, 9, 3.4, 0, 0, 7); ctx.stroke(); }
  else if (u.kind === 'brute') { ctx.strokeStyle = '#e8e3d5'; ctx.lineWidth = 3.4;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 8, -33);
      ctx.quadraticCurveTo(s * 17, -38, s * 16, -27); ctx.stroke(); } }
  else if (u.kind === 'boss') { ctx.fillStyle = '#e8b64c';
    ctx.beginPath(); ctx.moveTo(-11, -34); ctx.lineTo(-11, -44); ctx.lineTo(-5, -37);
    ctx.lineTo(0, -47); ctx.lineTo(5, -37); ctx.lineTo(11, -44); ctx.lineTo(11, -34);
    ctx.closePath(); ctx.fill(); }
  else if (u.kind === 'wraith') { ctx.fillStyle = '#17303a';
    ctx.beginPath(); ctx.arc(-3.4, -28, 1.8, 0, 7); ctx.arc(3.4, -28, 1.8, 0, 7); ctx.fill(); }
  /* weapon */
  ctx.strokeStyle = '#d8cbae'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  if (u.kind === 'wren' || u.kind === 'archer') {
    ctx.strokeStyle = '#8a6420'; ctx.beginPath(); ctx.arc(17, -6, 15, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(17 + Math.cos(-1.25) * 15, -6 + Math.sin(-1.25) * 15);
    ctx.lineTo(17 + Math.cos(1.25) * 15, -6 + Math.sin(1.25) * 15); ctx.stroke();
  } else if (u.kind === 'kael' || u.kind === 'brute') {
    ctx.fillStyle = u.dark; ctx.beginPath();
    ctx.moveTo(-24, -14); ctx.lineTo(-11, -14); ctx.lineTo(-11, 4);
    ctx.quadraticCurveTo(-17, 12, -24, 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = '#d8cbae'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(15, 8); ctx.lineTo(25, -16); ctx.stroke();
  } else if (u.kind === 'solenne' || u.kind === 'cultist' || u.kind === 'mira') {
    ctx.strokeStyle = '#6e4a22'; ctx.beginPath(); ctx.moveTo(16, 18); ctx.lineTo(20, -24); ctx.stroke();
    ctx.fillStyle = u.kind === 'mira' ? '#ffe9a8' : '#ffb27a';
    ctx.beginPath(); ctx.arc(20, -27, 4.6 + Math.sin(G.time * 6 + u.id) * 0.8, 0, 7); ctx.fill();
  } else {
    ctx.beginPath(); ctx.moveTo(15, 10); ctx.lineTo(26, -18); ctx.stroke();
  }
  ctx.restore();
  /* name, HP bar, AP pips, status */
  ctx.font = 'bold 11px Georgia'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const label = u.name;
  const tw = ctx.measureText(label).width + 10;
  roundRect(x - tw / 2, u.py - 66 + bob, tw, 15, 7); ctx.fill();
  ctx.fillStyle = u.side === 'hero' ? '#dff0d2' : '#f6d2cb';
  ctx.fillText(label, x, u.py - 55 + bob);
  const bw = 46, frac = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; roundRect(x - bw / 2 - 1, u.py + 30, bw + 2, 8, 4); ctx.fill();
  ctx.fillStyle = frac > 0.45 ? '#7fc96b' : frac > 0.22 ? '#e8b64c' : '#e05252';
  if (frac > 0) { roundRect(x - bw / 2, u.py + 31, bw * frac, 6, 3); ctx.fill(); }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9.5px Georgia';
  ctx.fillText(u.hp + '/' + u.maxHp, x, u.py + 37.5);
  if (u.side === 'hero' && G.phase === 'player' && G.screen === 'battle')
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < u.ap ? '#ffd34c' : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(x - 7 + i * 14, u.py + 46, 4, 0, 7); ctx.fill();
    }
  const tags = [];
  if (u.burn > 0) tags.push(['♨', '#ffb27a']);
  if (u.stun > 0) tags.push(['✦', '#c9bfff']);
  if (u.mark > 0) tags.push(['◎', '#ff9ec4']);
  tags.forEach(([icon, color], i) => {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.arc(x + 24, u.py - 34 + i * 17, 8, 0, 7); ctx.fill();
    ctx.fillStyle = color; ctx.font = '11px Georgia'; ctx.fillText(icon, x + 24, u.py - 30 + i * 17);
  });
}
function draw() {
  ctx.save();
  if (G.shake > 0.2) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) drawTile(x, y);
  highlightTiles();
  if (G.hover && G.screen === 'battle') {
    ctx.strokeStyle = 'rgba(255,243,214,0.9)'; ctx.lineWidth = 2;
    ctx.strokeRect(G.hover.x * TILE + 2, G.hover.y * TILE + 2, TILE - 4, TILE - 4);
  }
  if (document.activeElement === canvas && G.screen === 'battle') {
    ctx.strokeStyle = '#ffd34c'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.strokeRect(G.cursor.x * TILE + 5, G.cursor.y * TILE + 5, TILE - 10, TILE - 10);
    ctx.setLineDash([]);
  }
  [...G.units].sort((a, b) => a.py - b.py).forEach(drawUnit);
  for (const p of G.projectiles) {
    const k = clamp(p.t / p.dur, 0, 1);
    const x = p.x1 + (p.x2 - p.x1) * k;
    const y = p.y1 + (p.y2 - p.y1) * k - Math.sin(k * Math.PI) * (p.kind === 'arrow' ? 46 : 22);
    if (p.kind === 'arrow') {
      const ang = Math.atan2(p.y2 - p.y1 - Math.cos(k * Math.PI) * 46, p.x2 - p.x1);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(9, 0); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath();
      ctx.moveTo(9, -3.4); ctx.lineTo(15, 0); ctx.lineTo(9, 3.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      const g = ctx.createRadialGradient(x, y, 1, x, y, 17);
      g.addColorStop(0, '#fff3d6'); g.addColorStop(0.4, '#ffb27a'); g.addColorStop(1, 'rgba(242,118,46,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.fill();
    }
  }
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  /* drifting embers */
  for (let i = 0; i < 26; i++) {
    const ex = (tileHash(i, 7, 1) * 800 + G.time * (9 + i % 5 * 3)) % 800;
    const ey = (tileHash(i, 9, 2) * 640 - G.time * (6 + i % 4 * 2) % 640 + 640) % 640;
    ctx.fillStyle = `rgba(255,${150 + (i % 4) * 22},80,${0.24 + 0.2 * Math.sin(G.time * 2 + i)})`;
    ctx.beginPath(); ctx.arc(ex, ey, 1.5 + (i % 3) * 0.6, 0, 7); ctx.fill();
  }
  ctx.textAlign = 'center';
  for (const f of G.floaters) {
    ctx.globalAlpha = clamp(1.25 - f.t / 1.15, 0, 1);
    ctx.font = `bold ${f.big ? 23 : 17}px Georgia`;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const yy = f.y - f.t * 44;
    ctx.strokeText(f.text, f.x, yy);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, yy);
  }
  ctx.globalAlpha = 1;
  const vg = ctx.createRadialGradient(400, 320, 330, 400, 320, 620);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, 800, 640);
  ctx.restore();
}
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
  G.time += dt;
  G.shake *= Math.pow(0.001, dt); if (G.shake < 0.05) G.shake = 0;
  for (const u of G.units) { u.flash = Math.max(0, u.flash - dt * 3); u.lunge = Math.max(0, u.lunge - dt * 4); }
  G.particles = G.particles.filter(p => (p.t += dt) < p.life);
  G.particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt; });
  G.floaters = G.floaters.filter(f => (f.t += dt) < 1.15);
  G.projectiles.forEach(p => p.t += dt);
  draw();
  requestAnimationFrame(frame);
}

/* ---------------- panel & overlays ---------------- */
function updatePanel() {
  const inBattle = G.screen === 'battle';
  $('turn-label').textContent = !inBattle ? 'The war table'
    : G.over ? 'Battle decided'
    : G.phase === 'player' ? `Round ${G.round} · your move` : `Round ${G.round} · enemy turn`;
  $('score-label').textContent = inBattle ? `Renown ${G.score}` : (G.best ? `Best renown ${G.best}` : '');
  $('squad-pips').innerHTML = heroes().map(h =>
    `<span class="pip ${!h.alive ? 'dead' : h.ap > 0 && G.phase === 'player' ? 'ready' : 'spent'}">${h.name} ${h.alive ? h.hp + '♥' : '✝'}</span>`).join('');
  const hoverUnit = G.hover ? unitAt(G.hover.x, G.hover.y) : null;
  const u = hoverUnit || selected();
  if (u) {
    $('unit-portrait').textContent = KIND_ICON[u.kind] || '✦';
    $('unit-portrait').style.borderColor = u.color;
    $('unit-portrait').style.color = u.color;
    $('unit-name').textContent = u.name;
    $('unit-class').textContent = u.cls + (u.side === 'enemy' ? ' · foe' : ' · hero');
    $('unit-ap').textContent = u.side === 'hero' && inBattle ? '◆'.repeat(u.ap) + '◇'.repeat(2 - u.ap) : '';
    const frac = clamp(u.hp / u.maxHp, 0, 1);
    $('unit-hp-fill').style.width = (frac * 100) + '%';
    $('unit-hp-fill').className = frac <= 0.3 ? 'low' : '';
    $('unit-hp-fill').id = 'unit-hp-fill';
    $('unit-hp-text').textContent = `${u.hp} / ${u.maxHp} HP`;
    $('unit-stats').innerHTML =
      `<span>⚔ dmg <b>${u.dmg}</b></span><span>◎ range <b>${u.range[0]}–${u.range[1]}</b></span>` +
      `<span>➤ move <b>${u.move}</b></span><span>✦ acc <b>${u.acc}%</b></span>`;
    const tags = [];
    const t = tileAt(u.x, u.y);
    if (t !== '.') tags.push(`<span class="tag terrain">${terrainAt(u.x, u.y).name}</span>`);
    if (u.burn > 0) tags.push(`<span class="tag burn">♨ Burning ${u.burn}</span>`);
    if (u.stun > 0) tags.push('<span class="tag stun">✦ Stunned</span>');
    if (u.mark > 0) tags.push('<span class="tag mark">◎ Marked +4</span>');
    $('unit-status').innerHTML = tags.join('') ||
      (u.blurb ? `<span style="color:var(--muted);font-style:italic;font-size:12.5px">${u.blurb}</span>` : '');
  }
  /* action buttons for the selected hero */
  const unit = selected();
  const box = $('action-buttons');
  box.innerHTML = '';
  const canAct = inBattle && G.phase === 'player' && !G.busy && !G.over &&
    unit && unit.alive && unit.ap > 0;
  const mkBtn = (mode, title, sub, disabled, cd) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'action-btn' + (G.mode === mode ? ' armed' : '');
    b.innerHTML = `<b>${title}${cd ? `<span class="cd">cd ${cd}</span>` : ''}</b><span>${sub}</span>`;
    b.disabled = disabled;
    b.title = sub;
    b.onclick = () => { AB.Audio.unlock(); AB.Audio.play('ui');
      if (mode === 'wait') { unit.ap = 0; log(`${unit.name} holds position.`); afterPlayerAction(unit); }
      else if (mode === 'rally-self') playerAbility(unit, abilityOf(unit, 'rally'), unit.x, unit.y);
      else { G.mode = G.mode === mode ? 'move' : mode; updatePanel(); }
      canvas.focus(); };
    box.appendChild(b);
  };
  if (unit && unit.side === 'hero') {
    mkBtn('move', '➤ Move', `Up to ${unit.move} tiles (forest costs 2)`, !canAct);
    mkBtn('attack', '⚔ Attack', `${unit.dmg} dmg · range ${unit.range[0]}–${unit.range[1]}`, !canAct);
    unit.abilities.forEach(ab => {
      const cd = unit.cds[ab.id] || 0;
      mkBtn(ab.target === 'self' ? 'rally-self' : ab.id,
        `${ab.icon} ${ab.name}`, ab.desc, !canAct || cd > 0, cd > 0 ? cd : 0);
    });
    mkBtn('wait', '⛨ Wait', 'Spend all action points', !canAct);
  }
  $('btn-end-turn').disabled = !(inBattle && G.phase === 'player' && !G.busy && !G.over);
  updateForecast();
}
function updateForecast() {
  const f = $('forecast');
  const unit = selected();
  if (G.screen !== 'battle' || !unit || !G.hover || G.phase !== 'player' || G.busy) {
    f.classList.add('hidden'); return;
  }
  const { x, y } = G.hover;
  const target = unitAt(x, y);
  const terr = terrainAt(x, y);
  let html = `<b>${terr.name}</b> — ${terr.desc}`;
  if (G.mode === 'attack' || (G.mode === 'move' && target && target.side === 'enemy')) {
    if (target && target.side === 'enemy' && canTarget(unit, x, y, unit.range)) {
      const chance = hitChance(unit, target);
      const avg = Math.round(unit.dmg + (tileAt(unit.x, unit.y) === 'H' ? 2 : 0) +
        (target.mark > 0 ? 4 : 0));
      html = `<span class="big">${unit.name} → ${target.name}</span><br>` +
        `<b>${chance}%</b> to hit · about <b>${avg}</b> damage` +
        (target.hp <= avg + 2 ? ' · <b style="color:#9fe08a">likely kill</b>' : '') +
        `<br><span style="color:var(--muted)">${terr.cover ? 'Target in cover (−' + terr.cover + '%). ' : ''}` +
        `${tileAt(unit.x, unit.y) === 'H' ? 'High ground bonus. ' : ''}10% crit chance.</span>`;
    } else if (target && target.side === 'enemy') {
      html = `<b>${target.name}</b> is out of range or line of sight for ${unit.name}.`;
    }
  } else if (G.mode !== 'move') {
    const ab = abilityOf(unit, G.mode);
    if (ab) html = `<span class="big">${ab.icon} ${ab.name}</span><br>${ab.desc}` +
      (validAbilityTarget(unit, ab, x, y) ? '<br><b style="color:#9fe08a">Valid target — click to unleash.</b>'
        : '<br><span style="color:var(--muted)">Not a valid target here.</span>');
  } else if (target) {
    html = `<b>${target.name}</b>, ${target.cls} — ${target.hp}/${target.maxHp} HP · ⚔ ${target.dmg} · range ${target.range[0]}–${target.range[1]}` +
      (target.side === 'enemy' ? `<br><span style="color:var(--muted)">Threat: it can move ${target.move} and strike for about ${target.dmg}.</span>` : '');
  }
  f.innerHTML = html;
  f.classList.remove('hidden');
}
function showOverlay(html) { const o = $('overlay'); o.innerHTML = html; o.classList.add('show'); }
function hideOverlay() { const o = $('overlay'); o.classList.remove('show'); o.innerHTML = ''; }

function showMenu() {
  G.screen = 'menu'; G.dmgBonus = 0;
  loadMission(Math.min(G.unlocked, 2), true);
  const cards = AB.MISSIONS.map((m, i) => {
    const locked = i > G.unlocked;
    const state = G.cleared.includes(i) ? '✓ cleared' : locked ? '🔒 locked' : '▶ ready';
    return `<button type="button" class="mission-card" data-mission="${i}" ${locked ? 'disabled' : ''}>
      <span class="num">${['I', 'II', 'III'][i]}</span>
      <span><b>${m.name.split('·')[1].trim()}</b><span>${m.brief}</span></span>
      <span class="state">${state}</span></button>`;
  }).join('');
  const roster = AB.HEROES.map(h =>
    `<div class="hero"><b style="color:${h.color}">${KIND_ICON[h.id]} ${h.name}</b><i>${h.cls} · ${h.hp} HP · ⚔ ${h.dmg}</i><p>${h.blurb}</p></div>`).join('');
  showOverlay(`<div class="sheet">
    <h2>⚑ ASHEN BANNER</h2>
    <p class="sub">The Ashen King burned his own kingdom for a throne of cinders. Four heroes carry the last banner against him — every tile, tree and ember vent matters.</p>
    <div class="mission-list">${cards}</div>
    <div class="roster">${roster}</div>
    <div class="cta-row">
      <button type="button" class="btn primary" id="ov-start">Begin mission ${['I', 'II', 'III'][Math.min(G.unlocked, 2)]}</button>
      <button type="button" class="btn" id="ov-help">How to play</button>
      ${G.best ? `<span style="align-self:center;color:var(--muted)">Best renown ${G.best}</span>` : ''}
    </div></div>`);
  $('overlay').querySelectorAll('[data-mission]').forEach(b =>
    b.onclick = () => { AB.Audio.unlock(); startMission(parseInt(b.dataset.mission, 10)); });
  $('ov-start').onclick = () => { AB.Audio.unlock(); startMission(Math.min(G.unlocked, 2)); };
  $('ov-help').onclick = () => showHelp(true);
  $('mission-banner').textContent = 'Raise the banner';
  updatePanel();
}
function showHelp(fromMenu = false) {
  showOverlay(`<div class="sheet">
    <h2>How to play</h2>
    <p class="sub">You command four heroes. Each has <b>2 action points</b> per round: move, attack, use an ability — in any order, even move after striking.</p>
    <div class="help-grid">
      <p><b>➤ Move</b> — blue tiles are reachable. Charwood costs 2 to enter but gives <b>−25% to be hit</b>. Ruin walls block movement and line of sight; black water is impassable.</p>
      <p><b>▲ High ground</b> — attacking from a hill gives +10% hit and +2 damage. Defending on one is slightly safer too.</p>
      <p><b>♨ Ember vents</b> — ending up on one burns for 3 at the start of that unit’s turn. Burn effects tick for 4. Shove the fight onto the vents, not your heroes.</p>
      <p><b>⚔ Combat</b> — hover a foe for the forecast: hit chance, expected damage, likely kills. 10% of hits crit for ×1.5. Marked foes take +4 from every hit.</p>
      <p><b>✦ Abilities</b> — each hero has two, on cooldowns shown on their buttons. Area blasts hit a tile and everything beside it — check the orange preview.</p>
      <p><b>☠ The enemy</b> — brutes stun, archers volley clustered heroes, cultists set you burning, wraiths are fast, and the King slams. They take cover, seize hills and focus your wounded. Spread out.</p>
      <p><b>⌨ Keys</b> — Tab next hero · 1 move · 2 attack · 3–4 abilities · arrows/WASD aim · Enter confirm · Space or ⏎ end turn · Esc cancel · H help · M mute.</p>
      <p><b>⚑ Renown</b> — kills, survivors and a fast victory all score. Clear a mission to unlock the next; veterans deal +1 damage per mission cleared.</p>
    </div>
    <div class="cta-row"><button type="button" class="btn primary" id="ov-back">${fromMenu ? 'Back to the war table' : 'Back to battle'}</button></div>
  </div>`);
  $('ov-back').onclick = () => { AB.Audio.play('ui'); fromMenu ? showMenu() : hideOverlay(); };
}
function showEnd(won, bonus, survivors) {
  const last = G.missionIdx === AB.MISSIONS.length - 1;
  const mins = Math.max(1, Math.round((Date.now() - G.startedAt) / 60000));
  showOverlay(`<div class="sheet">
    <h2>${won ? (last ? '♛ THE BANNER RISES' : '⚑ VICTORY') : '✝ THE BANNER FALLS'}</h2>
    <p class="sub">${won
      ? (last ? 'The Ashen King is cinders, and the ford, the charwood and the throne are free. The banner flies over a kingdom that can finally bury its dead.'
              : mission().name + ' is yours. The squad binds its wounds and marches on.')
      : 'Four heroes lie in the ash — but banners have been raised from worse. Re-read the ground, use the trees, and try again.'}</p>
    <div class="stats-row">
      <span><b>${G.score}</b>renown</span>
      <span><b>${G.kills}</b>foes felled</span>
      <span><b>${G.round}</b>rounds</span>
      ${won ? `<span><b>${survivors}/4</b>heroes standing</span><span><b>+${bonus}</b>victory bonus</span>` : ''}
      <span><b>${mins}m</b>at war</span>
    </div>
    <div class="cta-row">
      ${won && !last ? `<button type="button" class="btn primary" id="ov-next">Next mission →</button>` : ''}
      <button type="button" class="btn ${won && !last ? '' : 'primary'}" id="ov-retry">${won ? 'Replay mission' : 'Try again'}</button>
      <button type="button" class="btn" id="ov-menu">War table</button>
    </div></div>`);
  if (won && !last) $('ov-next').onclick = () => startMission(G.missionIdx + 1);
  $('ov-retry').onclick = () => startMission(G.missionIdx);
  $('ov-menu').onclick = () => showMenu();
}

/* ---------------- input ---------------- */
function eventTile(ev) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - r.left) / r.width * W);
  const y = Math.floor((ev.clientY - r.top) / r.height * H);
  return inBoard(x, y) ? { x, y } : null;
}
canvas.addEventListener('mousemove', ev => {
  const t = eventTile(ev);
  if (t && (!G.hover || t.x !== G.hover.x || t.y !== G.hover.y)) {
    G.hover = t; G.cursor = { ...t }; updatePanel();
  }
});
canvas.addEventListener('mouseleave', () => { G.hover = null; updatePanel(); });
canvas.addEventListener('click', ev => {
  const t = eventTile(ev);
  if (t) { G.cursor = { ...t }; handleTileClick(t.x, t.y); }
});
canvas.addEventListener('touchstart', ev => {
  const t = eventTile(ev.touches[0]);
  if (t) { G.hover = t; G.cursor = { ...t }; updatePanel(); }
}, { passive: true });
$('btn-end-turn').onclick = () => { AB.Audio.unlock(); endTurn(); };
$('btn-help').onclick = () => { AB.Audio.unlock(); showHelp(G.screen === 'menu'); };
$('btn-menu').onclick = () => { AB.Audio.unlock(); AB.Audio.play('ui'); showMenu(); };
function refreshMute() { $('btn-mute').textContent = AB.Audio.muted ? '✕ Muted' : '♪ Sound on'; }
$('btn-mute').onclick = () => { AB.Audio.toggle(); refreshMute(); AB.Audio.play('ui'); };
document.addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (k === 'm') { AB.Audio.toggle(); refreshMute(); return; }
  if (k === 'h') { showHelp(G.screen === 'menu'); return; }
  if (G.screen !== 'battle') return;
  if (k === 'escape') {
    if ($('overlay').classList.contains('show')) hideOverlay();
    else { G.mode = 'move'; updatePanel(); }
    return;
  }
  if (k === 'tab') {
    ev.preventDefault();
    const ready = heroes().filter(h => h.alive && h.ap > 0);
    if (ready.length) {
      const i = ready.findIndex(h => h.id === G.selectedId);
      selectUnit(ready[(i + 1) % ready.length]);
    }
    return;
  }
  const dirs = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (dirs[k]) {
    ev.preventDefault();
    G.cursor.x = clamp(G.cursor.x + dirs[k][0], 0, W - 1);
    G.cursor.y = clamp(G.cursor.y + dirs[k][1], 0, H - 1);
    G.hover = { ...G.cursor }; updatePanel(); return;
  }
  if (k === 'enter' && document.activeElement === canvas) {
    ev.preventDefault(); handleTileClick(G.cursor.x, G.cursor.y); return;
  }
  if (k === ' ' || k === 'e') { ev.preventDefault(); endTurn(); return; }
  const unit = selected();
  if (!unit || G.busy || G.phase !== 'player') return;
  if (k === '1') G.mode = 'move';
  else if (k === '2') G.mode = 'attack';
  else if (k === '3' || k === '4') {
    const ab = unit.abilities[parseInt(k, 10) - 3];
    if (!ab) return;
    if (ab.target === 'self') { if (abilityReady(unit, ab)) playerAbility(unit, ab, unit.x, unit.y); return; }
    G.mode = ab.id;
  } else return;
  AB.Audio.play('ui'); updatePanel();
});

/* ---------------- boot ---------------- */
refreshMute();
showMenu();
requestAnimationFrame(frame);
const demo = params.get('demo');
if (demo === 'battle' || demo === 'ability' || demo === 'victory') {
  startMission(demo === 'battle' ? 1 : 0);
  if (demo === 'ability') {
    /* stage a readable mid-battle moment: Solenne lines up a fireball */
    const sol = heroes().find(h => h.kind === 'solenne');
    const brute = enemies().find(e => e.kind === 'brute');
    sol.x = 6; sol.y = 4; sol.px = 6 * TILE + 40; sol.py = 4 * TILE + 40;
    brute.x = 8; brute.y = 4; brute.px = 8 * TILE + 40; brute.py = 4 * TILE + 40;
    const cult = enemies().find(e => e.kind === 'cultist');
    cult.x = 8; cult.y = 5; cult.px = 8 * TILE + 40; cult.py = 5 * TILE + 40;
    selectUnit(sol, true); G.mode = 'fireball'; G.hover = { x: 8, y: 4 }; G.cursor = { x: 8, y: 4 };
    log('Solenne raises her staff — the blast will catch both foes.', 'sys');
    updatePanel();
  }
  if (demo === 'victory') {
    enemies().forEach(e => { e.alive = false; e.hp = 0; });
    G.kills = 4; G.score = 460; G.round = 5; G.over = true;
    selectUnit(heroes()[0], true);
    showEnd(true, 175, 4);
  }
}
window.AshenBanner = { state: G, startMission, endTurn, handleTileClick, selectUnit, heroes, enemies };
})();
