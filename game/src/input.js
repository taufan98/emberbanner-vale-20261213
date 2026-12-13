// Mouse and keyboard command: click blue tiles to move, red-ringed foes to
// read a forecast then strike, gold tiles to aim an ability. Every mouse
// action has a keyboard twin (arrows/WASD + Enter, 1/2/3, U, H, M, R).

import { BOARD_X, BOARD_Y, TILE, COLS, ROWS, BUTTONS } from './config.js';
import {
  S, activeUnit, unitAt, reachable, attackTargets, abilityTargets,
  doMove, doAttack, doAbility, undoMove, endTurn, log, banner,
} from './world.js';
import { key } from './random.js';
import { TITLE_START, END_RESTART } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

export function attachInput(canvas, hooks) {
  const toGame = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  canvas.addEventListener('mousemove', (event) => {
    const p = toGame(event);
    const tile = tileAt(p.x, p.y);
    S.hover = tile;
    if (tile && S.phase === 'player') S.cursor = tile;
  });

  canvas.addEventListener('click', (event) => {
    const p = toGame(event);
    handleClick(p.x, p.y, hooks);
  });

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
    handleKey(event.key, hooks);
  });
}

function tileAt(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

function busy() {
  return performance.now() < S.busyUntil - 350 || S.autoEndAt > 0;
}

export function handleClick(px, py, hooks) {
  if (S.help) { S.help = false; return; }
  if (S.phase === 'title') {
    if (inRect(px, py, TITLE_START)) hooks.start();
    return;
  }
  if (S.phase === 'victory' || S.phase === 'defeat') {
    if (inRect(px, py, { ...END_RESTART, y: END_RESTART.y + 30 })) hooks.restart();
    return;
  }
  if (S.phase !== 'player' || busy()) return;
  const unit = activeUnit();
  if (!unit || unit.side !== 'hero') return;

  for (const button of BUTTONS) {
    if (inRect(px, py, button)) { pressButton(button.id, unit); return; }
  }
  const tile = tileAt(px, py);
  if (!tile) return;
  S.cursor = tile;
  confirmTile(tile.x, tile.y, unit);
}

function pressButton(id, unit) {
  sfx.select();
  if (id === 'attack') {
    if (unit.acted) return;
    if (!attackTargets(unit).length) { log('No foe in attack range — move closer first.'); return; }
    S.mode = S.mode === 'attack' ? 'move' : 'attack';
    const targets = attackTargets(unit);
    S.targetId = targets[0]?.id ?? null;
    if (targets[0]) S.cursor = { x: targets[0].x, y: targets[0].y };
  } else if (id === 'ability') {
    if (unit.acted || unit.cd > 0) return;
    const targets = abilityTargets(unit);
    if (!targets.list.length) {
      log(`${unit.ability.name} has no valid target from here.`);
      banner('NO TARGET', unit.ability.blurb, 1100);
      return;
    }
    S.mode = S.mode === 'ability' ? 'move' : 'ability';
    S.targetId = null;
    if (S.mode === 'ability' && targets.list[0]) S.cursor = { x: targets.list[0].x, y: targets.list[0].y };
  } else if (id === 'undo') {
    undoMove(unit);
    S.mode = 'move'; S.targetId = null;
  } else if (id === 'wait') {
    log(`${unit.name} holds position.`);
    endTurn();
  }
}

function confirmTile(x, y, unit) {
  const occupant = unitAt(x, y);

  if (S.mode === 'ability' && !unit.acted) {
    const targets = abilityTargets(unit);
    const target = targets.list.find((t) => t.x === x && t.y === y);
    if (target) { doAbility(unit, target); return; }
    S.mode = 'move';
    log('Ability cancelled.');
    return;
  }

  if (occupant && occupant.side === 'foe' && !unit.acted) {
    const inRange = attackTargets(unit).some((f) => f.id === occupant.id);
    if (inRange) {
      if (S.targetId === occupant.id && S.mode === 'attack') {
        doAttack(unit, occupant);
      } else {
        S.mode = 'attack';
        S.targetId = occupant.id;
        sfx.select();
        log(`Forecast: ${unit.name} → ${occupant.name}. Click again to strike.`);
      }
      return;
    }
    S.targetId = occupant.id; // inspect: forecast panel still explains cover
    log(`${occupant.name} is out of ${unit.name}’s range ${unit.range[0]}–${unit.range[1]}.`);
    return;
  }

  if (!unit.moved && reachable(unit).has(key(x, y)) && !(x === unit.x && y === unit.y)) {
    if (doMove(unit, x, y)) {
      S.mode = 'move';
      S.targetId = attackTargets(unit)[0]?.id ?? null;
      if (!unit.acted && attackTargets(unit).length) {
        log('A foe is in range — click the red ring to strike, or press 2 for your ability.');
      }
    }
    return;
  }

  if (occupant && occupant.id === unit.id) {
    S.mode = 'move'; S.targetId = null;
  }
}

export function handleKey(rawKey, hooks) {
  const k = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey;
  if (k === 'h') { S.help = !S.help; return; }
  if (k === 'm') { setMuted(!isMuted()); log(isMuted() ? 'Sound muted.' : 'Sound on.'); return; }
  if (S.help) {
    if (k === 'Escape' || k === 'Enter') S.help = false;
    return;
  }
  if (S.phase === 'title') {
    if (k === 'Enter' || k === ' ') hooks.start();
    return;
  }
  if (S.phase === 'victory' || S.phase === 'defeat') {
    if (k === 'r' || k === 'Enter') hooks.restart();
    return;
  }
  if (k === 'r') { hooks.restart(); return; }
  if (S.phase !== 'player' || busy()) return;
  const unit = activeUnit();
  if (!unit || unit.side !== 'hero') return;

  const moves = {
    ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0],
    ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1],
  };
  if (moves[k]) {
    const [dx, dy] = moves[k];
    S.cursor = {
      x: Math.max(0, Math.min(COLS - 1, S.cursor.x + dx)),
      y: Math.max(0, Math.min(ROWS - 1, S.cursor.y + dy)),
    };
    const occupant = unitAt(S.cursor.x, S.cursor.y);
    if (occupant && occupant.side === 'foe' && attackTargets(unit).some((f) => f.id === occupant.id)) {
      S.targetId = occupant.id;
      if (S.mode === 'move') S.mode = 'attack';
    }
    return;
  }
  if (k === 'Escape') { S.mode = 'move'; S.targetId = null; return; }
  if (k === '1') { pressButton('attack', unit); return; }
  if (k === '2') { pressButton('ability', unit); return; }
  if (k === '3' || k === 'e') { pressButton('wait', unit); return; }
  if (k === 'u') { pressButton('undo', unit); return; }
  if (k === 'Tab') {
    const targets = attackTargets(unit);
    if (targets.length) {
      const idx = targets.findIndex((f) => f.id === S.targetId);
      const next = targets[(idx + 1) % targets.length];
      S.mode = 'attack'; S.targetId = next.id;
      S.cursor = { x: next.x, y: next.y };
    }
    return;
  }
  if (k === 'Enter' || k === ' ') {
    // Enter on a forecast target strikes; Enter elsewhere confirms the tile.
    if (S.mode === 'attack' && S.targetId) {
      const target = unitAt(S.cursor.x, S.cursor.y);
      if (target && target.id === S.targetId) { doAttack(unit, target); return; }
    }
    confirmTile(S.cursor.x, S.cursor.y, unit);
  }
}
