// Emberbanner — Vale of Cinders: board geometry, terrain table, class roster and
// the action-button layout. Pure data; world.js holds the rules that read it.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const COLS = 12;
export const ROWS = 8;
export const TILE = 68;
export const BOARD_X = 24;
export const BOARD_Y = 88;
export const PANEL_X = 864;
export const PANEL_W = 392;

// The Vale of Cinders: a river split by one stone bridge, pine woods and ruined
// watch-walls for cover, ash hills for high ground. . plain  F forest  R ruins
// ^ hill  ~ river (impassable)  = bridge
export const MAP_ROWS = [
  '..FF....^^..',
  '.F...RR...^.',
  '....F~~..F..',
  '..R..==..R..',
  '..R..==..F..',
  '....F~~..R..',
  '.^...RR...F.',
  '..^^....FF..',
];

export const TERRAIN = {
  '.': { name: 'Ashen Plain', cost: 1, cover: 0, glyph: '' },
  F: { name: 'Cinder Pines', cost: 2, cover: 20, glyph: 'COVER +20' },
  R: { name: 'Ruined Wall', cost: 2, cover: 30, glyph: 'COVER +30' },
  '^': { name: 'Ash Hill', cost: 2, cover: 10, high: true, glyph: 'HIGH GROUND' },
  '~': { name: 'Ember River', cost: Infinity, cover: 0, glyph: 'IMPASSABLE' },
  '=': { name: 'Stone Bridge', cost: 1, cover: 0, glyph: 'CHOKEPOINT' },
};

// Five heroes of the Emberbanner company. range is [min, max] in Manhattan tiles.
export const HERO_CLASSES = {
  knight: {
    title: 'Banner Knight', hp: 46, move: 4, speed: 6, atk: 12, def: 4, hit: 88,
    range: [1, 1], color: '#e8b34b', dark: '#8a5a1d', weapon: 'sword',
    ability: { name: 'Cleave', key: '2', cd: 3, blurb: 'Strike every adjacent foe for 8.' },
    blurb: 'Armoured anchor. Holds the bridge, cleaves crowds.',
  },
  archer: {
    title: 'Vale Archer', hp: 31, move: 5, speed: 8, atk: 11, def: 1, hit: 90,
    range: [2, 3], color: '#7fc46a', dark: '#3c6b2e', weapon: 'bow',
    ability: { name: 'Piercing Shot', key: '2', cd: 3, blurb: 'Range 2–4, ignores cover, +4 damage, marks the target.' },
    blurb: 'Long bow. Deadly from hills, helpless up close.',
  },
  mage: {
    title: 'Ember Mage', hp: 29, move: 4, speed: 7, atk: 13, def: 0, hit: 84,
    range: [1, 2], color: '#e06a4e', dark: '#8c3220', weapon: 'staff',
    ability: { name: 'Ember Nova', key: '2', cd: 3, blurb: 'Blast a tile at range 3: 9 damage in a cross, sets foes burning.' },
    blurb: 'Fire that splashes. Burns whole formations.',
  },
  cleric: {
    title: 'Dawn Cleric', hp: 33, move: 4, speed: 6, atk: 8, def: 2, hit: 86,
    range: [1, 2], color: '#f2e3b3', dark: '#a8894a', weapon: 'mace',
    ability: { name: 'Radiant Mend', key: '2', cd: 2, blurb: 'Heal an ally at range 3 for 13 and cleanse poison and burn.' },
    blurb: 'Keeps the banner standing. Mend, cleanse, smite.',
  },
  lancer: {
    title: 'Sky Lancer', hp: 36, move: 6, speed: 9, atk: 11, def: 2, hit: 89,
    range: [1, 1], color: '#5aa7d6', dark: '#2c5f82', weapon: 'spear',
    ability: { name: 'Sky Charge', key: '2', cd: 3, blurb: 'Leap to a foe 2–3 tiles away and strike for +5 damage.' },
    blurb: 'Fastest blade on the field. Charges through gaps.',
  },
};

// The Cinder Warden's force, holding the far bank.
export const FOE_CLASSES = {
  brute: {
    title: 'Cinder Brute', hp: 33, move: 4, speed: 6, atk: 8, def: 3, hit: 82,
    range: [1, 1], color: '#b0524a', dark: '#5f2721', weapon: 'axe',
    ability: { name: 'Sunder', cd: 3, blurb: 'A heavy adjacent blow, +6 damage.' },
    blurb: 'Horned wall of muscle and ash-iron.',
  },
  skirmisher: {
    title: 'Ash Skirmisher', hp: 22, move: 6, speed: 9, atk: 7, def: 1, hit: 88,
    range: [1, 1], color: '#9a6fc0', dark: '#553a75', weapon: 'dagger',
    ability: { name: 'Venom Edge', cd: 3, blurb: 'Adjacent strike that poisons for 3 a turn.' },
    blurb: 'Hooded knives that never stand still.',
  },
  hexer: {
    title: 'Hexer', hp: 21, move: 4, speed: 7, atk: 8, def: 0, hit: 84,
    range: [1, 2], color: '#c04e7a', dark: '#6e2440', weapon: 'staff',
    ability: { name: 'Hex Nova', cd: 3, blurb: 'Blasts a cross of tiles and burns heroes.' },
    blurb: 'Curses spoken in ember and spite.',
  },
  cultarcher: {
    title: 'Cult Archer', hp: 22, move: 5, speed: 8, atk: 7, def: 1, hit: 87,
    range: [2, 3], color: '#c98a4b', dark: '#7a4d20', weapon: 'bow',
    ability: { name: 'Piercing Shot', cd: 3, blurb: 'Ignores cover, marks the target.' },
    blurb: 'Shoots from the ruined watch-walls.',
  },
  raider: {
    title: 'River Raider', hp: 26, move: 5, speed: 8, atk: 8, def: 2, hit: 86,
    range: [1, 1], color: '#4fae9b', dark: '#276557', weapon: 'sword',
    ability: { name: 'Sunder', cd: 3, blurb: 'A heavy adjacent blow, +5 damage.' },
    blurb: 'Crosses where the river looks shallowest.',
  },
  acolyte: {
    title: 'Ash Acolyte', hp: 25, move: 4, speed: 6, atk: 7, def: 1, hit: 85,
    range: [1, 2], color: '#d6c9a8', dark: '#8a7a52', weapon: 'mace',
    ability: { name: 'Ash Mend', cd: 2, blurb: 'Heals a wounded ally at range 3.' },
    blurb: 'Patches the Warden’s line back together.',
  },
  warden: {
    title: 'The Cinder Warden', hp: 50, move: 4, speed: 5, atk: 10, def: 4, hit: 86,
    range: [1, 1], color: '#e04e3a', dark: '#6e1a10', weapon: 'axe', boss: true,
    ability: { name: 'Ember Slam', cd: 3, blurb: 'Slams every adjacent hero and shields himself.' },
    blurb: 'Keeper of the far bank. End him, end the battle.',
  },
};

export const HERO_DEPLOY = [
  { cls: 'knight', name: 'Ser Branna', x: 1, y: 3 },
  { cls: 'archer', name: 'Wren', x: 0, y: 2 },
  { cls: 'mage', name: 'Kael', x: 0, y: 5 },
  { cls: 'cleric', name: 'Mother Sova', x: 1, y: 4 },
  { cls: 'lancer', name: 'Tilo', x: 2, y: 6 },
];

export const FOE_DEPLOY = [
  { cls: 'brute', name: 'Ghor', x: 9, y: 2 },
  { cls: 'cultarcher', name: 'Vess', x: 11, y: 1 },
  { cls: 'warden', name: 'Warden Malach', x: 10, y: 3 },
  { cls: 'hexer', name: 'Sibil', x: 11, y: 4 },
  { cls: 'skirmisher', name: 'Nyx', x: 10, y: 5 },
  { cls: 'raider', name: 'Dain', x: 9, y: 6 },
  { cls: 'acolyte', name: 'Pell', x: 11, y: 6 },
];

// Action buttons drawn in the side panel; input.js hit-tests the same rects.
export const BUTTONS = [
  { id: 'attack', label: '⚔  Attack', hint: '1', x: PANEL_X + 18, y: 468, w: 172, h: 46 },
  { id: 'ability', label: '✦  Ability', hint: '2', x: PANEL_X + 202, y: 468, w: 172, h: 46 },
  { id: 'undo', label: '↩  Undo move', hint: 'U', x: PANEL_X + 18, y: 524, w: 172, h: 42 },
  { id: 'wait', label: '⏳  End turn', hint: '3', x: PANEL_X + 202, y: 524, w: 172, h: 42 },
];

export const COLORS = {
  ink: '#f5ead2', dim: '#c9b896', faint: '#8d7c5f',
  panel: '#241627', panelEdge: '#4a3350', gold: '#e8b34b',
  moveBlue: 'rgba(84,166,255,0.42)', attackRed: 'rgba(255,84,72,0.45)',
  healGreen: 'rgba(96,220,140,0.45)', abilityGold: 'rgba(255,190,70,0.45)',
};
