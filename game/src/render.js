// Emberbanner renderer: painted terrain, silhouette-distinct unit figures,
// move/attack/ability overlays that never hide the board, the initiative
// strip, forecast panel and end screens. Everything is drawn in code.

import { VIEW_W, VIEW_H, COLS, ROWS, TILE, BOARD_X, BOARD_Y, PANEL_X, PANEL_W, BUTTONS, COLORS } from './config.js';
import {
  S, activeUnit, unitAt, unitById, terrainAt, terrainChar, reachable,
  attackTargets, abilityTargets, forecast, novaTiles, heroesAlive, foesAlive, battleGrade,
} from './world.js';
import { key, manhattan, tileHash } from './random.js';
import { isMuted } from './audio.js';

export const TITLE_START = { x: 490, y: 560, w: 300, h: 58 };
export const END_RESTART = { x: 490, y: 540, w: 300, h: 56 };

const tilePx = (x) => BOARD_X + x * TILE;
const tilePy = (y) => BOARD_Y + y * TILE;
const centerX = (x) => tilePx(x) + TILE / 2;
const centerY = (y) => tilePy(y) + TILE / 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size = 15, color = COLORS.ink, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function draw(ctx) {
  const now = performance.now();
  drawBackdrop(ctx, now);
  drawTopBar(ctx, now);
  drawBoard(ctx, now);
  drawPanel(ctx, now);
  drawBottomBar(ctx);
  drawFloaters(ctx, now);
  if (S.banner && now < S.bannerUntil && S.phase !== 'title') drawBanner(ctx, now);
  if (S.phase === 'title') drawTitle(ctx, now);
  if (S.phase === 'victory' || S.phase === 'defeat') drawEnd(ctx, now);
  if (S.help) drawHelp(ctx);
}

function drawBackdrop(ctx, now) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#2a1830');
  g.addColorStop(0.55, '#1d1224');
  g.addColorStop(1, '#140d18');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Drifting embers over the vale.
  for (let i = 0; i < 42; i++) {
    const px = (tileHash(i, 3) * VIEW_W + now * 0.008 * (1 + tileHash(i, 4))) % VIEW_W;
    const py = (tileHash(i, 5) * VIEW_H - now * 0.014 * (0.5 + tileHash(i, 6))) % VIEW_H;
    ctx.fillStyle = `rgba(255,${140 + Math.floor(tileHash(i, 7) * 70)},70,${0.16 + tileHash(i, 8) * 0.3})`;
    ctx.beginPath();
    ctx.arc(px, py < 0 ? py + VIEW_H : py, 1.3 + tileHash(i, 9) * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTopBar(ctx, now) {
  ctx.fillStyle = 'rgba(20,12,24,0.88)';
  ctx.fillRect(0, 0, VIEW_W, 72);
  ctx.fillStyle = COLORS.gold;
  ctx.fillRect(0, 71, VIEW_W, 2);
  text(ctx, '⚑ EMBERBANNER', 24, 26, 24, COLORS.gold, 'left', 800);
  text(ctx, 'Vale of Cinders · turn-based tactics', 24, 52, 13, COLORS.dim);

  // Initiative strip: who acts next, heroes gold-rimmed, foes ember-rimmed.
  const aliveOrder = S.order.map(unitById).filter((u) => u && u.alive);
  const active = activeUnit();
  text(ctx, 'TURN ORDER →', 262, 16, 11, COLORS.faint, 'left', 700);
  const chipW = Math.min(62, 700 / Math.max(1, aliveOrder.length));
  aliveOrder.forEach((unit, i) => {
    const x = 262 + i * chipW;
    const isActive = active && unit.id === active.id;
    const acted = S.order.indexOf(unit.id) < S.turnIdx;
    ctx.save();
    if (acted) ctx.globalAlpha = 0.42;
    roundRect(ctx, x, 24, chipW - 5, 42, 7);
    ctx.fillStyle = isActive ? '#4a2f18' : '#2c1e33';
    ctx.fill();
    ctx.strokeStyle = isActive ? COLORS.gold : unit.side === 'hero' ? '#7a6238' : '#7a3a32';
    ctx.lineWidth = isActive ? 3 : 1.5;
    ctx.stroke();
    drawFigure(ctx, x + (chipW - 5) / 2, 47, 0.52, unit, now);
    // hp pip
    ctx.fillStyle = '#120a14';
    ctx.fillRect(x + 5, 60, chipW - 15, 4);
    ctx.fillStyle = unit.side === 'hero' ? '#8df0a8' : '#ff8a70';
    ctx.fillRect(x + 5, 60, (chipW - 15) * (unit.hp / unit.maxHp), 4);
    ctx.restore();
    if (isActive) text(ctx, '▼', x + (chipW - 5) / 2, 18, 12, COLORS.gold, 'center', 800);
  });

  text(ctx, `ROUND ${S.round}`, 1256, 24, 22, COLORS.ink, 'right', 800);
  text(ctx, `Heroes ${heroesAlive().length}/5 · Foes ${foesAlive().length}/7`, 1256, 50, 14, COLORS.dim, 'right');
}

const TERRAIN_FILL = {
  '.': ['#4a3b33', '#42332c'], F: ['#2e4630', '#28402c'], R: ['#5a4a44', '#52423c'],
  '^': ['#6b5138', '#624a33'], '~': ['#274b63', '#22445c'], '=': ['#7a5c3e', '#6f5438'],
};

function drawBoard(ctx, now) {
  // Board frame
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE + 16, ROWS * TILE + 16, 12);
  ctx.fillStyle = '#1c1120';
  ctx.fill();
  ctx.strokeStyle = '#5a3d2a';
  ctx.lineWidth = 3;
  ctx.stroke();

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, x, y, now);
  drawOverlays(ctx, now);

  const sorted = S.units.filter((u) => u.alive).sort((a, b) => a.dy - b.dy);
  for (const unit of sorted) drawUnit(ctx, unit, now);
  drawProjectiles(ctx, now);

  // Cursor
  if (S.phase === 'player') {
    ctx.strokeStyle = 'rgba(255,240,200,0.95)';
    ctx.lineWidth = 2.5;
    roundRect(ctx, tilePx(S.cursor.x) + 3, tilePy(S.cursor.y) + 3, TILE - 6, TILE - 6, 8);
    ctx.stroke();
  }
}

function drawTile(ctx, x, y, now) {
  const ch = terrainChar(x, y);
  const px = tilePx(x), py = tilePy(y);
  const fills = TERRAIN_FILL[ch];
  ctx.fillStyle = fills[(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  // Speckle / ash drifts
  for (let i = 0; i < 5; i++) {
    const hx = px + 6 + tileHash(x, y, i) * (TILE - 12);
    const hy = py + 6 + tileHash(y, x, i + 9) * (TILE - 12);
    ctx.fillStyle = ch === '~' ? 'rgba(160,220,255,0.25)' : 'rgba(255,220,180,0.10)';
    ctx.beginPath(); ctx.arc(hx, hy, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  if (ch === 'F') {
    for (const [ox, oy, s] of [[18, 44, 1], [42, 38, 1.25], [30, 52, 0.85]]) {
      drawPine(ctx, px + ox, py + oy, s);
    }
  } else if (ch === 'R') {
    ctx.fillStyle = '#8a7668';
    ctx.fillRect(px + 8, py + 40, 24, 20);
    ctx.fillRect(px + 36, py + 34, 22, 26);
    ctx.fillStyle = '#a08a78';
    ctx.fillRect(px + 8, py + 40, 24, 5);
    ctx.fillRect(px + 36, py + 34, 22, 5);
    ctx.strokeStyle = 'rgba(40,26,20,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 8, py + 40, 24, 20);
    ctx.strokeRect(px + 36, py + 34, 22, 26);
    ctx.beginPath();
    ctx.moveTo(px + 20, py + 40); ctx.lineTo(px + 20, py + 60);
    ctx.moveTo(px + 47, py + 34); ctx.lineTo(px + 47, py + 60);
    ctx.stroke();
  } else if (ch === '^') {
    ctx.strokeStyle = 'rgba(255,205,140,0.5)';
    ctx.lineWidth = 2.5;
    for (const r of [10, 18, 26]) {
      ctx.beginPath();
      ctx.arc(px + TILE / 2, py + TILE / 2 + 8, r, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    text(ctx, '▲', px + TILE / 2, py + 18, 15, '#ffcf8a', 'center', 800);
  } else if (ch === '~') {
    ctx.strokeStyle = 'rgba(170,225,255,0.55)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 18;
      const shift = Math.sin(now / 500 + x + i * 1.7) * 4;
      ctx.beginPath();
      ctx.moveTo(px + 8 + shift, wy);
      ctx.quadraticCurveTo(px + 24 + shift, wy - 6, px + 40 + shift, wy);
      ctx.quadraticCurveTo(px + 52 + shift, wy + 5, px + 62 + shift, wy);
      ctx.stroke();
    }
    // Ember glow under the current
    ctx.fillStyle = `rgba(255,120,50,${0.10 + 0.05 * Math.sin(now / 400 + x * 2 + y)})`;
    ctx.fillRect(px, py + TILE - 14, TILE, 14);
  } else if (ch === '=') {
    ctx.fillStyle = '#8a6a48';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 4, py + 6 + i * 16, TILE - 8, 11);
    ctx.strokeStyle = 'rgba(50,32,18,0.6)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) ctx.strokeRect(px + 4, py + 6 + i * 16, TILE - 8, 11);
    ctx.fillStyle = '#5a3d24';
    ctx.fillRect(px + 2, py + 2, 6, TILE - 4);
    ctx.fillRect(px + TILE - 8, py + 2, 6, TILE - 4);
  }
  ctx.strokeStyle = 'rgba(16,8,14,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawPine(ctx, x, y, s) {
  ctx.fillStyle = '#4a3320';
  ctx.fillRect(x - 2 * s, y - 6 * s, 4 * s, 7 * s);
  for (let i = 0; i < 3; i++) {
    const w = (15 - i * 3.5) * s;
    const top = y - (14 + i * 9) * s;
    ctx.fillStyle = ['#2f5d3a', '#386b42', '#417a4b'][i];
    ctx.beginPath();
    ctx.moveTo(x - w, top + 13 * s);
    ctx.lineTo(x, top);
    ctx.lineTo(x + w, top + 13 * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,150,70,0.8)';
  ctx.beginPath(); ctx.arc(x + 5 * s, y - 18 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
}

function overlayTile(ctx, x, y, fill, stroke) {
  roundRect(ctx, tilePx(x) + 4, tilePy(y) + 4, TILE - 8, TILE - 8, 9);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function drawOverlays(ctx, now) {
  const unit = activeUnit();
  if (!unit || S.phase === 'title' || S.phase === 'victory' || S.phase === 'defeat') return;
  const pulse = 0.75 + 0.25 * Math.sin(now / 220);

  if (S.phase === 'player' && unit.side === 'hero') {
    if (S.mode === 'move' && !unit.moved) {
      for (const node of reachable(unit).values()) {
        if (node.x === unit.x && node.y === unit.y) continue;
        overlayTile(ctx, node.x, node.y, COLORS.moveBlue, 'rgba(150,205,255,0.8)');
        text(ctx, String(node.cost), tilePx(node.x) + 13, tilePy(node.y) + 12, 11, 'rgba(230,245,255,0.9)', 'center', 700);
      }
      // Path preview to the cursor tile.
      const node = reachable(unit).get(key(S.cursor.x, S.cursor.y));
      if (node && node.path.length) {
        ctx.strokeStyle = 'rgba(255,240,190,0.95)';
        ctx.lineWidth = 4;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(centerX(unit.x), centerY(unit.y));
        for (const step of node.path) ctx.lineTo(centerX(step.x), centerY(step.y));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (S.mode === 'attack' && !unit.acted) {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = manhattan(unit.x, unit.y, x, y);
        const maxR = unit.range[1] + (terrainAt(unit.x, unit.y).high && unit.range[1] > 1 ? 1 : 0);
        if (d >= unit.range[0] && d <= maxR) overlayTile(ctx, x, y, COLORS.attackRed, 'rgba(255,150,140,0.85)');
      }
    }
    if (S.mode === 'ability' && !unit.acted) {
      const targets = abilityTargets(unit);
      const fill = unit.cls === 'cleric' ? COLORS.healGreen : COLORS.abilityGold;
      for (const t of targets.list) overlayTile(ctx, t.x, t.y, fill, 'rgba(255,230,160,0.9)');
      if (unit.cls === 'mage' && targets.list.some((t) => t.x === S.cursor.x && t.y === S.cursor.y)) {
        for (const t of novaTiles(S.cursor.x, S.cursor.y)) {
          overlayTile(ctx, t.x, t.y, 'rgba(255,110,50,0.55)', '#ffb14e');
        }
        text(ctx, 'EMBER NOVA', centerX(S.cursor.x), tilePy(S.cursor.y) - 8, 14, '#ffb14e', 'center', 800);
      }
    }
    // Attackable foes always carry a red ring, so range reads at a glance.
    if (!unit.acted) {
      for (const foe of attackTargets(unit)) {
        ctx.strokeStyle = `rgba(255,90,70,${pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(centerX(foe.x), centerY(foe.y), 29, 0, Math.PI * 2);
        ctx.stroke();
        text(ctx, '⚔', centerX(foe.x) + 24, centerY(foe.y) - 26, 16, '#ff9a8a', 'center', 800);
      }
    }
  }
  if ((S.phase === 'enemy' || S.phase === 'enemy-wait') && unit.side === 'foe') {
    ctx.strokeStyle = `rgba(255,90,70,${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(centerX(unit.x), centerY(unit.y), 31, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// A unit figure with a silhouette per weapon: shield-and-sword knight, bow
// archer, hatted staff mage, haloed cleric, long-spear lancer, horned brute,
// hooded daggers, and the Warden looming larger than everyone.
export function drawFigure(ctx, cx, cy, s, unit, now) {
  const f = unit.facing || 1;
  const bob = Math.sin(now / 420 + unit.id * 1.7) * 1.6 * s;
  const lungeT = unit.lunge ? Math.max(0, 1 - (now - unit.lunge) / 320) : 0;
  const lx = Math.sin(lungeT * Math.PI) * 13 * s * f;
  ctx.save();
  ctx.translate(cx + lx, cy + bob);
  ctx.scale(s * (unit.boss ? 1.22 : 1), s * (unit.boss ? 1.22 : 1));
  const c = unit.color, d = unit.dark;
  // cloak / body
  ctx.fillStyle = d;
  ctx.beginPath();
  ctx.moveTo(-13, 22); ctx.quadraticCurveTo(-15, -4, -7, -12);
  ctx.lineTo(7, -12); ctx.quadraticCurveTo(15, -4, 13, 22);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(-9, 22); ctx.quadraticCurveTo(-10, -2, -5, -11);
  ctx.lineTo(5, -11); ctx.quadraticCurveTo(10, -2, 9, 22);
  ctx.closePath(); ctx.fill();
  // belt + emblem
  ctx.fillStyle = 'rgba(30,16,10,0.75)';
  ctx.fillRect(-9, 8, 18, 4);
  ctx.fillStyle = unit.side === 'hero' ? '#ffe9a8' : '#ff9a70';
  ctx.beginPath(); ctx.arc(0, 2, 3.4, 0, Math.PI * 2); ctx.fill();
  // head
  ctx.fillStyle = unit.side === 'hero' ? '#f0c8a0' : '#c9a184';
  ctx.beginPath(); ctx.arc(0, -18, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath(); ctx.arc(3 * f, -19, 1.5, 0, Math.PI * 2); ctx.fill();

  if (unit.cls === 'knight' || unit.cls === 'raider') {
    // helm crest + shield + sword
    ctx.fillStyle = '#d8dde6';
    ctx.beginPath(); ctx.arc(0, -20, 8.5, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = unit.cls === 'knight' ? '#e8b34b' : '#4fae9b';
    ctx.fillRect(-2, -33, 4, 9);
    ctx.fillStyle = '#aab4c4';
    roundRect(ctx, -19 * f - 6, -8, 13, 24, 5); ctx.fill();
    ctx.strokeStyle = d; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(-19 * f, 3, 4, 0, Math.PI * 2); ctx.fill();
    drawBlade(ctx, 13 * f, -4, f, 26, '#e8edf5');
  } else if (unit.weapon === 'bow') {
    ctx.fillStyle = d;
    ctx.beginPath(); ctx.arc(0, -21, 9, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.strokeStyle = '#7a4d20'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(14 * f, -2, 17, -Math.PI * 0.42 * f - (f < 0 ? Math.PI : 0), Math.PI * 0.42 * f - (f < 0 ? Math.PI : 0), f < 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 1.4;
    const bx = 14 * f + Math.cos(0) * 0;
    ctx.beginPath();
    ctx.moveTo(bx + 11 * f, -15); ctx.lineTo(bx + 11 * f, 11); ctx.stroke();
    ctx.strokeStyle = '#e8edf5'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2 * f, -2); ctx.lineTo(24 * f, -2); ctx.stroke();
  } else if (unit.weapon === 'staff') {
    // pointed hat + glowing staff orb
    ctx.fillStyle = d;
    ctx.beginPath();
    ctx.moveTo(-11, -22); ctx.lineTo(2 * f, -42); ctx.lineTo(11, -22);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(-13, -24, 26, 4);
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(15 * f, 20); ctx.lineTo(15 * f, -26); ctx.stroke();
    const glow = 0.65 + 0.35 * Math.sin(now / 200 + unit.id);
    ctx.fillStyle = `rgba(255,150,60,${glow})`;
    ctx.beginPath(); ctx.arc(15 * f, -31, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(15 * f, -31, 3, 0, Math.PI * 2); ctx.fill();
  } else if (unit.weapon === 'mace') {
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(0, -31, 9, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(12 * f, 8); ctx.lineTo(17 * f, -14); ctx.stroke();
    ctx.fillStyle = '#e8d9a8';
    ctx.beginPath(); ctx.arc(18 * f, -18, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(16 * f, -20, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (unit.weapon === 'spear') {
    ctx.fillStyle = '#d8dde6';
    ctx.beginPath(); ctx.arc(0, -20, 8.5, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5aa7d6';
    ctx.beginPath();
    ctx.moveTo(-8, -26); ctx.quadraticCurveTo(-20, -30, -24, -16);
    ctx.quadraticCurveTo(-14, -20, -8, -18); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(10 * f, 22); ctx.lineTo(22 * f, -30); ctx.stroke();
    ctx.fillStyle = '#e8edf5';
    ctx.beginPath();
    ctx.moveTo(22 * f, -42); ctx.lineTo(17 * f, -28); ctx.lineTo(27 * f, -28);
    ctx.closePath(); ctx.fill();
  } else if (unit.weapon === 'axe') {
    // horns + great axe (brute and the Warden)
    ctx.strokeStyle = '#e8dcc8'; ctx.lineWidth = 4;
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(7 * sgn, -24);
      ctx.quadraticCurveTo(17 * sgn, -28, 18 * sgn, -38);
      ctx.stroke();
    }
    ctx.strokeStyle = '#4a2c16'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(13 * f, 20); ctx.lineTo(20 * f, -24); ctx.stroke();
    ctx.fillStyle = '#c8ccd6';
    ctx.beginPath();
    ctx.moveTo(20 * f, -34);
    ctx.quadraticCurveTo(38 * f, -26, 36 * f, -8);
    ctx.quadraticCurveTo(27 * f, -16, 20 * f, -14);
    ctx.closePath(); ctx.fill();
    if (unit.boss) {
      ctx.fillStyle = `rgba(255,120,50,${0.7 + 0.3 * Math.sin(now / 180)})`;
      ctx.beginPath(); ctx.arc(0, 2, 5, 0, Math.PI * 2); ctx.fill();
    }
  } else if (unit.weapon === 'dagger') {
    ctx.fillStyle = d;
    ctx.beginPath();
    ctx.moveTo(-10, -14); ctx.quadraticCurveTo(-11, -30, 0, -32);
    ctx.quadraticCurveTo(11, -30, 10, -14); ctx.quadraticCurveTo(0, -20, -10, -14);
    ctx.closePath(); ctx.fill();
    drawBlade(ctx, 13 * f, -2, f, 15, '#d8e6f5');
    drawBlade(ctx, -13 * f, 0, -f, 15, '#d8e6f5');
  }
  ctx.restore();
}

function drawBlade(ctx, x, y, f, len, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(-0.7) * len * f, y + Math.sin(-0.7) * len);
  ctx.stroke();
  ctx.strokeStyle = '#6b4423';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 4 * f, y + 4);
  ctx.lineTo(x + 3 * f, y - 3);
  ctx.stroke();
}

function drawUnit(ctx, unit, now) {
  const cx = centerX(unit.dx), cy = centerY(unit.dy);
  const active = activeUnit();
  const isActive = active && unit.id === active.id && S.phase !== 'title';
  // shadow + side ring
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 27, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? 'rgba(255,215,110,0.95)' : 'rgba(255,110,90,0.95)';
  ctx.lineWidth = isActive ? 4 : 2.4;
  ctx.beginPath(); ctx.ellipse(cx, cy + 26, 25, 9, 0, 0, Math.PI * 2); ctx.stroke();
  if (isActive) {
    const bobY = Math.sin(now / 240) * 4;
    text(ctx, '▼', cx, cy - 52 + bobY, 20, COLORS.gold, 'center', 800);
  }
  if (unit.flash && now - unit.flash < 160) {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fill();
  }
  drawFigure(ctx, cx, cy + 2, 0.92, unit, now);
  // Name + HP bar (name on a dark pill so it reads over any tile)
  ctx.font = "700 12.5px Georgia, serif";
  const nameW = ctx.measureText(unit.name).width + 12;
  roundRect(ctx, cx - nameW / 2, cy - 48, nameW, 17, 8);
  ctx.fillStyle = 'rgba(16,8,14,0.72)';
  ctx.fill();
  text(ctx, unit.name, cx, cy - 39.5, 12.5, unit.side === 'hero' ? '#ffe9a8' : '#ffc4b3', 'center', 700);
  const bw = 52;
  ctx.fillStyle = 'rgba(10,6,10,0.85)';
  roundRect(ctx, cx - bw / 2, cy + 30, bw, 9, 4); ctx.fill();
  const share = unit.hp / unit.maxHp;
  ctx.fillStyle = share > 0.5 ? '#7dd87d' : share > 0.28 ? '#e8b34b' : '#e04e3a';
  if (share > 0) { roundRect(ctx, cx - bw / 2 + 1, cy + 31, (bw - 2) * share, 7, 3); ctx.fill(); }
  text(ctx, `${unit.hp}`, cx, cy + 35, 10.5, '#ffffff', 'center', 800);
  // Status pips
  const pips = [];
  if (unit.burn > 0) pips.push(['🔥', '#ff9a4e']);
  if (unit.poison > 0) pips.push(['☠', '#9fe870']);
  if (unit.marked > 0) pips.push(['◎', '#ffb14e']);
  if (unit.shield > 0) pips.push([`🛡${unit.shield}`, '#9fd8ff']);
  pips.forEach(([glyph, color], i) => {
    text(ctx, glyph, cx - 24 + i * 17, cy - 24, 13, color, 'center', 800);
  });
  if (unit.cd === 0 && unit.side === 'hero' && S.phase === 'player') {
    text(ctx, '✦', cx + 25, cy - 24, 15, COLORS.gold, 'center', 800);
  }
}

function drawProjectiles(ctx, now) {
  for (const p of S.projectiles) {
    const t = (now - p.born) / p.dur;
    if (t < 0 || t > 1) continue;
    const x = centerX(p.x0 + (p.x1 - p.x0) * t);
    const y = centerY(p.y0 + (p.y1 - p.y0) * t) - Math.sin(t * Math.PI) * 42;
    if (p.kind === 'arrow') {
      const ang = Math.atan2(centerY(p.y1) - centerY(p.y0), centerX(p.x1) - centerX(p.x0));
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = '#f0e6cc'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.stroke();
      ctx.fillStyle = '#e8edf5';
      ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(11, -4); ctx.lineTo(11, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(255,150,60,0.95)';
      ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (const particle of S.particles) {
    const age = (now - particle.born) / 1000;
    if (age > particle.life) continue;
    const x = centerX(particle.x + particle.vx * age);
    const y = centerY(particle.y + particle.vy * age + age * age * 1.6);
    ctx.globalAlpha = 1 - age / particle.life;
    ctx.fillStyle = particle.color;
    ctx.beginPath(); ctx.arc(x, y, particle.size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawFloaters(ctx, now) {
  for (const f of S.floaters) {
    const age = (now - f.born) / 1000;
    if (age > 1.25) continue;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.25);
    const y = centerY(f.y) - age * 44;
    ctx.font = `800 ${f.big ? 24 : 18}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,8,8,0.85)';
    ctx.strokeText(f.text, centerX(f.x), y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, centerX(f.x), y);
    ctx.globalAlpha = 1;
  }
}

function currentTarget(unit) {
  if (!unit) return null;
  if (S.targetId) return unitById(S.targetId);
  const hovered = S.hover ? unitAt(S.hover.x, S.hover.y) : null;
  if (hovered && hovered.side !== unit.side) return hovered;
  const cursored = unitAt(S.cursor.x, S.cursor.y);
  if (cursored && cursored.side !== unit.side) return cursored;
  return null;
}

function drawPanel(ctx, now) {
  const x = PANEL_X, y = BOARD_Y;
  roundRect(ctx, x, y, PANEL_W, ROWS * TILE, 12);
  ctx.fillStyle = 'rgba(36,22,39,0.96)';
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  const unit = activeUnit();
  text(ctx, 'OBJECTIVE: DEFEAT THE WARDEN’S FORCE', x + PANEL_W / 2, y + 20, 14.5, COLORS.gold, 'center', 800);
  text(ctx, `Foes standing ${foesAlive().length}/7 · Heroes standing ${heroesAlive().length}/5`, x + PANEL_W / 2, y + 42, 13.5, COLORS.dim, 'center');

  if (!unit) return;
  // Active unit card
  const cardY = y + 58;
  roundRect(ctx, x + 14, cardY, PANEL_W - 28, 118, 10);
  ctx.fillStyle = unit.side === 'hero' ? 'rgba(74,52,24,0.55)' : 'rgba(84,32,28,0.55)';
  ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? '#8a6a30' : '#8a4038';
  ctx.stroke();
  drawFigure(ctx, x + 58, cardY + 66, 1.25, unit, now);
  text(ctx, unit.name, x + 104, cardY + 24, 21, COLORS.ink, 'left', 800);
  text(ctx, unit.title + (unit.boss ? ' · BOSS' : ''), x + 104, cardY + 47, 14, unit.color);
  text(ctx, `HP ${unit.hp}/${unit.maxHp}   Move ${unit.move}   Range ${unit.range[0]}–${unit.range[1]}`, x + 104, cardY + 70, 14.5, COLORS.ink);
  text(ctx, `ATK ${unit.atk} · DEF ${unit.def} · Hit ${unit.hit}% · Speed ${unit.speed}`, x + 104, cardY + 91, 13.5, COLORS.dim);
  const status = [
    unit.burn ? '🔥 burning' : '', unit.poison ? '☠ poisoned' : '',
    unit.marked ? '◎ marked' : '', unit.shield ? `🛡 shield ${unit.shield}` : '',
  ].filter(Boolean).join('  ');
  if (status) text(ctx, status, x + 104, cardY + 109, 12.5, '#ffb14e');

  // Ability line
  const abY = cardY + 136;
  const ready = unit.cd === 0 && !unit.acted;
  text(ctx, `✦ ${unit.ability.name}${unit.cd ? ` — ready in ${unit.cd} turn${unit.cd > 1 ? 's' : ''}` : ready ? ' — READY' : ''}`,
    x + 18, abY, 16, ready ? COLORS.gold : COLORS.faint, 'left', 800);
  wrapText(ctx, unit.ability.blurb, x + 18, abY + 21, PANEL_W - 36, 13.5, COLORS.dim);

  // Forecast / terrain box
  const boxY = abY + 58;
  roundRect(ctx, x + 14, boxY, PANEL_W - 28, 128, 10);
  ctx.fillStyle = 'rgba(18,10,20,0.75)';
  ctx.fill();
  ctx.strokeStyle = '#3d2a44';
  ctx.stroke();
  const target = S.phase === 'player' ? currentTarget(unit) : null;
  if (S.phase === 'player' && S.mode === 'ability' && unit.side === 'hero') {
    text(ctx, `✦ ${unit.ability.name.toUpperCase()} — AIMING`, x + 26, boxY + 20, 15, COLORS.gold, 'left', 800);
    wrapText(ctx, unit.ability.blurb, x + 26, boxY + 46, PANEL_W - 52, 14, COLORS.ink);
    let detail = 'Gold tiles are valid targets. Click / Enter to unleash, Esc to cancel.';
    if (unit.cls === 'mage') {
      const caught = S.units.filter((u) => u.alive && u.side === 'foe' &&
        novaTiles(S.cursor.x, S.cursor.y).some((t) => t.x === u.x && t.y === u.y));
      detail = caught.length
        ? `Blast catches ${caught.map((u) => u.name).join(' + ')}: 9 damage each, set burning.`
        : 'Aim the cross onto foes — the orange tiles are the blast.';
    } else if (unit.cls === 'cleric') {
      detail = 'Green tiles are allies in mend range: +13 HP and cleanse.';
    } else if (unit.cls === 'knight') {
      const caught = S.units.filter((u) => u.alive && u.side === 'foe' && manhattan(unit.x, unit.y, u.x, u.y) === 1);
      detail = caught.length ? `Cleave hits ${caught.map((u) => u.name).join(' + ')} for 8 each.` : detail;
    }
    wrapText(ctx, detail, x + 26, boxY + 92, PANEL_W - 52, 13.5, '#ffd76a');
  } else if (target && unit.side === 'hero') {
    const opts = S.mode === 'ability' && (unit.cls === 'archer')
      ? { bonus: 4, ignoreCover: true, noCounter: true }
      : S.mode === 'ability' && unit.cls === 'lancer'
        ? { bonus: 5, noCounter: true } : {};
    const f = forecast(unit, target, opts);
    text(ctx, `⚔ FORECAST — ${unit.name} → ${target.name}`, x + 26, boxY + 20, 15, '#ff9a8a', 'left', 800);
    text(ctx, `Hit ${f.hit}%    Damage ${f.dmg}${f.lethal ? '  ☠ LETHAL' : ''}    Crit ${f.crit}% for ${f.critDmg}`, x + 26, boxY + 46, 16, COLORS.ink, 'left', 700);
    text(ctx, `${target.name}: HP ${target.hp}/${target.maxHp}${target.shield ? ` + shield ${target.shield}` : ''} · ${terrainAt(target.x, target.y).name}`, x + 26, boxY + 70, 13.5, COLORS.dim);
    const why = f.notes.length ? f.notes.join(' · ') : 'clear shot, no modifiers';
    text(ctx, `Why: ${why}`, x + 26, boxY + 92, 13.5, '#ffd76a');
    text(ctx, f.counter ? `⚠ Counterattack for ${f.counter} if they survive.` : 'No counterattack from this range.', x + 26, boxY + 113, 13.5, f.counter ? '#ff9a8a' : '#8df0a8');
  } else {
    const t = terrainAt(S.cursor.x, S.cursor.y);
    text(ctx, `⌖ ${t.name}${t.glyph ? ' — ' + t.glyph : ''}`, x + 26, boxY + 20, 15, COLORS.ink, 'left', 800);
    const lines = terrainHelp(terrainChar(S.cursor.x, S.cursor.y));
    lines.forEach((line, i) => text(ctx, line, x + 26, boxY + 46 + i * 21, 13.5, COLORS.dim));
    const hovered = unitAt(S.cursor.x, S.cursor.y);
    if (hovered && hovered.id !== unit.id) {
      text(ctx, `${hovered.name} · ${hovered.title} · HP ${hovered.hp}/${hovered.maxHp}`, x + 26, boxY + 110, 13.5, hovered.color);
    }
  }

  // Buttons
  for (const button of BUTTONS) drawButton(ctx, button, unit);
  const modeLabel = (S.phase === 'enemy' || S.phase === 'enemy-wait') ? 'Enemy turn — the Warden’s force is acting…'
    : S.mode === 'attack' ? 'Choose a foe in the red range (click / Enter).'
    : S.mode === 'ability' ? `Aim ${unit.ability.name} (click / Enter, Esc cancels).`
    : unit.moved ? 'Now attack, use your ability, or end turn.' : 'Click a blue tile to move — numbers are move cost.';
  text(ctx, modeLabel, x + PANEL_W / 2, 584, 13.5, COLORS.gold, 'center', 700);

  // Battle log tail
  const tail = S.log.slice(-3);
  tail.forEach((line, i) => {
    text(ctx, truncate(line, 58), x + 18, 606 + i * 17, 12, COLORS.faint);
  });
}

function terrainHelp(ch) {
  switch (ch) {
    case 'F': return ['Move cost 2. Standing here: attackers', 'suffer −20% hit (cover).'];
    case 'R': return ['Move cost 2. Standing here: attackers', 'suffer −30% hit (heavy cover).'];
    case '^': return ['Move cost 2. High ground: +10% hit,', '+1 max range for bows, −10% to be hit.'];
    case '~': return ['The Ember River cannot be crossed', 'here. Use the stone bridge.'];
    case '=': return ['The one crossing. Whoever holds the', 'bridge decides the battle.'];
    default: return ['Move cost 1. No cover — a brave', 'place to stand, a poor one to stay.'];
  }
}

function buttonEnabled(button, unit) {
  if (S.phase !== 'player' || !unit || unit.side !== 'hero') return false;
  if (button.id === 'attack') return !unit.acted && attackTargets(unit).length > 0;
  if (button.id === 'ability') return !unit.acted && unit.cd === 0 && abilityTargets(unit).list.length > 0;
  if (button.id === 'undo') return unit.moved && !unit.acted && !!unit.prevPos;
  if (button.id === 'wait') return true;
  return false;
}

function drawButton(ctx, button, unit) {
  const enabled = buttonEnabled(button, unit);
  const selected = (button.id === 'attack' && S.mode === 'attack') || (button.id === 'ability' && S.mode === 'ability');
  roundRect(ctx, button.x, button.y, button.w, button.h, 10);
  ctx.fillStyle = selected ? '#6b4420' : enabled ? '#3a2745' : 'rgba(40,28,48,0.55)';
  ctx.fill();
  ctx.strokeStyle = selected ? COLORS.gold : enabled ? '#7a5a8a' : '#443350';
  ctx.lineWidth = selected ? 3 : 2;
  ctx.stroke();
  let label = button.label;
  if (button.id === 'ability' && unit) label = `✦ ${unit.ability.name}${unit.cd ? ` (${unit.cd})` : ''}`;
  if (button.id === 'attack' && unit && !unit.acted && attackTargets(unit).length === 0) label = '⚔ Attack (no target)';
  text(ctx, label, button.x + button.w / 2 - 8, button.y + button.h / 2, 15.5,
    enabled || selected ? COLORS.ink : COLORS.faint, 'center', 800);
  text(ctx, button.hint, button.x + button.w - 16, button.y + button.h / 2, 12, COLORS.faint, 'center', 700);
}

function drawBottomBar(ctx) {
  ctx.fillStyle = 'rgba(20,12,24,0.88)';
  ctx.fillRect(0, 648, VIEW_W, 72);
  ctx.fillStyle = COLORS.gold;
  ctx.fillRect(0, 648, VIEW_W, 2);
  text(ctx, 'Mouse: click blue tile = move · red-ringed foe = forecast, click again = strike · Keys: Arrows/WASD cursor · Enter confirm · 1 Attack · 2 Ability · 3 End turn · U undo · H help · M ' + (isMuted() ? 'unmute' : 'mute') + ' · R restart',
    VIEW_W / 2, 672, 14.5, COLORS.dim, 'center');
  const last = S.log[S.log.length - 1] || '';
  text(ctx, truncate(last, 118), VIEW_W / 2, 698, 14, COLORS.ink, 'center', 700);
}

function drawBanner(ctx, now) {
  const remain = S.bannerUntil - now;
  const alpha = Math.min(1, remain / 350, (1600 - remain) / 200 + 0.2);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const w = 620, x = (VIEW_W - w) / 2, y = 300;
  roundRect(ctx, x, y, w, 92, 14);
  ctx.fillStyle = 'rgba(24,12,20,0.88)';
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(ctx, S.banner.text, VIEW_W / 2, y + 34, 30, COLORS.gold, 'center', 800);
  if (S.banner.sub) text(ctx, S.banner.sub, VIEW_W / 2, y + 66, 16, COLORS.ink, 'center');
  ctx.restore();
}

function drawTitle(ctx, now) {
  ctx.fillStyle = 'rgba(14,8,16,0.78)';
  ctx.fillRect(0, 72, VIEW_W, VIEW_H - 72);
  text(ctx, '⚑ EMBERBANNER ⚑', VIEW_W / 2, 138, 62, COLORS.gold, 'center', 800);
  text(ctx, '— VALE OF CINDERS —', VIEW_W / 2, 184, 26, COLORS.ink, 'center', 700);
  text(ctx, 'Five heroes. One bridge. The Cinder Warden holds the far bank.', VIEW_W / 2, 220, 19, COLORS.dim, 'center');
  text(ctx, 'Turn order runs by speed — move on the blue tiles, strike the red-ringed foes,', VIEW_W / 2, 252, 16.5, COLORS.ink, 'center');
  text(ctx, 'hide in pines and ruins for cover, take the hills for range, and read every forecast before you commit.', VIEW_W / 2, 276, 16.5, COLORS.ink, 'center');

  const heroes = S.units.filter((u) => u.side === 'hero');
  const foes = S.units.filter((u) => u.side === 'foe');
  text(ctx, 'THE EMBERBANNER COMPANY', 330, 322, 16, '#ffe9a8', 'center', 800);
  heroes.forEach((unit, i) => {
    const x = 110 + i * 112;
    drawFigure(ctx, x, 386, 1.15, unit, now);
    text(ctx, unit.name.replace('Ser ', '').replace('Mother ', ''), x, 428, 13.5, COLORS.ink, 'center', 700);
    text(ctx, unit.title.replace('Banner ', '').replace('Vale ', '').replace('Ember ', '').replace('Dawn ', '').replace('Sky ', ''), x, 447, 12, COLORS.dim, 'center');
    text(ctx, `✦ ${unit.ability.name}`, x, 466, 11.5, COLORS.gold, 'center');
  });
  text(ctx, 'THE CINDER WARDEN’S FORCE', 950, 322, 16, '#ff9a8a', 'center', 800);
  foes.forEach((unit, i) => {
    const x = 700 + i * 84;
    drawFigure(ctx, x, 386, unit.boss ? 1.3 : 1.05, unit, now);
    text(ctx, unit.name.replace('Warden ', ''), x, 428, 12.5, COLORS.ink, 'center', 700);
    text(ctx, unit.boss ? 'BOSS' : unit.title.replace('Cinder ', '').replace('Ash ', '').replace('Cult ', '').replace('River ', ''), x, 447, 11, unit.boss ? '#ff8a70' : COLORS.dim, 'center');
  });
  text(ctx, 'Win: defeat all 7 foes.  Lose: all 5 heroes fall.  Counterattacks punish careless charges — the forecast warns you.', VIEW_W / 2, 512, 15.5, COLORS.dim, 'center');

  roundRect(ctx, TITLE_START.x, TITLE_START.y, TITLE_START.w, TITLE_START.h, 12);
  ctx.fillStyle = '#6b4420';
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '⚔  TO BATTLE  (Enter)', VIEW_W / 2, TITLE_START.y + TITLE_START.h / 2, 24, '#fff3d8', 'center', 800);
}

function drawEnd(ctx, now) {
  const won = S.phase === 'victory';
  ctx.fillStyle = won ? 'rgba(30,22,8,0.80)' : 'rgba(16,6,10,0.84)';
  ctx.fillRect(0, 72, VIEW_W, VIEW_H - 72);
  text(ctx, won ? '⚑ VICTORY ⚑' : 'THE BANNER FALLS', VIEW_W / 2, 170, 60, won ? COLORS.gold : '#ff8a70', 'center', 800);
  text(ctx, won ? 'Warden Malach is broken, the bridge is yours, and the Vale of Cinders breathes again.'
    : 'The Warden keeps the far bank. The embers remember the company that tried.',
  VIEW_W / 2, 222, 18, COLORS.ink, 'center');
  if (won) {
    text(ctx, `BATTLE GRADE  ${battleGrade()}`, VIEW_W / 2, 286, 40, '#ffe9a8', 'center', 800);
  }
  const stats = [
    ['Rounds fought', String(S.round)],
    ['Foes defeated', `${S.stats.kills} / 7`],
    ['Heroes standing', `${heroesAlive().length} / 5`],
    ['Damage dealt', String(S.stats.dealt)],
    ['Healing done', String(S.stats.heals)],
  ];
  stats.forEach(([label, value], i) => {
    const x = 340 + i * 152;
    roundRect(ctx, x - 66, 340, 132, 84, 10);
    ctx.fillStyle = 'rgba(36,22,39,0.92)';
    ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.stroke();
    text(ctx, value, x, 372, 28, COLORS.ink, 'center', 800);
    text(ctx, label, x, 404, 12.5, COLORS.dim, 'center');
  });
  const survivors = S.units.filter((u) => u.side === 'hero');
  survivors.forEach((unit, i) => {
    const x = 440 + i * 100;
    ctx.save();
    if (!unit.alive) ctx.globalAlpha = 0.32;
    drawFigure(ctx, x, 478, 1.05, unit, now);
    ctx.restore();
    text(ctx, unit.alive ? `${unit.name} · ${unit.hp} HP` : `${unit.name} · fallen`, x, 516, 12, unit.alive ? COLORS.dim : '#ff9a8a', 'center');
  });
  roundRect(ctx, END_RESTART.x, END_RESTART.y + 30, END_RESTART.w, END_RESTART.h, 12);
  ctx.fillStyle = '#6b4420';
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '↻  FIGHT AGAIN  (R)', VIEW_W / 2, END_RESTART.y + 30 + END_RESTART.h / 2, 23, '#fff3d8', 'center', 800);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(12,7,14,0.88)';
  ctx.fillRect(190, 96, 900, 540);
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(190, 96, 900, 540);
  text(ctx, 'HOW TO COMMAND THE EMBERBANNER', VIEW_W / 2, 140, 30, COLORS.gold, 'center', 800);
  const lines = [
    'Turn order (top strip) runs by Speed, reshuffled every round. Gold ▼ is acting now.',
    'On a hero’s turn: move once (blue tiles, numbers = terrain cost) and act once, in any order.',
    'Attack: foes in range wear a red ring. Click one to read the forecast — hit %, damage,',
    'crit, cover reasons and the counterattack — then click again (or Enter) to strike.',
    'Ability (✦, key 2): Cleave · Piercing Shot · Ember Nova · Radiant Mend · Sky Charge.',
    'Terrain matters: pines −20% and ruins −30% to be hit; hills +10% hit and +1 bow range;',
    'the river is impassable except at the stone bridge. Marked foes are +20% easier to hit.',
    'Burn and poison bite for 3 at the start of the victim’s turn; the Cleric cleanses both.',
    'The Warden slams and shields himself when hurt; his acolyte mends, his hexer blasts clusters.',
    '',
    'Keys: Arrows/WASD cursor · Enter confirm · 1 Attack · 2 Ability · 3 End turn · U undo move',
    'Esc cancel targeting · H help · M mute · R restart.  Mouse does everything too.',
    '',
    'Win by defeating all 7 foes. Lose if all 5 heroes fall. Press H or Esc to return.',
  ];
  lines.forEach((line, i) => text(ctx, line, VIEW_W / 2, 190 + i * 30, 16.5, COLORS.ink, 'center'));
}

function wrapText(ctx, str, x, y, maxW, size, color) {
  ctx.font = `600 ${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color);
      line = word; yy += size + 5;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color);
  return yy;
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}
