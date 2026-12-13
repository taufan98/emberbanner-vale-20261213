// Deterministic screenshot scenes (?shot=cover|ability|title|victory&seed=N).
// Each stages a real mid-battle state through the same state the rules use —
// positions, wounds, turn order, targeting mode — never a mock image.

import { S, newBattle, log, floater, burst } from './world.js';

function place(name, x, y, hp = null) {
  const unit = S.units.find((u) => u.name === name);
  unit.x = x; unit.y = y; unit.dx = x; unit.dy = y; unit.pathQueue = [];
  if (hp !== null) unit.hp = hp;
  return unit;
}

function setActive(name) {
  const unit = S.units.find((u) => u.name === name);
  S.order = S.units.filter((u) => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? a.id - b.id : a.side === 'hero' ? -1 : 1))
    .map((u) => u.id);
  S.turnIdx = S.order.indexOf(unit.id);
  S.phase = unit.side === 'hero' ? 'player' : 'enemy';
  S.banner = null;
  S.autoEndAt = 0;
  S.enemyStepAt = 0;
  return unit;
}

// A shared mid-battle: the company has forced the bridge, everyone is bloodied.
function stageBridgeBattle(seed) {
  newBattle(seed);
  S.round = 3;
  place('Ser Branna', 5, 3, 29);
  place('Wren', 4, 2, 26);
  place('Kael', 3, 5, 19);
  place('Mother Sova', 4, 4, 24);
  place('Tilo', 6, 4, 22);
  place('Ghor', 7, 2, 21);
  place('Vess', 10, 1, 24);
  place('Warden Malach', 8, 3, 44).shield = 8;
  place('Sibil', 9, 4, 23);
  place('Nyx', 7, 5, 17);
  place('Dain', 8, 6, 20);
  place('Pell', 10, 6, 25);
  S.log = [];
  log('Round 3 — the company holds the stone bridge.');
  log('Ser Branna hits Ghor for 8. Ghor counters for 4.');
  log('Warden Malach shields himself. Break the shield!');
  S.stats = { dealt: 74, taken: 41, kills: 0, lost: 0, heals: 13 };
}

export function stageShot(name, seed) {
  S.shotFreeze = true;
  if (name === 'title') {
    newBattle(seed);
    S.phase = 'title';
    S.banner = null;
    return;
  }
  if (name === 'victory') {
    stageBridgeBattle(seed);
    S.round = 6;
    for (const foe of S.units.filter((u) => u.side === 'foe')) {
      foe.alive = false; foe.hp = 0;
    }
    place('Ser Branna', 8, 3, 17);
    place('Wren', 7, 1, 14);
    place('Kael', 6, 4, 9);
    place('Mother Sova', 7, 4, 21);
    const tilo = place('Tilo', 9, 5, 0);
    tilo.alive = false;
    S.stats = { dealt: 196, taken: 88, kills: 7, lost: 1, heals: 39 };
    S.phase = 'victory';
    S.banner = null;
    S.log = ['Warden Malach falls to Ser Branna.', 'The far bank is yours.'];
    return;
  }
  if (name === 'ability') {
    stageBridgeBattle(seed);
    place('Kael', 6, 3, 19);
    place('Ser Branna', 5, 4, 29);
    place('Tilo', 6, 6, 22);
    const mage = setActive('Kael');
    mage.cd = 0; mage.moved = true; mage.acted = false;
    S.mode = 'ability';
    S.cursor = { x: 8, y: 4 };
    S.targetId = null;
    log('Kael aims Ember Nova between the Warden and Sibil.');
    return;
  }
  // cover: Wren to act, blue move tiles, red-ringed Ghor, live forecast.
  stageBridgeBattle(seed);
  const wren = setActive('Wren');
  wren.cd = 0; wren.moved = false; wren.acted = false;
  S.mode = 'move';
  const ghor = S.units.find((u) => u.name === 'Ghor');
  S.targetId = ghor.id;
  S.cursor = { x: 3, y: 1 };
  floater(7, 2, '−8', '#ffd76a', true);
  burst(7, 2, '#ffc46a', 10, 0.8);
  log('Wren to act — Ghor is in bow range. Read the forecast!');
}
