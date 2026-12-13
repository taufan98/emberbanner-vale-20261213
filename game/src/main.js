// Emberbanner boot and frame loop: title → initiative battle → victory or
// defeat. Enemy turns are paced so each foe's move and strike can be read.

import { S, newBattle, activeUnit, aiTakeTurn, endTurn, heroesAlive, foesAlive, reachable, attackTargets, abilityTargets } from './world.js';
import { draw } from './render.js';
import { attachInput } from './input.js';
import { stageShot } from './shots.js';
import { sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
let battleSeed = seed;

function start() {
  newBattle(battleSeed);
  sfx.horn();
}

function restart() {
  battleSeed += 1;
  newBattle(battleSeed);
  sfx.horn();
}

if (params.get('shot')) {
  stageShot(params.get('shot'), seed);
} else {
  newBattle(seed);
  S.phase = 'title';
  S.banner = null;
}

attachInput(canvas, { start, restart });

let lastStatus = '';
function update(now) {
  // Units glide along their movement path tile by tile.
  for (const unit of S.units) {
    if (!unit.alive) continue;
    const step = unit.pathQueue[0];
    if (step) {
      const dx = step.x - unit.dx, dy = step.y - unit.dy;
      const dist = Math.hypot(dx, dy);
      const speed = 0.055;
      if (dist <= speed) {
        unit.dx = step.x; unit.dy = step.y;
        unit.pathQueue.shift();
      } else {
        unit.dx += (dx / dist) * speed;
        unit.dy += (dy / dist) * speed;
        unit.facing = dx > 0.01 ? 1 : dx < -0.01 ? -1 : unit.facing;
      }
    } else {
      unit.dx += (unit.x - unit.dx) * 0.22;
      unit.dy += (unit.y - unit.dy) * 0.22;
    }
  }
  S.floaters = S.floaters.filter((f) => now - f.born < 1300);
  S.particles = S.particles.filter((p) => (now - p.born) / 1000 < p.life);
  S.projectiles = S.projectiles.filter((p) => now - p.born < p.dur + 60);

  if (!S.shotFreeze) {
    if (S.phase === 'enemy' && S.enemyStepAt && now >= S.enemyStepAt) {
      S.enemyStepAt = 0;
      const unit = activeUnit();
      if (unit && unit.alive && unit.side === 'foe') {
        aiTakeTurn(unit);
        if (S.phase === 'enemy') {
          S.enemyStepAt = now + 1150;
          S.phase = 'enemy-wait';
        }
      }
    } else if (S.phase === 'enemy-wait' && now >= S.enemyStepAt) {
      S.enemyStepAt = 0;
      S.phase = 'enemy';
      endTurn();
    }
    if (S.autoEndAt && now >= S.autoEndAt && S.phase === 'player') {
      S.autoEndAt = 0;
      endTurn();
    }
  }

  const unit = activeUnit();
  const line = S.phase === 'title'
    ? 'Emberbanner title screen. Press Enter to battle.'
    : `${S.phase}, round ${S.round}, ${unit ? unit.name + ' to act' : ''}, heroes ${heroesAlive().length}, foes ${foesAlive().length}. ${S.log[S.log.length - 1] || ''}`;
  if (line !== lastStatus) { status.textContent = line; lastStatus = line; }
}

function frame(now) {
  update(now);
  draw(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test-driver handle (read-only inspection plus the same start/restart hooks).
window.__ember = { S, start, restart, activeUnit, reachable, attackTargets, abilityTargets };
