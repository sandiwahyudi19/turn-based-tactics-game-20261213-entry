'use strict';
/* Ashen Banner — static game data: terrain, classes, abilities, missions. */
window.AB = window.AB || {};

AB.TERRAIN = {
  '.': { name: 'Ash plain',    cost: 1, cover: 0,  desc: 'Open ground.' },
  'F': { name: 'Charwood',     cost: 2, cover: 25, desc: 'Cover: −25% to be hit. Slow to cross.' },
  'H': { name: 'High ground',  cost: 1, cover: 0,  desc: '+10% hit and +2 damage when attacking from here.' },
  '*': { name: 'Ember vent',   cost: 1, cover: 0,  desc: 'Burns for 3 at the start of the standing unit’s turn.' },
  '~': { name: 'Black water',  cost: 99, cover: 0, desc: 'Impassable.' },
  '#': { name: 'Ruin wall',    cost: 99, cover: 0, desc: 'Impassable and blocks line of sight.' },
};

/* ability: {id,name,icon,cd,range:[min,max],target:'enemy'|'ally'|'tile'|'self',desc} */
AB.HEROES = [
  { id:'kael', name:'Ser Kael', cls:'Knight', color:'#e8b64c', dark:'#8a6420', hp:34, move:4, dmg:9,  range:[1,1], acc:90,
    blurb:'Oathbound shield of the Banner. Holds the line so others do not have to.',
    abilities:[
      { id:'bash', name:'Shield Bash', icon:'⛨', cd:2, range:[1,1], target:'enemy', desc:'6 damage and Stun: the foe loses its next turn.' },
      { id:'rally', name:'Rally', icon:'⚑', cd:3, range:[0,0], target:'self', desc:'Heal every ally within 2 tiles for 5 and cleanse Burn.' },
    ]},
  { id:'wren', name:'Wren', cls:'Ranger', color:'#7fc96b', dark:'#3d6b31', hp:24, move:5, dmg:8, range:[2,4], acc:85,
    blurb:'Ashwood scout. Kills from the treeline and is gone before the echo.',
    abilities:[
      { id:'volley', name:'Ember Volley', icon:'☄', cd:3, range:[2,4], target:'tile', desc:'Rain arrows on a tile: 6 damage to every foe on or beside it.' },
      { id:'mark', name:'Deadeye Mark', icon:'◎', cd:2, range:[2,5], target:'enemy', desc:'Mark a foe: it takes +4 damage from every hit for 2 rounds.' },
    ]},
  { id:'solenne', name:'Solenne', cls:'Pyromancer', color:'#f2762e', dark:'#8f3c12', hp:22, move:4, dmg:10, range:[1,3], acc:82,
    blurb:'She bargained with the ember vents and won. Mostly.',
    abilities:[
      { id:'fireball', name:'Fireball', icon:'✹', cd:3, range:[1,3], target:'tile', desc:'Explode a tile: 9 damage to every foe on or beside it, and Burn.' },
      { id:'immolate', name:'Immolate', icon:'♨', cd:2, range:[1,3], target:'enemy', desc:'5 damage now and Burn for 4 at each of its next 2 turns.' },
    ]},
  { id:'mira', name:'Sister Mira', cls:'Cleric', color:'#e8e3d5', dark:'#8d8570', hp:26, move:4, dmg:7, range:[1,3], acc:84,
    blurb:'Field surgeon of the last chapel. Her prayers have a recoil.',
    abilities:[
      { id:'mend', name:'Mend', icon:'✚', cd:1, range:[0,3], target:'ally', desc:'Restore 12 health to an ally (or herself).' },
      { id:'smite', name:'Dawn Smite', icon:'☀', cd:3, range:[1,3], target:'enemy', desc:'11 radiant damage that never misses and ignores cover.' },
    ]},
];

AB.ENEMIES = {
  brute:   { cls:'Ash Brute',   color:'#b04a4a', dark:'#5e2323', hp:30, move:3, dmg:9,  range:[1,1], acc:78, score:100 },
  archer:  { cls:'Grave Archer',color:'#9a7fc9', dark:'#4c3a6e', hp:20, move:4, dmg:7,  range:[2,4], acc:78, score:120 },
  cultist: { cls:'Ember Cultist',color:'#d95f8e',dark:'#6e2a45', hp:22, move:4, dmg:8,  range:[1,3], acc:78, score:140 },
  wraith:  { cls:'Cinder Wraith',color:'#6fb7c9',dark:'#2e5561', hp:18, move:6, dmg:7,  range:[1,1], acc:84, score:160 },
  boss:    { cls:'The Ashen King',color:'#e03e2d',dark:'#57150d',hp:64, move:3, dmg:12, range:[1,2], acc:82, score:600 },
};
AB.ENEMY_NAMES = {
  brute:['Ghor','Makka','Urz'], archer:['Vess','Ilka','Thren'], cultist:['Mother Pyre','Sef','Ondine'],
  wraith:['The Pale Guest','Sorrow','Vigil'], boss:['The Ashen King'],
};

AB.MISSIONS = [
  { id:0, name:'I · The Burned Ford', brief:'Cultists hold the ford. Take the crossing and leave none standing.',
    objective:'Defeat every enemy.',
    map:[
      '....F..F..',
      '.F...~~.H.',
      '...#.~~...',
      '.H..#~~.F.',
      '....~~....',
      '.F..~~.#..',
      '...H~~..F.',
      '....F..*..',
    ],
    heroes:[[0,1],[0,3],[0,5],[1,6]],
    enemies:[['brute',7,3],['archer',8,1],['cultist',8,6],['brute',6,5]],
  },
  { id:1, name:'II · Charwood Ambush', brief:'The charwood remembers every army that entered it. Wraiths hunt between the black trunks — use the trees as cover, and mind the ember vents.',
    objective:'Defeat every enemy. Forest gives cover; vents burn.',
    map:[
      '.F.F..*..F',
      '..#..F....',
      'F...HH..F.',
      '.*..HH.#..',
      '..F....F..',
      '.#..**..F.',
      '....F...#.',
      '.F....F...',
    ],
    heroes:[[0,2],[0,4],[0,6],[1,7]],
    enemies:[['wraith',8,2],['archer',9,0],['cultist',7,5],['brute',6,3],['wraith',9,6],['archer',8,7]],
  },
  { id:2, name:'III · The Ashen Throne', brief:'The King who burned his own kingdom waits on the high ground. Break his guard, mark him, and bring the Banner home.',
    objective:'Slay the Ashen King and his guard.',
    map:[
      '..F....F..',
      '....HH....',
      '.#..HH..#.',
      '....**....',
      '.F......F.',
      '...#..#...',
      '..*....*..',
      '....FF....',
    ],
    heroes:[[3,7],[4,7],[5,7],[6,7]],
    enemies:[['boss',4,1],['brute',3,2],['brute',6,2],['cultist',2,1],['archer',7,1],['wraith',1,4],['wraith',8,4]],
  },
];
