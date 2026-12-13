// Emberbanner rules engine: initiative order, terrain-aware movement (Dijkstra
// over cover and high ground), hit/damage forecasts with reasons, abilities,
// status effects, counterattacks, and the Cinder Warden's AI. Rendering and
// input read this state; they never invent rules of their own.

import { COLS, ROWS, MAP_ROWS, TERRAIN, HERO_CLASSES, FOE_CLASSES, HERO_DEPLOY, FOE_DEPLOY } from './config.js';
import { makeRng, clamp, manhattan, key } from './random.js';
import { sfx } from './audio.js';

export const S = {
  phase: 'title', // title | player | enemy | victory | defeat
  help: false,
  seed: 7,
  rng: makeRng(7),
  units: [],
  order: [],
  turnIdx: 0,
  round: 1,
  mode: 'move', // move | attack | ability
  cursor: { x: 1, y: 3 },
  hover: null,
  targetId: null,
  log: [],
  floaters: [],
  particles: [],
  projectiles: [],
  banner: null,
  bannerUntil: 0,
  busyUntil: 0,
  autoEndAt: 0,
  enemyStepAt: 0,
  startedAt: 0,
  stats: { dealt: 0, taken: 0, kills: 0, lost: 0, heals: 0 },
  shotFreeze: false,
};

let nextId = 1;

function makeUnit(side, deploy) {
  const base = side === 'hero' ? HERO_CLASSES[deploy.cls] : FOE_CLASSES[deploy.cls];
  return {
    id: nextId++, side, cls: deploy.cls, name: deploy.name,
    title: base.title, x: deploy.x, y: deploy.y, dx: deploy.x, dy: deploy.y,
    hp: base.hp, maxHp: base.hp, move: base.move, speed: base.speed,
    atk: base.atk, def: base.def, hit: base.hit, range: base.range,
    color: base.color, dark: base.dark, weapon: base.weapon, boss: !!base.boss,
    ability: base.ability, blurb: base.blurb,
    cd: 0, moved: false, acted: false, alive: true,
    burn: 0, poison: 0, marked: 0, shield: 0,
    prevPos: null, pathQueue: [], lunge: 0, flash: 0, facing: side === 'hero' ? 1 : -1,
  };
}

export function newBattle(seed = 7) {
  S.seed = seed;
  S.rng = makeRng(seed);
  nextId = 1;
  S.units = [
    ...HERO_DEPLOY.map((d) => makeUnit('hero', d)),
    ...FOE_DEPLOY.map((d) => makeUnit('foe', d)),
  ];
  S.round = 1;
  S.log = [];
  S.floaters = []; S.particles = []; S.projectiles = [];
  S.stats = { dealt: 0, taken: 0, kills: 0, lost: 0, heals: 0 };
  S.mode = 'move'; S.targetId = null; S.help = false;
  S.phase = 'player';
  S.startedAt = performance.now();
  buildOrder();
  log('The Emberbanner company crosses into the Vale of Cinders.');
  log('Objective: defeat the Cinder Warden’s whole force.');
  startTurn(true);
}

function buildOrder() {
  S.order = S.units.filter((u) => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? a.id - b.id : a.side === 'hero' ? -1 : 1))
    .map((u) => u.id);
  S.turnIdx = 0;
}

export const unitById = (id) => S.units.find((u) => u.id === id) || null;
export const activeUnit = () => unitById(S.order[S.turnIdx]);
export const unitAt = (x, y) => S.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const terrainAt = (x, y) => TERRAIN[MAP_ROWS[y][x]];
export const terrainChar = (x, y) => MAP_ROWS[y][x];
export const heroesAlive = () => S.units.filter((u) => u.alive && u.side === 'hero');
export const foesAlive = () => S.units.filter((u) => u.alive && u.side === 'foe');
export const foesOf = (unit) => S.units.filter((u) => u.alive && u.side !== unit.side);
export const alliesOf = (unit) => S.units.filter((u) => u.alive && u.side === unit.side);

export function log(text) {
  S.log.push(text);
  if (S.log.length > 40) S.log.shift();
}

export function banner(text, sub = '', ms = 1500) {
  S.banner = { text, sub };
  S.bannerUntil = performance.now() + ms;
}

export function floater(x, y, text, color = '#fff', big = false) {
  S.floaters.push({ x, y, text, color, big, born: performance.now() });
}

export function burst(x, y, color, n = 16, speed = 1) {
  for (let i = 0; i < n; i++) {
    const a = S.rng() * Math.PI * 2;
    const v = (0.4 + S.rng() * 1.4) * speed;
    S.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
      life: 0.45 + S.rng() * 0.5, born: performance.now(), color,
      size: 2 + S.rng() * 3.5,
    });
  }
}

// Dijkstra over terrain costs; occupied tiles block, allies may be passed
// through but never stopped on, foes block entirely.
export function reachable(unit) {
  const dist = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const curNode = dist.get(key(cur.x, cur.y));
    if (cur.cost > curNode.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const step = terrainAt(nx, ny).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      if (!dist.has(k) || cost < dist.get(k).cost) {
        dist.set(k, { x: nx, y: ny, cost, path: [...curNode.path, { x: nx, y: ny }] });
        queue.push({ x: nx, y: ny, cost });
      }
    }
  }
  for (const [k, node] of dist) {
    const occupant = unitAt(node.x, node.y);
    if (occupant && occupant.id !== unit.id) dist.delete(k);
  }
  return dist;
}

export function rangeTiles(unit, fromX = unit.x, fromY = unit.y, range = unit.range) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = manhattan(fromX, fromY, x, y);
    if (d >= range[0] && d <= range[1]) tiles.push({ x, y });
  }
  return tiles;
}

export function attackTargets(unit, fromX = unit.x, fromY = unit.y) {
  const maxRange = unit.range[1] + (terrainAt(fromX, fromY).high && unit.range[1] > 1 ? 1 : 0);
  return foesOf(unit).filter((foe) => {
    const d = manhattan(fromX, fromY, foe.x, foe.y);
    return d >= unit.range[0] && d <= maxRange;
  });
}

// The forecast the panel shows before you commit: hit chance with every
// modifier named, damage, crit, and whether a counterattack is coming.
export function forecast(attacker, defender, opts = {}) {
  const notes = [];
  let hit = attacker.hit;
  const cover = opts.ignoreCover ? 0 : terrainAt(defender.x, defender.y).cover;
  if (cover) { hit -= cover; notes.push(`${terrainAt(defender.x, defender.y).name} cover −${cover}%`); }
  if (opts.ignoreCover) notes.push('pierces cover');
  if (terrainAt(attacker.x, attacker.y).high) { hit += 10; notes.push('high ground +10%'); }
  if (defender.marked > 0) { hit += 20; notes.push('marked +20%'); }
  hit = clamp(hit, 30, 99);
  const dmg = Math.max(1, attacker.atk + (opts.bonus || 0) - defender.def);
  const critDmg = Math.round(dmg * 1.5);
  const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const counter = !opts.noCounter && defender.alive && d >= defender.range[0] && d <= defender.range[1]
    ? Math.max(1, Math.round((defender.atk - attacker.def) / 2)) : 0;
  return { hit, dmg, critDmg, crit: 10, cover, notes, counter, lethal: dmg >= defender.hp + defender.shield };
}

function applyDamage(source, target, rawDmg, label) {
  let dmg = rawDmg;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    dmg -= absorbed;
    if (absorbed) floater(target.x, target.y - 0.55, `shield −${absorbed}`, '#9fd8ff');
  }
  target.hp -= dmg;
  target.flash = performance.now();
  if (source && source.side === 'hero') S.stats.dealt += dmg;
  if (target.side === 'hero') S.stats.taken += dmg;
  floater(target.x, target.y - 0.25, `−${dmg}`, target.side === 'hero' ? '#ff9a8a' : '#ffd76a', dmg >= 12);
  burst(target.x, target.y, target.side === 'hero' ? '#ff8a70' : '#ffc46a', 14);
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false;
    if (target.side === 'foe') S.stats.kills++; else S.stats.lost++;
    burst(target.x, target.y, '#ffffff', 30, 1.5);
    floater(target.x, target.y - 0.8, 'FALLEN', '#ffffff', true);
    log(`${target.name} falls${label ? ' to ' + label : ''}.`);
    sfx.death();
  }
  return dmg;
}

function strike(attacker, defender, opts = {}) {
  const f = forecast(attacker, defender, opts);
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  attacker.lunge = performance.now();
  if (attacker.range[1] > 1 || opts.projectile) {
    S.projectiles.push({
      x0: attacker.x, y0: attacker.y - 0.25, x1: defender.x, y1: defender.y - 0.25,
      born: performance.now(), dur: 260, kind: attacker.weapon === 'bow' ? 'arrow' : 'ember',
    });
  }
  if (attacker.weapon === 'bow') sfx.bow();
  else if (attacker.weapon === 'staff') sfx.fire();
  else sfx.sword();
  const roll = S.rng() * 100;
  if (roll > f.hit) {
    floater(defender.x, defender.y - 0.5, 'MISS', '#cfd8e6', true);
    log(`${attacker.name} attacks ${defender.name} — miss (${f.hit}%${f.notes.length ? ', ' + f.notes.join(', ') : ''}).`);
    sfx.miss();
    return { hit: false, killed: false };
  }
  const crit = S.rng() * 100 < f.crit;
  const dmg = crit ? f.critDmg : f.dmg;
  if (crit) floater(defender.x, defender.y - 0.85, 'CRITICAL!', '#ffe27a', true);
  log(`${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' (critical)' : ''}.`);
  applyDamage(attacker, defender, dmg, attacker.name);
  sfx.hurt();
  if (opts.mark && defender.alive) { defender.marked = 2; floater(defender.x, defender.y - 1.05, 'MARKED', '#ffb14e'); }
  if (opts.poison && defender.alive) { defender.poison = 2; floater(defender.x, defender.y - 1.05, 'POISONED', '#9fe870'); }
  if (opts.burn && defender.alive) { defender.burn = 2; floater(defender.x, defender.y - 1.05, 'BURNING', '#ff9a4e'); }
  // Counterattack: half damage back, only against a basic strike in range.
  if (defender.alive && f.counter > 0 && !opts.noCounter) {
    defender.lunge = performance.now() + 180;
    log(`${defender.name} counters for ${f.counter}.`);
    applyDamage(defender, attacker, f.counter, defender.name + '’s counter');
  }
  return { hit: true, killed: !defender.alive };
}

export function doMove(unit, x, y) {
  const node = reachable(unit).get(key(x, y));
  if (!node || (x === unit.x && y === unit.y)) return false;
  unit.prevPos = { x: unit.x, y: unit.y };
  unit.pathQueue = node.path;
  unit.x = x; unit.y = y;
  unit.moved = true;
  sfx.step();
  log(`${unit.name} moves to ${terrainAt(x, y).name}.`);
  return true;
}

export function undoMove(unit) {
  if (!unit.prevPos || unit.acted || !unit.moved) return false;
  unit.x = unit.prevPos.x; unit.y = unit.prevPos.y;
  unit.dx = unit.x; unit.dy = unit.y; unit.pathQueue = [];
  unit.prevPos = null; unit.moved = false;
  log(`${unit.name} steps back.`);
  return true;
}

export function doAttack(unit, target) {
  if (unit.acted || !target.alive) return false;
  unit.acted = true;
  strike(unit, target);
  afterAction(unit);
  return true;
}

// What an ability can be aimed at right now.
export function abilityTargets(unit) {
  if (unit.cd > 0 || unit.acted) return { kind: 'none', list: [] };
  const foes = foesOf(unit);
  switch (unit.cls) {
    case 'knight': case 'warden': {
      const list = foes.filter((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1);
      return { kind: 'self', list: list.length ? [{ x: unit.x, y: unit.y, unit }] : [] };
    }
    case 'archer': case 'cultarcher':
      return { kind: 'unit', list: foes.filter((f) => { const d = manhattan(unit.x, unit.y, f.x, f.y); return d >= 2 && d <= 4; }).map((f) => ({ x: f.x, y: f.y, unit: f })) };
    case 'mage': case 'hexer': {
      const list = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = manhattan(unit.x, unit.y, x, y);
        if (d >= 1 && d <= 3 && terrainChar(x, y) !== '~') list.push({ x, y });
      }
      return { kind: 'tile', list };
    }
    case 'cleric': case 'acolyte':
      return { kind: 'unit', list: alliesOf(unit).filter((a) => manhattan(unit.x, unit.y, a.x, a.y) <= 3).map((a) => ({ x: a.x, y: a.y, unit: a })) };
    case 'lancer':
      return { kind: 'unit', list: foes.filter((f) => { const d = manhattan(unit.x, unit.y, f.x, f.y); return d >= 2 && d <= 3; }).map((f) => ({ x: f.x, y: f.y, unit: f })) };
    case 'brute': case 'raider': case 'skirmisher':
      return { kind: 'unit', list: foes.filter((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1).map((f) => ({ x: f.x, y: f.y, unit: f })) };
    default:
      return { kind: 'none', list: [] };
  }
}

export function novaTiles(x, y) {
  return [{ x, y }, { x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]
    .filter((t) => t.x >= 0 && t.y >= 0 && t.x < COLS && t.y < ROWS);
}

export function doAbility(unit, target) {
  if (unit.cd > 0 || unit.acted) return false;
  unit.acted = true;
  unit.cd = unit.ability.cd;
  const foes = foesOf(unit);
  log(`${unit.name} uses ${unit.ability.name}!`);
  switch (unit.cls) {
    case 'knight': {
      sfx.sword();
      for (const foe of foes.filter((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1)) {
        applyDamage(unit, foe, Math.max(1, 8 - Math.floor(foe.def / 2)), 'Cleave');
      }
      burst(unit.x, unit.y, '#ffd76a', 26, 1.4);
      break;
    }
    case 'warden': {
      sfx.fire(); sfx.drum();
      for (const foe of foes.filter((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1)) {
        applyDamage(unit, foe, Math.max(1, 10 - Math.floor(foe.def / 2)), 'Ember Slam');
        if (foe.alive) foe.burn = 2;
      }
      unit.shield += 8;
      floater(unit.x, unit.y - 0.9, 'SHIELD +8', '#9fd8ff', true);
      burst(unit.x, unit.y, '#ff7a4e', 36, 1.8);
      break;
    }
    case 'archer': case 'cultarcher':
      strike(unit, target.unit, { bonus: 4, ignoreCover: true, mark: true, noCounter: true, projectile: true });
      break;
    case 'mage': case 'hexer': {
      sfx.fire();
      for (const t of novaTiles(target.x, target.y)) burst(t.x, t.y, '#ff8a4e', 18, 1.3);
      floater(target.x, target.y - 0.7, unit.ability.name.toUpperCase(), '#ffb14e', true);
      for (const foe of foes.filter((f) => novaTiles(target.x, target.y).some((t) => t.x === f.x && t.y === f.y))) {
        applyDamage(unit, foe, Math.max(1, 9 - Math.floor(foe.def / 2)), unit.ability.name);
        if (foe.alive) { foe.burn = 2; floater(foe.x, foe.y - 1.0, 'BURNING', '#ff9a4e'); }
      }
      break;
    }
    case 'cleric': case 'acolyte': {
      const ally = target.unit;
      const healed = Math.min(13, ally.maxHp - ally.hp);
      ally.hp += healed;
      ally.burn = 0; ally.poison = 0;
      if (unit.side === 'hero') S.stats.heals += healed;
      floater(ally.x, ally.y - 0.6, `+${healed} HP`, '#8df0a8', true);
      burst(ally.x, ally.y, '#ffe9a8', 22, 0.9);
      log(`${unit.name} mends ${ally.name} for ${healed} and cleanses them.`);
      sfx.heal();
      break;
    }
    case 'lancer': {
      const foe = target.unit;
      const spots = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: foe.x + dx, y: foe.y + dy }))
        .filter((p) => p.x >= 0 && p.y >= 0 && p.x < COLS && p.y < ROWS && !unitAt(p.x, p.y) && terrainChar(p.x, p.y) !== '~')
        .sort((a, b) => manhattan(unit.x, unit.y, a.x, a.y) - manhattan(unit.x, unit.y, b.x, b.y));
      if (spots.length) {
        burst(unit.x, unit.y, '#9fd8ff', 18, 1.2);
        unit.x = spots[0].x; unit.y = spots[0].y;
        unit.dx = unit.x; unit.dy = unit.y; unit.pathQueue = [];
        unit.moved = true;
      }
      strike(unit, foe, { bonus: 5, noCounter: true });
      break;
    }
    case 'brute': case 'raider':
      strike(unit, target.unit, { bonus: unit.cls === 'brute' ? 6 : 5, noCounter: true });
      break;
    case 'skirmisher':
      strike(unit, target.unit, { bonus: 2, poison: true, noCounter: true });
      break;
    default:
      break;
  }
  afterAction(unit);
  return true;
}

function checkEnd() {
  if (foesAlive().length === 0) {
    S.phase = 'victory';
    banner('VICTORY', 'The far bank is yours. The banner still stands.', 4000);
    sfx.victory();
    return true;
  }
  if (heroesAlive().length === 0) {
    S.phase = 'defeat';
    banner('DEFEAT', 'The Emberbanner falls in the Vale of Cinders.', 4000);
    sfx.defeat();
    return true;
  }
  return false;
}

function afterAction(unit) {
  S.mode = 'move';
  S.targetId = null;
  S.busyUntil = performance.now() + 650;
  if (checkEnd()) return;
  if (unit.side === 'hero' && unit.moved && unit.acted) {
    S.autoEndAt = performance.now() + 800;
  }
}

export function startTurn(first = false) {
  const unit = activeUnit();
  if (!unit) return;
  if (!unit.alive) { advance(); return; }
  unit.moved = false; unit.acted = false; unit.prevPos = null;
  if (unit.cd > 0) unit.cd--;
  if (unit.marked > 0) unit.marked--;
  // Status ticks at the start of the victim's own turn.
  if (unit.burn > 0) {
    unit.burn--;
    log(`${unit.name} burns for 3.`);
    applyDamage(null, unit, 3, 'the flames');
    burst(unit.x, unit.y, '#ff8a4e', 12);
  }
  if (unit.alive && unit.poison > 0) {
    unit.poison--;
    log(`Poison bites ${unit.name} for 3.`);
    applyDamage(null, unit, 3, 'poison');
  }
  if (checkEnd()) return;
  if (!unit.alive) { advance(); return; }
  S.cursor = { x: unit.x, y: unit.y };
  S.mode = 'move'; S.targetId = null;
  if (unit.side === 'foe') {
    S.phase = 'enemy';
    S.enemyStepAt = performance.now() + (first ? 600 : 750);
    if (unit.boss) { banner('THE CINDER WARDEN ACTS', 'Hold the line!', 1100); sfx.drum(); }
  } else {
    S.phase = 'player';
    banner(`${unit.name} — your move`, `${unit.title} · move ${unit.move} · ${unit.ability.name}${unit.cd ? ` (ready in ${unit.cd})` : ' ready'}`, 1050);
  }
}

function advance() {
  S.turnIdx++;
  // Skip the fallen; wrap into a fresh round with a rebuilt order.
  while (S.turnIdx < S.order.length && !unitById(S.order[S.turnIdx])?.alive) S.turnIdx++;
  if (S.turnIdx >= S.order.length) {
    S.round++;
    buildOrder();
    banner(`ROUND ${S.round}`, 'Turn order reshuffled by speed.', 1100);
    sfx.horn();
    log(`— Round ${S.round} —`);
  }
  startTurn();
}

export function endTurn() {
  if (S.phase === 'victory' || S.phase === 'defeat') return;
  S.autoEndAt = 0;
  advance();
}

// ---- Enemy AI: heal, blast clusters, take the best shot, else advance
// into cover toward the nearest hero. Scores every reachable tile.
export function aiTakeTurn(unit) {
  const foes = foesOf(unit); // heroes, from the foe's point of view
  if (!foes.length) return;

  // Acolyte: mend the most wounded ally in reach (moving first if needed).
  if (unit.cls === 'acolyte' && unit.cd === 0) {
    const wounded = alliesOf(unit).filter((a) => a.hp <= a.maxHp - 8)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (wounded) {
      if (manhattan(unit.x, unit.y, wounded.x, wounded.y) > 3) {
        moveToward(unit, wounded.x, wounded.y, 3);
      }
      if (manhattan(unit.x, unit.y, wounded.x, wounded.y) <= 3) {
        doAbility(unit, { x: wounded.x, y: wounded.y, unit: wounded });
        return;
      }
    }
  }

  // Hexer: nova the densest hero cluster in range.
  if (unit.cls === 'hexer' && unit.cd === 0) {
    let best = null;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (manhattan(unit.x, unit.y, x, y) > 3 || manhattan(unit.x, unit.y, x, y) < 1) continue;
      const hits = foes.filter((f) => novaTiles(x, y).some((t) => t.x === f.x && t.y === f.y)).length;
      if (hits >= 2 && (!best || hits > best.hits)) best = { x, y, hits };
    }
    if (best) { doAbility(unit, best); return; }
  }

  // Warden / brute / skirmisher abilities when already in position.
  const adjacent = foes.filter((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1);
  if (unit.cd === 0 && adjacent.length) {
    if (unit.cls === 'warden' && (adjacent.length >= 2 || unit.hp < unit.maxHp * 0.55)) {
      doAbility(unit, { x: unit.x, y: unit.y, unit }); return;
    }
    if (unit.cls === 'brute' || unit.cls === 'skirmisher') {
      const target = adjacent.sort((a, b) => a.hp - b.hp)[0];
      doAbility(unit, { x: target.x, y: target.y, unit: target }); return;
    }
  }
  if (unit.cls === 'cultarcher' && unit.cd === 0) {
    const targets = abilityTargets(unit).list;
    if (targets.length) {
      const target = targets.sort((a, b) => a.unit.hp - b.unit.hp)[0];
      doAbility(unit, target); return;
    }
  }

  // Best move + attack combination, scored by expected damage, kill bonus,
  // cover and high ground, minus exposure to hero counters.
  const reach = reachable(unit);
  let bestPlan = null;
  for (const node of reach.values()) {
    const targets = attackTargets(unit, node.x, node.y);
    for (const target of targets) {
      const ghost = { ...unit, x: node.x, y: node.y };
      const f = forecast(ghost, target);
      let score = (f.dmg * f.hit) / 100 + (f.lethal ? 14 : 0) + (target.hp < 12 ? 4 : 0);
      score += terrainAt(node.x, node.y).cover / 12;
      if (terrainAt(node.x, node.y).high) score += 1.5;
      score -= f.counter * 0.45;
      if (target.cls === 'cleric' || target.cls === 'mage') score += 1.6;
      if (!bestPlan || score > bestPlan.score) bestPlan = { node, target, score };
    }
  }
  if (bestPlan) {
    if (bestPlan.node.x !== unit.x || bestPlan.node.y !== unit.y) doMove(unit, bestPlan.node.x, bestPlan.node.y);
    doAttack(unit, bestPlan.target);
    return;
  }

  // No shot: advance toward the nearest hero, preferring cover, then wait.
  const nearest = foes.slice().sort((a, b) => manhattan(unit.x, unit.y, a.x, a.y) - manhattan(unit.x, unit.y, b.x, b.y))[0];
  moveToward(unit, nearest.x, nearest.y, unit.range[0]);
  unit.acted = true;
  log(`${unit.name} advances and holds.`);
  afterAction(unit);
}

function moveToward(unit, tx, ty, stopAt) {
  const reach = reachable(unit);
  let best = null;
  for (const node of reach.values()) {
    const d = manhattan(node.x, node.y, tx, ty);
    let score = -Math.abs(d - stopAt) * 3 - d + terrainAt(node.x, node.y).cover / 10;
    if (terrainAt(node.x, node.y).high) score += 1;
    if (!best || score > best.score) best = { node, score };
  }
  if (best && (best.node.x !== unit.x || best.node.y !== unit.y)) {
    doMove(unit, best.node.x, best.node.y);
  }
}

export function battleGrade() {
  const alive = heroesAlive().length;
  const hpShare = heroesAlive().reduce((s, u) => s + u.hp, 0) /
    Math.max(1, S.units.filter((u) => u.side === 'hero').reduce((s, u) => s + u.maxHp, 0));
  const score = alive * 18 + hpShare * 40 - Math.max(0, S.round - 4) * 4;
  if (score >= 105) return 'S';
  if (score >= 85) return 'A';
  if (score >= 65) return 'B';
  if (score >= 45) return 'C';
  return 'D';
}
