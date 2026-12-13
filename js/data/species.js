// 生物データ（ARKのバランスを参考に調整）
// temper: passive=逃げる/無抵抗 skittish=臆病 territorial=縄張り aggressive=好戦的
export const SPECIES = {
  dodo: { n: 'ドードー', shape: 'bird', temper: 'passive', diet: 'herb', sc: 0.65, r: 0.45, h: 0.91, hp: 40, st: 150, fd: 450, wt: 50, me: 5, spd: [1.6, 3.6], tor: 30,
    atk: { r: 1.0, cd: 1.2 }, tame: { u: 5, ei: 2, td: 0.004, kib: 1 }, egg: 's', xp: 4, drop: { meat: [1, 3], hide: [0, 1] },
    biome: { beach: 4, grass: 4, forest: 1 }, pack: [1, 3], lvCap: 60, col: [0x8f7a5b, 0xd9cba6, 0xc9a23a], cave: true },
  parasaur: { n: 'パラサウロロフス', shape: 'biped', temper: 'skittish', diet: 'herb', sc: 1.23, r: 1.0, h: 2.65, hp: 200, st: 300, fd: 1500, wt: 220, me: 10, spd: [3.2, 11], tor: 150,
    atk: { r: 2.2, cd: 1.3 }, tame: { u: 12, ei: 3, td: 0.004, kib: 1 }, ride: true, egg: 's', xp: 10, drop: { meat: [5, 9], hide: [3, 6] },
    biome: { beach: 2, grass: 4, forest: 3 }, pack: [1, 2], lvCap: 100, col: [0x6f8f4a, 0xd8cf9a, 0xb5563a], gather: { berry: 1.5, thatch: 1 } },
  trike: { n: 'トリケラトプス', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.09, r: 1.5, h: 3.01, hp: 375, st: 150, fd: 3000, wt: 365, me: 32, spd: [2.6, 8.5], tor: 250,
    atk: { r: 3.0, cd: 1.4 }, tame: { u: 16, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 18, drop: { meat: [8, 14], hide: [6, 10], keratin: [2, 5] },
    biome: { beach: 1, grass: 4, forest: 2 }, pack: [1, 2], col: [0x5f6b3e, 0xc9b98a, 0x8a3b2a], gather: { berry: 4, thatch: 1 } },
  stego: { n: 'ステゴサウルス', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.1, r: 1.8, h: 3.34, hp: 600, st: 100, fd: 3000, wt: 320, me: 38, spd: [2.4, 7], tor: 380,
    atk: { r: 3.6, cd: 1.6 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 22, drop: { meat: [10, 16], hide: [6, 10], keratin: [4, 8] },
    biome: { grass: 3, forest: 3 }, pack: [1, 2], col: [0x6a7d55, 0xd4c99a, 0xb24a2f], gather: { berry: 3, thatch: 2 } },
  ankylo: { n: 'アンキロサウルス', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.3, r: 1.6, h: 1.57, hp: 700, st: 175, fd: 3000, wt: 250, me: 45, spd: [2.2, 6], tor: 420,
    atk: { r: 3.2, cd: 1.6 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 22, drop: { meat: [8, 14], hide: [5, 9], keratin: [6, 10] },
    biome: { volcano: 3, mountain: 3, grass: 1 }, pack: [1, 1], col: [0x7a6a4e, 0xc0ae86, 0x4a3b2a], gather: { metal: 3, stone: 2.5, flint: 2.5, crystal: 2, obsidian: 2 } },
  bronto: { n: 'ブロントサウルス', shape: 'sauropod', temper: 'territorial', diet: 'herb', sc: 1.14, r: 3.6, h: 10.91, hp: 2070, st: 240, fd: 10000, wt: 1600, me: 36, spd: [2.2, 5.5], tor: 1600,
    atk: { r: 7, cd: 2.2, aoe: 5 }, tame: { u: 30, ei: 5, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 60, drop: { meat: [25, 40], prime: [3, 8], hide: [18, 30] },
    biome: { grass: 1.5, forest: 1.5, swamp: 1 }, pack: [1, 1], col: [0x6c6f5c, 0xc4bfa4, 0x585b47], gather: { wood: 3, berry: 3, thatch: 3 } },
  dilo: { n: 'ディロフォサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 0.6, h: 1.6, hp: 130, st: 150, fd: 1200, wt: 45, me: 6, spd: [3, 7.5], tor: 75,
    atk: { r: 1.5, cd: 1.1, spit: 12 }, tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, egg: 's', xp: 7, drop: { meat: [2, 4], hide: [1, 3] },
    biome: { beach: 2, grass: 2, forest: 3, swamp: 3 }, pack: [1, 2], lvCap: 80, col: [0x5a7a3c, 0xd9d39a, 0xd94a2a], cave: true },
  raptor: { n: 'ラプトル', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 0.94, r: 0.8, h: 1.63, hp: 200, st: 150, fd: 1200, wt: 140, me: 15, spd: [3.6, 12.5], tor: 180,
    atk: { r: 1.8, cd: 0.8 }, tame: { u: 10, ei: 2.5, td: 0.005, kib: 2 }, ride: true, egg: 'm', xp: 14, drop: { meat: [4, 7], hide: [3, 6] }, trib: ['trib_claw', 0.35],
    biome: { grass: 1.5, forest: 2.5, swamp: 2 }, pack: [2, 3], col: [0x8a5a35, 0xe0c9a0, 0x3a2a1a], gather: { meat: 1.5, hide: 1.5 }, cave: true },
  carno: { n: 'カルノタウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.2, r: 1.3, h: 2.74, hp: 420, st: 300, fd: 1200, wt: 250, me: 35, spd: [3.2, 11], tor: 300,
    atk: { r: 2.8, cd: 1.0 }, tame: { u: 16, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 25, drop: { meat: [8, 14], prime: [0, 2], hide: [6, 10] },
    biome: { grass: 0.5, forest: 1.5, volcano: 2, mountain: 2 }, pack: [1, 1], col: [0x9a4a2e, 0xd8b48a, 0x2e1d14], gather: { meat: 2, hide: 2 } },
  rex: { n: 'ティラノサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.04, r: 2.4, h: 4.61, hp: 1100, st: 420, fd: 3000, wt: 500, me: 62, spd: [3.2, 10], tor: 900,
    atk: { r: 4.8, cd: 1.3 }, tame: { u: 24, ei: 5, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 80, drop: { meat: [20, 35], prime: [3, 8], hide: [15, 25] }, trib: ['trib_rex', 0.5],
    biome: { forest: 0.7, volcano: 1.5, snow: 0.4, mountain: 0.6 }, pack: [1, 1], col: [0x5b5236, 0xb9a77d, 0x3a2b1e], gather: { meat: 3, hide: 3, prime: 1.5 } },
  spino: { n: 'スピノサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.07, r: 2.2, h: 5.69, hp: 700, st: 350, fd: 2600, wt: 350, me: 50, spd: [3.2, 11], tor: 750,
    atk: { r: 4.4, cd: 1.1 }, tame: { u: 22, ei: 4.5, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 70, drop: { meat: [18, 30], prime: [2, 6], hide: [12, 20] }, trib: ['trib_spino', 0.5], amph: true,
    biome: { swamp: 2.5, beach: 0.4 }, pack: [1, 1], col: [0x4d6b6e, 0xc8c0a0, 0xb84a2b], gather: { meat: 2.5, hide: 2.5 } },
  ptera: { n: 'プテラノドン', shape: 'flyer', temper: 'skittish', diet: 'carn', sc: 1.4, r: 1.0, h: 1.6, hp: 210, st: 150, fd: 1200, wt: 120, me: 15, spd: [4, 17], tor: 120,
    atk: { r: 2.0, cd: 1.0 }, tame: { u: 8, ei: 2.5, td: 0.005, kib: 2 }, ride: true, fly: true, egg: 'm', xp: 14, drop: { meat: [3, 6], hide: [3, 5] },
    biome: { beach: 2, mountain: 2, grass: 1 }, pack: [1, 2], col: [0x7a6050, 0xd9c8b0, 0xc24a2a] },
  mammoth: { n: 'マンモス', shape: 'mammal', temper: 'territorial', diet: 'herb', sc: 1.2, r: 2.0, h: 3.77, hp: 850, st: 330, fd: 3000, wt: 500, me: 34, spd: [2.8, 8], tor: 900,
    atk: { r: 3.8, cd: 1.5 }, tame: { u: 20, ei: 4, td: 0.003, kib: 2 }, ride: true, egg: null, xp: 40, drop: { meat: [15, 25], prime: [2, 5], hide: [8, 14], pelt: [10, 18] },
    biome: { snow: 3 }, pack: [1, 3], col: [0x6b4a32, 0x5a3c28, 0xe8e0cc], gather: { wood: 4, thatch: 2 } },
  saber: { n: 'サーベルタイガー', shape: 'mammal', temper: 'aggressive', diet: 'carn', sc: 1.05, r: 1.1, h: 1.56, hp: 450, st: 150, fd: 1200, wt: 250, me: 30, spd: [3.4, 12], tor: 300,
    atk: { r: 2.4, cd: 0.9 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 22, drop: { meat: [6, 10], hide: [5, 8], pelt: [6, 10] }, trib: ['trib_saber', 0.4],
    biome: { snow: 2, mountain: 0.7 }, pack: [1, 1], col: [0xc79a5a, 0xf0e2c8, 0x6a4a2a], gather: { meat: 1.5, hide: 2, pelt: 2 } },
  direwolf: { n: 'ダイアウルフ', shape: 'mammal', temper: 'aggressive', diet: 'carn', sc: 0.95, r: 0.9, h: 1.62, hp: 330, st: 260, fd: 1200, wt: 170, me: 25, spd: [3.6, 12.5], tor: 260,
    atk: { r: 2.1, cd: 0.8 }, tame: { u: 12, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 18, drop: { meat: [5, 8], hide: [4, 7], pelt: [5, 9] },
    biome: { snow: 2.5 }, pack: [2, 4], col: [0x6e6a66, 0xcfcac2, 0x3a3836], gather: { meat: 1.5, hide: 1.5, pelt: 1.5 } },
  sarco: { n: 'サルコスクス', shape: 'croc', temper: 'aggressive', diet: 'carn', sc: 1.15, r: 1.3, h: 0.94, hp: 400, st: 200, fd: 1200, wt: 220, me: 35, spd: [2.2, 8.5], tor: 300,
    atk: { r: 3.0, cd: 1.2 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, amph: true, egg: 'm', xp: 22, drop: { meat: [6, 12], hide: [6, 10] }, trib: ['trib_sarco', 0.4],
    biome: { swamp: 3, beach: 0.6 }, pack: [1, 1], col: [0x4d5a36, 0xb8b08a, 0x2c331f], gather: { meat: 1.5, hide: 1.5 } },
  mega: { n: 'メガロドン', shape: 'fish', temper: 'aggressive', diet: 'carn', sc: 1.5, r: 1.5, h: 2.0, hp: 400, st: 1000, fd: 2000, wt: 300, me: 40, spd: [4, 13], tor: 500,
    atk: { r: 3.2, cd: 1.0 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, swim: true, egg: null, xp: 25, drop: { meat: [8, 14], prime: [1, 3], hide: [6, 10] }, trib: ['trib_mega', 0.5],
    biome: { ocean: 3 }, pack: [1, 2], col: [0x56677a, 0xe0e4e8, 0x3a4552], gather: { meat: 1.5 } },
  scorp: { n: 'プルモノスコルピウス', shape: 'scorpion', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 1.0, h: 1.73, hp: 270, st: 200, fd: 1000, wt: 150, me: 20, spd: [2.6, 8], tor: 250,
    atk: { r: 2.4, cd: 1.0, tor: 35 }, tame: { u: 12, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 16, drop: { meat: [3, 6], chitin: [6, 12] },
    biome: { volcano: 2, cave: 3 }, pack: [1, 2], col: [0x4a3a2a, 0x8a6a4a, 0x2a1a10], cave: true },
  spider: { n: 'アラネオ', shape: 'spider', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 0.9, h: 1.35, hp: 225, st: 200, fd: 1000, wt: 100, me: 15, spd: [2.6, 8.5], tor: 200,
    atk: { r: 1.8, cd: 0.9 }, tame: { u: 10, ei: 2.5, td: 0.005, kib: 1 }, egg: 'm', xp: 14, drop: { meat: [2, 5], chitin: [5, 10] },
    biome: { cave: 4, swamp: 0.6 }, pack: [1, 3], col: [0x3a2e2a, 0x8a3a2a, 0xd0b050], cave: true },
  bat: { n: 'オニコニクテリス', shape: 'bat', temper: 'aggressive', diet: 'carn', sc: 0.8, r: 0.6, h: 0.6, hp: 90, st: 200, fd: 800, wt: 50, me: 10, spd: [3, 9], tor: 100,
    atk: { r: 1.4, cd: 0.9 }, tameable: false, fly: true, egg: null, xp: 8, drop: { meat: [1, 2], hide: [1, 3] },
    biome: { cave: 3 }, pack: [2, 3], col: [0x3a302c, 0x6a5a50, 0xb03020], cave: true },
  // ---- 追加種 ----
  allo: { n: 'アロサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.12, r: 1.8, h: 3.42, hp: 700, st: 400, fd: 2000, wt: 400, me: 45, spd: [3.4, 11.5], tor: 600,
    atk: { r: 3.6, cd: 1.1 }, tame: { u: 20, ei: 4, td: 0.0035, kib: 3 }, ride: true, egg: 'l', xp: 50, drop: { meat: [14, 24], prime: [2, 5], hide: [10, 16] },
    biome: { forest: 0.5, mountain: 1.0, volcano: 0.7, grass: 0.25 }, pack: [2, 3], col: [0x8a6a4a, 0xd8c0a0, 0x9a3a2a], gather: { meat: 2, hide: 2, prime: 1 } },
  giga: { n: 'ギガノトサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.5, r: 2.8, h: 5.25, hp: 2600, st: 450, fd: 4000, wt: 700, me: 95, spd: [3.4, 11], tor: 2200,
    atk: { r: 5.8, cd: 1.4 }, tame: { u: 40, ei: 6, td: 0.002, kib: 3 }, ride: true, egg: 'l', xp: 220, drop: { meat: [30, 50], prime: [6, 12], hide: [25, 40] },
    biome: { mountain: 0.12, volcano: 0.15, snow: 0.08 }, pack: [1, 1], col: [0x5a5a48, 0xa8a088, 0x2a1a14], gather: { meat: 3, hide: 3, prime: 2 } },
  compy: { n: 'コンプソグナトゥス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 0.75, r: 0.3, h: 0.65, hp: 30, st: 100, fd: 400, wt: 20, me: 4, spd: [3, 9], tor: 30,
    atk: { r: 0.8, cd: 0.7 }, tame: { u: 4, ei: 1.5, td: 0.006, kib: 1 }, egg: 's', xp: 2, drop: { meat: [1, 2], hide: [0, 1] },
    biome: { forest: 1.6, grass: 0.6, beach: 0.6 }, pack: [3, 6], lvCap: 60, col: [0x6a7a3a, 0xc0c08a, 0x3a4a2a], cave: true },
  galli: { n: 'ガリミムス', shape: 'biped', temper: 'skittish', diet: 'herb', sc: 1.0, r: 0.7, h: 2.74, hp: 230, st: 300, fd: 1500, wt: 200, me: 12, spd: [4, 15], tor: 120,
    atk: { r: 1.6, cd: 1 }, tame: { u: 10, ei: 2.5, td: 0.005, kib: 1 }, ride: true, egg: 'm', xp: 12, drop: { meat: [4, 8], hide: [3, 6] },
    biome: { grass: 2.4, beach: 0.7, forest: 0.4 }, pack: [2, 4], col: [0x8a7a5a, 0xe0d0b0, 0x5a4a3a], gather: { berry: 1 } },
  pachy: { n: 'パキケファロサウルス', shape: 'biped', temper: 'territorial', diet: 'herb', sc: 0.95, r: 0.7, h: 1.91, hp: 175, st: 200, fd: 1200, wt: 160, me: 25, spd: [3, 10], tor: 160,
    atk: { r: 1.6, cd: 1.2 }, tame: { u: 10, ei: 2.5, td: 0.005, kib: 1 }, ride: true, egg: 'm', xp: 12, drop: { meat: [4, 7], hide: [3, 5], keratin: [1, 3] },
    biome: { grass: 1.3, forest: 1.2, mountain: 0.4 }, pack: [1, 3], col: [0x7a6a4a, 0xd0c09a, 0x8a3a2a], gather: { berry: 1 } },
  theri: { n: 'テリジノサウルス', shape: 'biped', temper: 'territorial', diet: 'herb', sc: 1.25, r: 1.6, h: 4.52, hp: 870, st: 350, fd: 3000, wt: 350, me: 50, spd: [2.8, 8.5], tor: 800,
    atk: { r: 4, cd: 1.2 }, tame: { u: 22, ei: 4, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 60, drop: { meat: [14, 22], hide: [12, 18], keratin: [4, 8] },
    biome: { forest: 0.6, grass: 0.3, swamp: 0.5 }, pack: [1, 1], col: [0x7a6a5a, 0xc8b8a0, 0x4a3a2a], gather: { berry: 3, thatch: 2, wood: 2 } },
  diplo: { n: 'ディプロドクス', shape: 'quad', temper: 'passive', diet: 'herb', sc: 1.2, r: 3.0, h: 7.15, hp: 1100, st: 300, fd: 6000, wt: 900, me: 20, spd: [2.4, 6], tor: 900,
    atk: { r: 6, cd: 2, aoe: 4 }, tame: { u: 26, ei: 5, td: 0.003, kib: 2 }, ride: true, egg: 'l', xp: 40, drop: { meat: [20, 35], prime: [2, 6], hide: [15, 25] },
    biome: { grass: 1.0, forest: 0.35 }, pack: [2, 3], col: [0x6a7068, 0xc8c4b0, 0x4a5048], gather: { berry: 3, thatch: 2 } },
  lystro: { n: 'リストロサウルス', shape: 'quad', temper: 'passive', diet: 'herb', sc: 0.8, r: 0.4, h: 0.64, hp: 60, st: 100, fd: 500, wt: 40, me: 4, spd: [1.5, 3.5], tor: 50,
    atk: { r: 0.8, cd: 1.2 }, tame: { u: 4, ei: 2, td: 0.005, kib: 1 }, egg: 's', xp: 3, drop: { meat: [1, 2], hide: [1, 2] },
    biome: { grass: 1.2, snow: 0.9, beach: 0.5 }, pack: [1, 3], lvCap: 60, col: [0xa08a6a, 0xd8c8a8, 0x6a5040], cave: true },
  rhino: { n: 'ケブカサイ', shape: 'mammal', temper: 'territorial', diet: 'herb', sc: 1.1, r: 1.3, h: 2.11, hp: 600, st: 300, fd: 2500, wt: 350, me: 40, spd: [2.8, 11], tor: 500,
    atk: { r: 3, cd: 1.3 }, tame: { u: 16, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 30, drop: { meat: [10, 16], prime: [1, 3], hide: [6, 10], pelt: [6, 12], keratin: [3, 6] },
    biome: { snow: 1.6, mountain: 0.4 }, pack: [1, 2], col: [0x6a4a30, 0x5a3c28, 0xd8c8a0], gather: { thatch: 2, berry: 1 } },
  megalo: { n: 'メガロケロス', shape: 'mammal', temper: 'skittish', diet: 'herb', sc: 1.0, r: 0.8, h: 3.35, hp: 300, st: 300, fd: 1800, wt: 220, me: 18, spd: [3.5, 14], tor: 200,
    atk: { r: 2, cd: 1 }, tame: { u: 12, ei: 3, td: 0.004, kib: 1 }, ride: true, egg: null, xp: 14, drop: { meat: [5, 9], hide: [4, 7], pelt: [3, 6] },
    biome: { snow: 1.1, forest: 0.9, grass: 0.5 }, pack: [2, 4], col: [0x8a6038, 0xd8c098, 0x4a3018], gather: { berry: 1.5 } },
  dimorph: { n: 'ディモルフォドン', shape: 'flyer', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 0.4, h: 0.5, hp: 60, st: 150, fd: 600, wt: 30, me: 7, spd: [3, 12], tor: 60,
    atk: { r: 1.2, cd: 0.8 }, tame: { u: 5, ei: 2, td: 0.006, kib: 1 }, fly: true, egg: 's', xp: 6, drop: { meat: [1, 2], hide: [1, 2] },
    biome: { beach: 1.0, forest: 0.5, swamp: 0.7 }, pack: [1, 3], lvCap: 80, col: [0x4a6a8a, 0xd0d0c0, 0xe0a030], cave: true },
  argent: { n: 'アルゲンタヴィス', shape: 'flyer', temper: 'territorial', diet: 'carn', sc: 1.5, r: 1.4, h: 2.0, hp: 365, st: 400, fd: 2000, wt: 400, me: 25, spd: [4, 18], tor: 300,
    atk: { r: 2.4, cd: 1 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, fly: true, egg: 'l', xp: 25, drop: { meat: [6, 12], hide: [5, 8] },
    biome: { mountain: 1.3, snow: 0.4, grass: 0.25 }, pack: [1, 1], col: [0x4a3a2a, 0xe8e0d0, 0x2a2018], gather: { meat: 1.5 } },
  ichthy: { n: 'イクチオサウルス', shape: 'fish', temper: 'passive', diet: 'carn', sc: 1.2, r: 1.0, h: 1.1, hp: 275, st: 500, fd: 1500, wt: 200, me: 15, spd: [5, 16], tor: 200,
    atk: { r: 2, cd: 1 }, tame: { u: 8, ei: 2, td: 0.005, kib: 1 }, ride: true, swim: true, egg: null, xp: 10, drop: { meat: [4, 8], hide: [3, 6] },
    biome: { ocean: 2.2 }, pack: [2, 4], col: [0x6a7a8a, 0xe8e8e0, 0x3a4a5a] },
  mosa: { n: 'モササウルス', shape: 'marine', temper: 'aggressive', diet: 'carn', sc: 1.35, r: 3.5, h: 1.44, hp: 3000, st: 1500, fd: 5000, wt: 800, me: 110, spd: [4, 12], tor: 2600,
    atk: { r: 6, cd: 1.5 }, tame: { u: 40, ei: 6, td: 0.002, kib: 3 }, ride: true, swim: true, deep: true, egg: null, xp: 180, drop: { meat: [30, 50], prime: [6, 12], hide: [20, 30] },
    biome: { ocean: 0.35 }, pack: [1, 1], col: [0x3a4a3a, 0xd0d0b8, 0x1a2a1a], gather: { meat: 3 } },
  plesio: { n: 'プレシオサウルス', shape: 'marine', temper: 'aggressive', diet: 'carn', sc: 1.3, r: 2.0, h: 2.26, hp: 1300, st: 800, fd: 3000, wt: 500, me: 50, spd: [4, 11], tor: 1000,
    atk: { r: 5, cd: 1.3 }, tame: { u: 26, ei: 5, td: 0.003, kib: 3 }, ride: true, swim: true, egg: null, xp: 70, drop: { meat: [16, 28], prime: [2, 6], hide: [12, 20] },
    biome: { ocean: 0.7 }, pack: [1, 1], col: [0x4a5a6a, 0xd8d8d0, 0x2a3a4a], gather: { meat: 2 } },
  // ---- 地域固有種（丘陵・レッドウッド・川辺・海岸・雪原・洞窟・海） ----
  iguano: { n: 'イグアノドン', shape: 'biped', temper: 'skittish', diet: 'herb', sc: 1.2, r: 1.1, h: 2.47, hp: 275, st: 300, fd: 2000, wt: 250, me: 20, spd: [3, 11.5], tor: 250,
    atk: { r: 2.4, cd: 1.2 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 16, drop: { meat: [6, 10], hide: [4, 8] },
    biome: { hills: 2.6, grass: 0.4 }, pack: [2, 3], col: [0x5e7048, 0xd4c8a0, 0x6a4a30], gather: { berry: 3, thatch: 1.5 } },
  bary: { n: 'バリオニクス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.15, r: 1.2, h: 2.45, hp: 440, st: 300, fd: 2000, wt: 300, me: 32, spd: [3.2, 11], tor: 400, amph: true,
    atk: { r: 2.8, cd: 1.0 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 30, drop: { meat: [8, 14], hide: [6, 10] },
    biome: { river: 2.2, swamp: 0.6 }, pack: [1, 1], col: [0x5a6a5e, 0xd0c8a8, 0x2a4a5a], gather: { meat: 2, hide: 1.5 } },
  yuty: { n: 'ユウティラヌス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.3, r: 2.0, h: 3.68, hp: 1100, st: 400, fd: 3000, wt: 450, me: 50, spd: [3.2, 10.5], tor: 1000,
    atk: { r: 4.0, cd: 1.2 }, tame: { u: 26, ei: 5, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 70, drop: { meat: [18, 30], prime: [2, 6], hide: [10, 16], pelt: [8, 14] },
    biome: { snow: 0.9, mountain: 0.15 }, pack: [1, 1], col: [0x8a7058, 0xe8e0d0, 0x3a2a20], gather: { meat: 2.5, hide: 2, pelt: 2 } },
  kentro: { n: 'ケントロサウルス', shape: 'quad', temper: 'aggressive', diet: 'herb', sc: 1.1, r: 1.3, h: 2.16, hp: 450, st: 300, fd: 2000, wt: 250, me: 40, spd: [2.6, 8], tor: 380,
    atk: { r: 3.2, cd: 1.2 }, tame: { u: 16, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 22, drop: { meat: [6, 12], hide: [5, 9], keratin: [4, 8] },
    biome: { redwood: 1.6, swamp: 0.7 }, pack: [1, 2], col: [0x7a5a3a, 0xd8c09a, 0x3a2418], gather: { berry: 2, thatch: 2 } },
  moschops: { n: 'モスコプス', shape: 'quad', temper: 'passive', diet: 'herb', sc: 1.0, r: 0.8, h: 1.49, hp: 180, st: 200, fd: 1200, wt: 150, me: 10, spd: [1.8, 5], tor: 150,
    atk: { r: 1.6, cd: 1.3 }, tame: { u: 8, ei: 2.5, td: 0.005, kib: 1 }, egg: 'm', xp: 8, drop: { meat: [3, 6], hide: [2, 5] },
    biome: { beach: 1.8, grass: 0.4 }, pack: [1, 2], lvCap: 80, col: [0x9a7a5a, 0xe0ccaa, 0x6a3a2a], gather: { berry: 2, thatch: 2, wood: 1.5 } },
  doed: { n: 'ドエディクルス', shape: 'quad', temper: 'passive', diet: 'herb', sc: 1.15, r: 1.3, h: 1.78, hp: 850, st: 300, fd: 2500, wt: 450, me: 32, spd: [1.8, 5.5], tor: 600,
    atk: { r: 2.8, cd: 1.6 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 28, drop: { meat: [8, 14], hide: [6, 10], keratin: [6, 12] },
    biome: { hills: 1.4, mountain: 0.7, snow: 0.35 }, pack: [1, 1], col: [0x7a6a58, 0xc8b8a0, 0x5a4838], gather: { stone: 4.5, flint: 2, metal: 1 } },
  kapro: { n: 'カプロスクス', shape: 'quad', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 1.0, h: 0.77, hp: 300, st: 300, fd: 1500, wt: 180, me: 28, spd: [2.4, 9.5], tor: 220, amph: true,
    atk: { r: 2.4, cd: 1.0 }, tame: { u: 12, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 18, drop: { meat: [4, 8], hide: [4, 8] },
    biome: { river: 1.3, swamp: 1.3, redwood: 0.35 }, pack: [1, 2], col: [0x4a5238, 0xb0a888, 0x262a1a], gather: { meat: 1.5, hide: 1.5 } },
  megalania: { n: 'メガラニア', shape: 'quad', temper: 'aggressive', diet: 'carn', sc: 1.15, r: 1.2, h: 0.98, hp: 420, st: 300, fd: 1500, wt: 250, me: 30, spd: [2.4, 9], tor: 350,
    atk: { r: 2.6, cd: 1.0, tor: 15 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 22, drop: { meat: [5, 10], hide: [5, 9] },
    biome: { cave: 2.2 }, pack: [1, 1], col: [0x4a4a3a, 0x9a8a6a, 0x8a2a1a], cave: true, gather: { meat: 1.5 } },
  daeodon: { n: 'ダエオドン', shape: 'mammal', temper: 'aggressive', diet: 'carn', sc: 1.1, r: 1.3, h: 2.07, hp: 900, st: 350, fd: 3000, wt: 300, me: 28, spd: [2.8, 10], tor: 600,
    atk: { r: 2.6, cd: 1.1 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 30, drop: { meat: [10, 18], prime: [1, 3], hide: [6, 10], pelt: [3, 6] },
    biome: { hills: 0.9, redwood: 0.6, forest: 0.4 }, pack: [1, 1], col: [0x4a3a30, 0x8a7060, 0x2a1e18], heal: true, gather: { meat: 1.5, berry: 1.5 } },
  thyla: { n: 'ティラコレオ', shape: 'mammal', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 1.0, h: 1.46, hp: 400, st: 300, fd: 1500, wt: 200, me: 35, spd: [3.4, 12], tor: 300,
    atk: { r: 2.2, cd: 0.9 }, tame: { u: 16, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 26, drop: { meat: [5, 10], hide: [4, 8], pelt: [4, 8] },
    biome: { redwood: 2.0, forest: 0.15 }, pack: [1, 1], col: [0x8a6a48, 0xe0cca8, 0x3a2818], gather: { meat: 1.5, hide: 1.5 } },
  castor: { n: 'カストロイデス', shape: 'mammal', temper: 'territorial', diet: 'herb', sc: 1.0, r: 0.9, h: 1.4, hp: 450, st: 250, fd: 1500, wt: 280, me: 18, spd: [2.2, 7], tor: 300, amph: true,
    atk: { r: 1.8, cd: 1.2 }, tame: { u: 12, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 16, drop: { meat: [4, 8], hide: [4, 6], pelt: [6, 10] },
    biome: { river: 2.0, swamp: 0.7 }, pack: [1, 2], col: [0x6a4a30, 0x9a7a5a, 0x3a2418], gather: { wood: 5, thatch: 2 } },
  equus: { n: 'エクウス', shape: 'mammal', temper: 'skittish', diet: 'herb', sc: 1.0, r: 0.8, h: 2.49, hp: 250, st: 350, fd: 1500, wt: 200, me: 12, spd: [3.6, 16], tor: 200,
    atk: { r: 1.8, cd: 1.1 }, tame: { u: 12, ei: 3, td: 0.004, kib: 1 }, ride: true, egg: null, xp: 12, drop: { meat: [5, 9], hide: [4, 7], pelt: [2, 4] },
    biome: { grass: 0.8, hills: 1.4, snow: 0.35 }, pack: [2, 4], col: [0x7a5a3a, 0xd8c8a8, 0x2a1e14], gather: { berry: 1.5, thatch: 1.5 } },
  ovis: { n: 'オヴィス', shape: 'mammal', temper: 'passive', diet: 'herb', sc: 0.9, r: 0.6, h: 1.15, hp: 100, st: 150, fd: 800, wt: 60, me: 4, spd: [1.6, 5], tor: 80,
    atk: { r: 1.2, cd: 1.2 }, tame: { u: 5, ei: 2, td: 0.005, kib: 1 }, egg: null, xp: 4, drop: { meat: [3, 6], pelt: [3, 6] },
    biome: { hills: 2.6, mountain: 0.5 }, pack: [2, 5], lvCap: 80, col: [0xe8e2d4, 0x3a3028, 0xc8b898] },
  paracer: { n: 'パラケラテリウム', shape: 'mammal', temper: 'passive', diet: 'herb', sc: 1.1, r: 2.6, h: 5.62, hp: 1750, st: 300, fd: 6000, wt: 1000, me: 30, spd: [2.4, 6.5], tor: 1300,
    atk: { r: 4.5, cd: 1.8, aoe: 3 }, tame: { u: 28, ei: 5, td: 0.003, kib: 2 }, ride: true, egg: null, xp: 45, drop: { meat: [25, 40], prime: [3, 8], hide: [16, 26] },
    biome: { grass: 0.3, hills: 0.6 }, pack: [1, 2], col: [0x8a7a6a, 0xc8bcaa, 0x5a4a3a], gather: { berry: 3, thatch: 3, wood: 2 } },
  megather: { n: 'メガテリウム', shape: 'mammal', temper: 'territorial', diet: 'herb', sc: 1.25, r: 1.8, h: 3.21, hp: 740, st: 350, fd: 3000, wt: 400, me: 40, spd: [2.4, 8], tor: 700,
    atk: { r: 3.2, cd: 1.2 }, tame: { u: 22, ei: 4, td: 0.003, kib: 3 }, ride: true, egg: null, xp: 40, drop: { meat: [12, 20], prime: [1, 4], hide: [8, 12], pelt: [8, 14] },
    biome: { redwood: 0.9, forest: 0.25, swamp: 0.3 }, pack: [1, 1], col: [0x5a4a3a, 0x8a7a68, 0x2a2018], gather: { berry: 2, wood: 2.5 } },
  quetz: { n: 'ケツァルコアトルス', shape: 'flyer', temper: 'skittish', diet: 'carn', sc: 1.8, r: 3.0, h: 4.5, hp: 1200, st: 800, fd: 4000, wt: 800, me: 30, spd: [4, 15], tor: 1100,
    atk: { r: 4.5, cd: 1.5 }, tame: { u: 30, ei: 5, td: 0.003, kib: 3 }, ride: true, fly: true, egg: 'l', xp: 60, drop: { meat: [16, 28], prime: [2, 6], hide: [12, 20] },
    biome: { mountain: 0.45, hills: 0.5, grass: 0.1 }, pack: [1, 1], col: [0x6a6058, 0xe0d8c8, 0xc23a28] },
  pela: { n: 'ペラゴルニス', shape: 'flyer', temper: 'passive', diet: 'carn', sc: 1.2, r: 0.9, h: 1.3, hp: 200, st: 300, fd: 1200, wt: 120, me: 10, spd: [3.5, 16], tor: 150,
    atk: { r: 1.6, cd: 1 }, tame: { u: 8, ei: 2.5, td: 0.005, kib: 1 }, ride: true, fly: true, egg: 'm', xp: 12, drop: { meat: [3, 6], hide: [2, 4] },
    biome: { beach: 1.5 }, pack: [1, 3], col: [0xe8e8e4, 0xf4f4f0, 0x2a2a30] },
  tape: { n: 'タペジャラ', shape: 'flyer', temper: 'skittish', diet: 'carn', sc: 1.3, r: 1.0, h: 1.5, hp: 325, st: 250, fd: 1500, wt: 160, me: 16, spd: [4, 18], tor: 200,
    atk: { r: 2.0, cd: 0.9 }, tame: { u: 10, ei: 2.5, td: 0.005, kib: 2 }, ride: true, fly: true, egg: 'm', xp: 16, drop: { meat: [3, 6], hide: [3, 6] },
    biome: { redwood: 1.2, forest: 0.2, swamp: 0.35 }, pack: [1, 2], col: [0x4a6a5a, 0xe0d8c0, 0xd04a2a] },
  dunkle: { n: 'ダンクルオステウス', shape: 'fish', temper: 'aggressive', diet: 'carn', sc: 1.4, r: 1.4, h: 1.9, hp: 700, st: 600, fd: 2500, wt: 600, me: 45, spd: [3, 9], tor: 600,
    atk: { r: 3.0, cd: 1.3 }, tame: { u: 20, ei: 4, td: 0.0035, kib: 3 }, ride: true, swim: true, egg: null, xp: 40, drop: { meat: [10, 16], prime: [1, 4], hide: [8, 14], keratin: [6, 12] },
    biome: { ocean: 0.9 }, pack: [1, 1], col: [0x4a4a42, 0xb8b4a0, 0x2a2a24], gather: { metal: 3, stone: 2 } },
  basilo: { n: 'バシロサウルス', shape: 'marine', temper: 'territorial', diet: 'carn', sc: 1.4, r: 3.0, h: 1.35, hp: 2000, st: 1000, fd: 4000, wt: 700, me: 50, spd: [4, 12], tor: 1500,
    atk: { r: 5, cd: 1.4 }, tame: { u: 30, ei: 5, td: 0.003, kib: 3 }, ride: true, swim: true, egg: null, xp: 80, drop: { meat: [20, 35], prime: [4, 8], hide: [14, 24] },
    biome: { ocean: 0.5 }, pack: [1, 2], col: [0x5a6a72, 0xd8dcd8, 0x2a3a44], gather: { meat: 2 } },
  // ---- ボス ----
  // ---- v11.7：追加の22種（★＝乗れる・鞍あり） ----
  ovirap: { n: 'オヴィラプトル', shape: 'biped', temper: 'skittish', diet: 'carn', sc: 0.9, r: 0.5, h: 1.4, hp: 140, st: 200, fd: 900, wt: 80, me: 8, spd: [3, 10], tor: 90,
    atk: { r: 1.2, cd: 1.0 }, tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, egg: 's', xp: 6, drop: { meat: [1, 3], hide: [1, 2] },
    biome: { grass: 0.9, forest: 0.7, beach: 0.4 }, pack: [1, 2], lvCap: 80, col: [0x4a5f86, 0xd8d0b8, 0xd8702a] },
  troodon: { n: 'トロオドン', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 0.8, r: 0.45, h: 0.94, hp: 80, st: 150, fd: 700, wt: 40, me: 9, spd: [3.2, 10], tor: 60,
    atk: { r: 1.0, cd: 0.8, tor: 8 }, tame: { u: 5, ei: 2, td: 0.006, kib: 1 }, egg: 's', xp: 6, drop: { meat: [1, 2], hide: [0, 2] },
    biome: { forest: 0.9, redwood: 0.8, swamp: 0.6 }, pack: [2, 3], lvCap: 80, col: [0x4a4030, 0xb8a888, 0xe0c040] },
  maia: { n: 'マイアサウラ', shape: 'biped', temper: 'territorial', diet: 'herb', sc: 1.15, r: 1.1, h: 2.63, hp: 400, st: 300, fd: 2500, wt: 300, me: 18, spd: [2.8, 9], tor: 300,
    atk: { r: 2.4, cd: 1.3 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 18, drop: { meat: [6, 10], hide: [5, 8] },
    biome: { grass: 1.0, river: 0.8, forest: 0.5 }, pack: [1, 3], col: [0x7a6a48, 0xe0d4a8, 0x4a6a3a], gather: { berry: 2, thatch: 1.5 } },
  acro: { n: 'アクロカントサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.25, r: 1.7, h: 3.97, hp: 1100, st: 350, fd: 3000, wt: 450, me: 55, spd: [3.2, 11], tor: 900,
    atk: { r: 3.6, cd: 1.1 }, tame: { u: 24, ei: 4, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 70, drop: { meat: [15, 24], prime: [2, 5], hide: [10, 16] },
    biome: { mountain: 0.45, redwood: 0.35, forest: 0.2, volcano: 0.3 }, pack: [1, 1], col: [0x6a4a3a, 0xd0b090, 0x2a1a14], gather: { meat: 2.5, hide: 2 } },
  cerato: { n: 'ケラトサウルス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.15, r: 1.3, h: 2.73, hp: 520, st: 300, fd: 1800, wt: 280, me: 38, spd: [3.2, 11], tor: 400,
    atk: { r: 2.8, cd: 1.0 }, tame: { u: 16, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 30, drop: { meat: [8, 14], hide: [6, 10] },
    biome: { swamp: 0.9, forest: 0.5, river: 0.4 }, pack: [1, 1], col: [0x5a6a3a, 0xc8c08a, 0xb04020], gather: { meat: 2, hide: 1.5 } },
  deinon: { n: 'ディノニクス', shape: 'biped', temper: 'aggressive', diet: 'carn', sc: 1.1, r: 0.95, h: 2.0, hp: 300, st: 350, fd: 1500, wt: 200, me: 24, spd: [3.6, 13], tor: 250,
    atk: { r: 2.0, cd: 0.75 }, tame: { u: 12, ei: 2.5, td: 0.005, kib: 2 }, ride: true, egg: 'm', xp: 20, drop: { meat: [5, 9], hide: [4, 7] },
    biome: { snow: 0.8, mountain: 0.7, redwood: 0.4 }, pack: [2, 3], col: [0x3a3a4a, 0xd8d8e0, 0x8a2a2a], gather: { meat: 1.5, hide: 1.5 } },
  gastor: { n: 'ガストルニス', shape: 'biped', temper: 'territorial', diet: 'herb', sc: 1.1, r: 0.9, h: 2.52, hp: 350, st: 350, fd: 1800, wt: 260, me: 26, spd: [3.4, 13], tor: 260,
    atk: { r: 2.2, cd: 1.0 }, tame: { u: 12, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 18, drop: { meat: [5, 9], hide: [3, 6] },
    biome: { grass: 0.7, hills: 0.8, beach: 0.3 }, pack: [1, 2], col: [0x3a3028, 0x8a7a60, 0xd8b030], gather: { berry: 1.5 } },
  pachyrh: { n: 'パキリノサウルス', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.1, r: 1.4, h: 2.85, hp: 450, st: 280, fd: 2500, wt: 300, me: 28, spd: [2.6, 8.5], tor: 350,
    atk: { r: 3.0, cd: 1.4 }, tame: { u: 16, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 20, drop: { meat: [7, 12], hide: [5, 9], keratin: [3, 6] },
    biome: { snow: 0.6, mountain: 0.4, hills: 0.6, grass: 0.3 }, pack: [1, 2], col: [0x6a5a4a, 0xc8b898, 0x8a5a2a], gather: { berry: 3, thatch: 1.5 } },
  styraco: { n: 'スティラコサウルス', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.1, r: 1.4, h: 2.83, hp: 420, st: 260, fd: 2500, wt: 300, me: 30, spd: [2.6, 8.5], tor: 330,
    atk: { r: 3.0, cd: 1.4 }, tame: { u: 16, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 20, drop: { meat: [7, 12], hide: [5, 9], keratin: [3, 6] },
    biome: { grass: 0.7, hills: 0.8, beach: 0.25 }, pack: [1, 2], col: [0x7a5a3a, 0xd8c090, 0xb03a20], gather: { berry: 3, thatch: 1.5 } },
  brachio: { n: 'ブラキオサウルス', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.3, r: 3.8, h: 14, hp: 2600, st: 300, fd: 12000, wt: 1800, me: 40, spd: [2.2, 5.5], tor: 2000,
    atk: { r: 7.5, cd: 2.2, aoe: 5 }, tame: { u: 32, ei: 5, td: 0.003, kib: 3 }, ride: true, egg: 'l', xp: 70, drop: { meat: [28, 45], prime: [4, 9], hide: [20, 32] },
    biome: { forest: 0.45, river: 0.5, grass: 0.35 }, pack: [1, 1], col: [0x6a7a6a, 0xc8ccb8, 0x4a5a4a], gather: { wood: 3, berry: 3, thatch: 3 } },
  proto: { n: 'プロトケラトプス', shape: 'quad', temper: 'skittish', diet: 'herb', sc: 0.9, r: 0.6, h: 0.85, hp: 120, st: 200, fd: 900, wt: 70, me: 6, spd: [2.4, 8], tor: 80,
    atk: { r: 1.2, cd: 1.2 }, tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, egg: 's', xp: 6, drop: { meat: [1, 3], hide: [1, 3], keratin: [0, 2] },
    biome: { beach: 1.1, grass: 0.9, hills: 0.5 }, pack: [1, 3], lvCap: 80, col: [0xa08a5a, 0xe8dcb8, 0x8a5a3a] },
  dimetro: { n: 'ディメトロドン', shape: 'quad', temper: 'territorial', diet: 'carn', sc: 1.1, r: 1.0, h: 2.1, hp: 400, st: 300, fd: 2000, wt: 250, me: 25, spd: [2.2, 7], tor: 300,
    atk: { r: 2.2, cd: 1.2 }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 18, drop: { meat: [5, 9], hide: [5, 8] },
    biome: { swamp: 1.1, river: 0.4, beach: 0.25 }, pack: [1, 1], col: [0x6a5a3a, 0xc8b88a, 0xb04a2a], gather: { meat: 1.5 } },
  saurope: { n: 'サウロペルタ', shape: 'quad', temper: 'territorial', diet: 'herb', sc: 1.2, r: 1.5, h: 1.4, hp: 650, st: 200, fd: 2800, wt: 300, me: 30, spd: [2.2, 6.5], tor: 450,
    atk: { r: 3.0, cd: 1.5 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: 'm', xp: 24, drop: { meat: [8, 13], hide: [6, 10], keratin: [6, 10] },
    biome: { forest: 0.5, hills: 0.7, mountain: 0.35 }, pack: [1, 1], col: [0x5a5040, 0xb8a888, 0x3a3020], gather: { berry: 2, thatch: 1.5, wood: 1 } },
  chalico: { n: 'カリコテリウム', shape: 'mammal', temper: 'territorial', diet: 'herb', sc: 1.2, r: 1.4, h: 3.1, hp: 600, st: 300, fd: 2500, wt: 350, me: 30, spd: [2.4, 8], tor: 450,
    atk: { r: 2.8, cd: 1.3 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 26, drop: { meat: [8, 13], hide: [6, 10], pelt: [3, 6] },
    biome: { hills: 0.8, grass: 0.4, forest: 0.4 }, pack: [1, 2], col: [0x6a5a48, 0xb0a088, 0x3a3028], gather: { berry: 2, thatch: 2 } },
  andrew: { n: 'アンドリューサルクス', shape: 'mammal', temper: 'aggressive', diet: 'carn', sc: 1.15, r: 1.4, h: 2.42, hp: 600, st: 400, fd: 2500, wt: 350, me: 40, spd: [3.2, 12], tor: 450,
    atk: { r: 2.8, cd: 1.0 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 3 }, ride: true, egg: null, xp: 35, drop: { meat: [10, 16], prime: [1, 3], hide: [8, 12], pelt: [4, 8] },
    biome: { mountain: 0.45, hills: 0.4, redwood: 0.35, swamp: 0.3 }, pack: [1, 1], col: [0x5a4434, 0xa89070, 0x2a1a10], gather: { meat: 2 } },
  direbear: { n: 'ダイアベア', shape: 'mammal', temper: 'territorial', diet: 'carn', sc: 1.2, r: 1.4, h: 2.4, hp: 700, st: 400, fd: 2500, wt: 400, me: 38, spd: [3, 11], tor: 500,
    atk: { r: 2.6, cd: 1.1 }, tame: { u: 18, ei: 3.5, td: 0.004, kib: 3 }, ride: true, egg: null, xp: 34, drop: { meat: [10, 16], hide: [6, 10], pelt: [6, 12] },
    biome: { snow: 0.7, redwood: 0.5, forest: 0.25 }, pack: [1, 1], col: [0x4a3424, 0x8a6a4a, 0x241810], gather: { berry: 2.5, meat: 1.5 } },
  hyaeno: { n: 'ヒアエノドン', shape: 'mammal', temper: 'aggressive', diet: 'carn', sc: 0.85, r: 0.6, h: 0.95, hp: 150, st: 200, fd: 900, wt: 60, me: 12, spd: [3.4, 11], tor: 100,
    atk: { r: 1.5, cd: 0.8 }, tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, egg: null, xp: 8, drop: { meat: [2, 4], hide: [1, 3], pelt: [1, 3] },
    biome: { hills: 0.7, grass: 0.5, forest: 0.5 }, pack: [2, 4], lvCap: 90, col: [0x7a6040, 0xc8b08a, 0x3a2a18] },
  phiomia: { n: 'フィオミア', shape: 'mammal', temper: 'passive', diet: 'herb', sc: 1.0, r: 1.0, h: 1.5, hp: 250, st: 300, fd: 1500, wt: 220, me: 10, spd: [2.4, 7], tor: 180,
    atk: { r: 2.0, cd: 1.3 }, tame: { u: 10, ei: 2.5, td: 0.005, kib: 1 }, ride: true, egg: null, xp: 12, drop: { meat: [4, 7], hide: [3, 6] },
    biome: { grass: 1.1, beach: 0.5, river: 0.6 }, pack: [1, 3], col: [0x7a6a5a, 0xb8a898, 0x4a3a30], gather: { berry: 2, thatch: 2 } },
  terator: { n: 'テラトルニス', shape: 'flyer', temper: 'skittish', diet: 'carn', sc: 1.4, r: 1.2, h: 1.66, hp: 280, st: 350, fd: 1800, wt: 250, me: 18, spd: [4, 18], tor: 220,
    atk: { r: 2.2, cd: 1.0 }, tame: { u: 12, ei: 2.5, td: 0.005, kib: 2 }, ride: true, fly: true, egg: 'm', xp: 18, drop: { meat: [4, 8], hide: [3, 6] },
    biome: { hills: 0.6, mountain: 0.4, grass: 0.3, beach: 0.25 }, pack: [1, 1], col: [0x2a2420, 0xd8d0c0, 0xc05030], gather: { meat: 1.2 } },
  rhampho: { n: 'ランフォリンクス', shape: 'flyer', temper: 'skittish', diet: 'carn', sc: 0.8, r: 0.5, h: 0.35, hp: 80, st: 150, fd: 600, wt: 30, me: 6, spd: [3.5, 13], tor: 50,
    atk: { r: 1.2, cd: 0.8 }, tame: { u: 5, ei: 2, td: 0.006, kib: 1 }, fly: true, egg: 's', xp: 5, drop: { meat: [1, 2], hide: [0, 1] },
    biome: { beach: 0.9, river: 0.5, swamp: 0.35 }, pack: [1, 3], lvCap: 70, col: [0x6a5a40, 0xd8c8a0, 0x30a0a0] },
  helico: { n: 'ヘリコプリオン', shape: 'fish', temper: 'aggressive', diet: 'carn', sc: 1.2, r: 1.2, h: 1.1, hp: 450, st: 600, fd: 2000, wt: 200, me: 30, spd: [4, 12], tor: 300,
    atk: { r: 2.6, cd: 0.9 }, tame: { u: 12, ei: 3, td: 0.004, kib: 2 }, swim: true, egg: null, xp: 22, drop: { meat: [6, 10], hide: [4, 8] },
    biome: { ocean: 1.0 }, pack: [1, 2], col: [0x4a5a6a, 0xd8dce0, 0x2a3440], gather: { meat: 1.5 } },
  krono: { n: 'クロノサウルス', shape: 'marine', temper: 'aggressive', diet: 'carn', sc: 1.3, r: 2.6, h: 1.16, hp: 2000, st: 1000, fd: 4000, wt: 600, me: 75, spd: [3.6, 11], tor: 1800,
    atk: { r: 4.5, cd: 1.3 }, tame: { u: 32, ei: 5, td: 0.0025, kib: 3 }, ride: true, swim: true, egg: null, xp: 110, drop: { meat: [20, 34], prime: [4, 8], hide: [14, 22] },
    biome: { ocean: 0.35 }, pack: [1, 1], col: [0x3a4a52, 0xc8ccc0, 0x1a2228], gather: { meat: 2.5 } },
  queen: { n: '巨蟲の女王 アラクネア', shape: 'spider', boss: true, temper: 'aggressive', diet: 'carn', sc: 5, r: 6, h: 6, hp: 36000, st: 9999, fd: 9999, wt: 9999, me: 90, spd: [4, 7], tor: 1e9,
    atk: { r: 9, cd: 1.6, spit: 40, summon: 'spider' }, tameable: false, xp: 3000, drop: { chitin: [100, 150] }, col: [0x2a1e28, 0x6a1a3a, 0x40e070] },
  ape: { n: '猿王 ゴルガトン', shape: 'ape', boss: true, temper: 'aggressive', diet: 'herb', sc: 4.5, r: 5, h: 10, hp: 48000, st: 9999, fd: 9999, wt: 9999, me: 120, spd: [4, 8], tor: 1e9,
    atk: { r: 9, cd: 1.8, slam: 14, summon: 'raptor' }, tameable: false, xp: 4500, drop: { pelt: [120, 180] }, col: [0x3a3a3e, 0x6a6a70, 0xc0402a] },
  dragon: { n: '炎竜 ヴォルカノス', shape: 'dragon', boss: true, temper: 'aggressive', diet: 'carn', sc: 4, r: 7, h: 9, hp: 75000, st: 9999, fd: 9999, wt: 9999, me: 150, spd: [5, 14], tor: 1e9,
    atk: { r: 11, cd: 1.6, fire: 40 }, tameable: false, fly: true, xp: 8000, drop: { hide: [200, 300] }, col: [0x6a1a12, 0xd8a050, 0x1a0a08] },
};
// ---- 深淵の島（v7）：ワイバーン（直接テイム不可。巣の卵を奪って高温で孵し、ミルクで育てる）と海の電気ウナギ ----
{ const W = (n, el, col, atk) => ({ n, shape: 'dragon', temper: 'aggressive', diet: 'carn', sc: 1.1, r: 2.2, h: 3.2, hp: 1700, st: 900, fd: 3000, wt: 500, me: 52, spd: [4, 16], tor: 1400,
    atk: { r: 4.2, cd: 1.3, ...atk }, tame: { u: 30, ei: 5, td: 0.003, kib: 3 }, tameable: false, ride: true, fly: true, egg: null, wyvern: el, milkOnly: true, incub: [80, 90], xp: 170, lvCap: 190,
    drop: { meat: [14, 22], prime: [3, 7], hide: [10, 16] }, biome: {}, pack: [1, 1], col });
  SPECIES.wyv_fire = W('ファイア・ワイバーン', 'f', [0x8a3a1a, 0xd8a050, 0x2a1408], { breath: 'fire', bd: 16 });
  SPECIES.wyv_light = W('ライトニング・ワイバーン', 'l', [0x2a4a7a, 0xc8d8f0, 0x101828], { breath: 'light', bd: 13 });
  SPECIES.wyv_poison = W('ポイズン・ワイバーン', 'p', [0x3a5a2a, 0xa8c060, 0x2a1a30], { breath: 'poison', bd: 11 });
  SPECIES.eel = { n: 'デンキウナギ', shape: 'fish', temper: 'aggressive', diet: 'carn', sc: 1, r: 0.6, h: 0.35, hp: 140, st: 200, fd: 800, wt: 60, me: 7, spd: [4, 11], tor: 300, atk: { r: 1.7, cd: 1.2, shock: 45 },
    tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, tameable: false, swim: true, egg: null, xp: 12, drop: { meat: [1, 2] }, biome: {}, pack: [4, 7], col: [0x2a3438, 0x8ab8c8, 0xf0e040] }; }
// v12.3：グリフィン（山の高所に住む、ライオンの体とワシの頭・翼をもつ空の狩人）とスノーアウル（雪原の大きな白いフクロウ）
SPECIES.griffin = { n: 'グリフィン', shape: 'dragon', temper: 'territorial', diet: 'carn', sc: 1.0, r: 1.5, h: 2.2, hp: 980, st: 900, fd: 3000, wt: 380, me: 42, spd: [5, 23], tor: 850,
  atk: { r: 3.0, cd: 0.95 }, tame: { u: 18, ei: 3.5, td: 0.0035, kib: 3 }, ride: true, fly: true, egg: null, xp: 60, drop: { meat: [8, 14], hide: [6, 10], pelt: [2, 4] },
  biome: { mountain: 0.45, snow: 0.15 }, pack: [1, 1], col: [0xb48a48, 0xe8d8b0, 0x6a4a28] };
SPECIES.snowowl = { n: 'スノーアウル', shape: 'flyer', temper: 'territorial', diet: 'carn', sc: 1.35, r: 1.2, h: 1.7, hp: 560, st: 620, fd: 2400, wt: 260, me: 30, spd: [4, 19], tor: 520,
  atk: { r: 2.4, cd: 1.0 }, tame: { u: 15, ei: 3, td: 0.004, kib: 3 }, ride: true, fly: true, egg: 'l', xp: 40, drop: { meat: [5, 9], hide: [3, 6], pelt: [2, 5] },
  biome: { snow: 0.9, mountain: 0.12 }, pack: [1, 1], col: [0xf6f5f0, 0xe8e6de, 0x3a3630] };
// v8：肩に乗せるカワウソ（川辺・海岸）と、洞窟の巨大ムカデ（酸で防具を溶かす）
SPECIES.otter = { n: 'カワウソ', shape: 'mammal', temper: 'skittish', diet: 'carn', sc: 1.0, r: 0.35, h: 0.42, hp: 70, st: 150, fd: 900, wt: 40, me: 5, spd: [2.0, 7.5], tor: 60, amph: true,
  atk: { r: 0.8, cd: 1.0 }, tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, egg: null, xp: 8, drop: { meat: [1, 2], pelt: [1, 2] },
  biome: { river: 1.8, beach: 0.5, swamp: 0.5 }, pack: [1, 2], lvCap: 80, col: [0x5a3f2a, 0xb89a78, 0x2a1a10], cave: true };
SPECIES.arthro = { n: 'アースロプレウラ', shape: 'spider', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 1.2, h: 0.9, hp: 450, st: 250, fd: 1500, wt: 220, me: 24, spd: [2.4, 7.5], tor: 350,
  atk: { r: 2.2, cd: 1.1, acid: true }, tame: { u: 14, ei: 3, td: 0.004, kib: 2 }, ride: true, egg: null, xp: 22, drop: { meat: [3, 6], chitin: [8, 14] },
  biome: { cave: 2.2, swamp: 0.25 }, pack: [1, 2], col: [0x3a2418, 0x6a3a20, 0xd8a040], cave: true };
// v12.5：洞窟の地底湖にすむ肉食魚（群れで襲う）
SPECIES.piranha = { n: 'メガピラニア', shape: 'fish', temper: 'aggressive', diet: 'carn', sc: 1.0, r: 0.5, h: 0.5, hp: 110, st: 200, fd: 800, wt: 40, me: 11, spd: [4, 11.5], tor: 150,
  atk: { r: 1.5, cd: 0.8 }, tame: { u: 6, ei: 2, td: 0.005, kib: 1 }, tameable: false, swim: true, egg: null, xp: 9, drop: { meat: [1, 2], hide: [1, 2] }, biome: {}, pack: [3, 5], col: [0x4a5a62, 0xc84a2a, 0xd8d0b0] };
for (const [k, s] of Object.entries(SPECIES)) { s.id = k; if (s.tameable == null) s.tameable = !s.boss; }
// v8：生息エリアの調整（仕様の分布に合わせる）と、採取の得意分野
{ const B = (sp, o) => { if (SPECIES[sp]) Object.assign(SPECIES[sp].biome || (SPECIES[sp].biome = {}), o); };
  B('rex', { grass: 0.12, mountain: 0.9 }); B('spino', { river: 1.6 }); B('raptor', { beach: 0.6 }); B('ankylo', { snow: 0.8 }); B('doed', { grass: 0.6 });
  B('theri', { redwood: 1.2 }); B('argent', { redwood: 0.6 }); B('bary', { river: 2.4 });
  if (SPECIES.allo) SPECIES.allo.pack = [3, 4]; // 3頭以上の群れ
  if (SPECIES.trike) SPECIES.trike.gather = { berry: 4.5, thatch: 3 };
  if (SPECIES.theri) SPECIES.theri.gather = { wood: 4.5, thatch: 3.5, fiber: 4, berry: 1.5, rare: 1 };
  if (SPECIES.scorp) SPECIES.scorp.atk.tor = SPECIES.scorp.atk.tor || 35; if (SPECIES.spider) SPECIES.spider.atk.tor = SPECIES.spider.atk.tor || 22; }


// 皮膚の模様 [種類(1縞 2斑点 3背中 4まだら), 細かさ, 強さ, 色(dark/accent/light)]
export const PATTERN = {
  parasaur: [1, 1.5, 0.6, 'dark'], trike: [3, 1, 0.5, 'dark'], stego: [4, 1, 0.6, 'accent'], ankylo: [4, 1.5, 0.5, 'dark'], bronto: [1, 0.6, 0.35, 'dark'], dilo: [2, 2, 0.6, 'accent'],
  raptor: [1, 2, 0.7, 'dark'], carno: [2, 1.5, 0.5, 'dark'], rex: [3, 0.8, 0.55, 'dark'], spino: [1, 1, 0.5, 'dark'], ptera: [3, 1, 0.5, 'dark'], saber: [1, 2.2, 0.8, 'dark'],
  direwolf: [3, 1, 0.5, 'dark'], sarco: [4, 1.5, 0.6, 'dark'], mega: [3, 0.6, 0.6, 'dark'], scorp: [1, 3, 0.5, 'dark'], spider: [2, 2.5, 0.6, 'accent'], queen: [2, 1, 0.6, 'accent'],
  dragon: [4, 0.8, 0.6, 'dark'], allo: [1, 1.2, 0.6, 'dark'], giga: [3, 0.8, 0.6, 'dark'], compy: [1, 3, 0.6, 'dark'], galli: [2, 2, 0.4, 'dark'], pachy: [1, 1.8, 0.5, 'dark'],
  theri: [4, 1, 0.4, 'dark'], diplo: [1, 0.6, 0.4, 'dark'], lystro: [2, 3, 0.5, 'dark'], megalo: [2, 3, 0.4, 'light'], dimorph: [1, 3, 0.5, 'accent'], argent: [3, 1, 0.4, 'dark'],
  ichthy: [3, 1, 0.6, 'dark'], snowowl: [2, 3.2, 0.5, 'dark'], griffin: [0, 1, 0, 'dark'], mosa: [3, 0.5, 0.6, 'dark'], plesio: [2, 0.8, 0.5, 'dark'], dodo: [0, 1, 0, 'dark'],
  iguano: [4, 1.2, 0.45, 'dark'], bary: [2, 1.6, 0.55, 'dark'], yuty: [3, 1, 0.5, 'dark'], kentro: [1, 1.4, 0.55, 'dark'], moschops: [4, 1.5, 0.4, 'dark'], doed: [2, 2.5, 0.35, 'dark'],
  kapro: [4, 1.6, 0.6, 'dark'], megalania: [2, 2.2, 0.6, 'accent'], daeodon: [3, 1, 0.4, 'dark'], thyla: [1, 2.4, 0.75, 'dark'], castor: [3, 1, 0.3, 'dark'], equus: [3, 0.8, 0.35, 'dark'],
  ovis: [0, 1, 0, 'dark'], paracer: [3, 0.6, 0.35, 'dark'], megather: [3, 1, 0.35, 'dark'], quetz: [3, 0.8, 0.4, 'dark'], pela: [3, 1, 0.5, 'dark'], tape: [1, 2, 0.45, 'accent'],
  dunkle: [2, 1.2, 0.5, 'dark'], basilo: [3, 0.5, 0.55, 'dark'],
};

// テイム用の食べ物（係数）
export function tameFoodValue(sp, itemId, ITEMS) {
  const it = ITEMS[itemId]; if (!it) return 0; const s = SPECIES[sp];
  if (it.kib) { const want = s.tame.kib || 1; return it.kib === want ? 5 : it.kib > want ? 3.5 : 2; }
  if (s.diet === 'herb') { if (itemId === 'mejo') return 2.5; if (it.berry && itemId !== 'narco' && itemId !== 'stim') return 1; return 0; }
  if (s.diet === 'carn' || s.diet === 'pisc') { if (itemId === 'prime') return 3; if (itemId === 'rawmeat') return 1; if (itemId === 'cookprime') return 1.5; if (itemId === 'cookmeat') return 0.6; if (itemId === 'spoiled' && sp === 'spider') return 1; return 0; }
  return it.berry ? 1 : it.meat ? 1 : 0;
}
// 飼育中の食事（空腹回復に使える物）
export function canEat(sp, itemId, ITEMS, c = null) {
  const it = ITEMS[itemId]; if (!it) return false; const s = SPECIES[sp];
  if (s.milkOnly && c && c.baby) return itemId === 'wyv_milk'; // 赤ちゃんワイバーンはミルクしか飲まない
  if (itemId === 'wyv_milk') return !!s.milkOnly;
  if (it.kib) return true;
  if (s.diet === 'herb') return !!it.berry && itemId !== 'narco' && itemId !== 'stim';
  return ['rawmeat', 'cookmeat', 'prime', 'cookprime', 'spoiled'].includes(itemId);
}

export const STAT_KEYS = ['hp', 'st', 'fd', 'wt', 'me', 'sp'];
export const STAT_N = { hp: '体力', st: 'スタミナ', fd: '食料', wt: '重量', me: '近接攻撃', sp: '移動速度' };
export const MAX_TAME_LV = 88;

// ===== v9：ARKと同じ「種族ごとの基礎値（Lv1・100%） × 倍率（％）」 =====
// 野生のレベルアップ：ポイント1つにつき基礎値の +GW%（加算）。テイム後：ポイント1つにつき +GT%（ARKのテイム後成長係数）
// 移動速度は野生では常に100%固定（野生で速度にポイントが振られても効かない「ハズレ枠」）。テイム後だけ上げられる（飛行生物は不可）
export const GW = { hp: 0.2, st: 0.1, fd: 0.1, wt: 0.04, me: 0.05, sp: 0 };
export const GT = { hp: 0.054, st: 0.1, fd: 0.1, wt: 0.04, me: 0.017, sp: 0.01 };
export const TORP_LV = 0.06; // 気絶値の上限：レベル1つにつき基礎値の +6%（野生のレベルが高いほど気絶させにくい）
export function canLevel(sp, k) { const s = SPECIES[sp]; if (!s) return false; if (k === 'sp' && s.fly) return false; return STAT_KEYS.includes(k); }
// 種族ごとの4つの基礎速度（m/秒・100%のとき）
export function speeds(sp) {
  const s = SPECIES[sp]; const [w, r] = s.spd;
  return { walk: w, sprint: r, swim: s.swimSpd ?? (s.swim ? r : s.amph ? r * 0.85 : Math.max(2.2, w * 1.05)), fly: s.fly ? (s.flySpd ?? r * 1.12) : 0 };
}
// 倍率（％の元になる数）：1.0 = 100%
export function statMul(c, k) {
  const w = (c.w || {})[k] || 0, t = (c.t || {})[k] || 0;
  if (k === 'sp') return 1 + GT.sp * (c.tamed || t ? t : 0); // 野生の速度ポイントは無効
  return 1 + GW[k] * w + GT[k] * t;
}
// 能力値計算 w:野生ポイント t:テイム後ポイント
export function calcStats(c) {
  const s = SPECIES[c.sp], imp = (c.baby && c.baby.imp) || c.imp || 0;
  const alpha = c.alpha ? 1 : 0, g = c.baby ? clamp01(c.baby.mat) : 1; // v10：成長度。赤ちゃんは食料・重量の上限が小さく、育つにつれて大きくなる
  return {
    hp: s.hp * statMul(c, 'hp') * (1 + imp * 0.2) * (alpha ? 4 : 1) * (c.vr ? 1.45 : 1),
    st: s.st * statMul(c, 'st'),
    fd: s.fd * statMul(c, 'fd') * (0.1 + 0.9 * g),
    wt: s.wt * statMul(c, 'wt') * (1 + imp * 0.2) * (0.05 + 0.95 * g),
    me: statMul(c, 'me') * (1 + imp * 0.2) * (alpha ? 2 : 1),
    sp: statMul(c, 'sp') * (1 + imp * 0.2), // 刷り込み100%で体力・近接・重量・速度が+20%（飛行生物はポイントでは上げられない）
    tor: s.tor * (1 + TORP_LV * ((c.lv || 1) - 1)),
  };
}
// 野生のレベル分のポイントを、各能力値にランダムに振る（速度にも振られるが、野生では効かない）
export function wildLevelPoints(lv, rng = Math.random) {
  const w = { hp: 0, st: 0, fd: 0, wt: 0, me: 0, sp: 0 }; const keys = Object.keys(w);
  for (let k = 1; k < lv; k++) w[keys[Math.floor(rng() * keys.length)]]++;
  return w;
}
// 重さによる速さの低下：60%までは普通、そこから上限に近づくほど遅くなり、上限を超えると動けない。持てるのは上限の2倍まで
const clamp01 = (x) => Math.max(0, Math.min(1, x || 0));
// v10：成長段階（ARK式）。成長度 0〜100%
export function growthStage(c) { if (!c.baby) return { k: 'adult', n: '成体' }; const m = c.baby.mat || 0; return m < 0.1 ? { k: 'baby', n: 'ベビー' } : m < 0.5 ? { k: 'juv', n: '幼年' } : { k: 'adol', n: '青年' }; }
// v10：卵の孵化に適した温度（種族ごと）。寒い土地の生き物は低め、火山の生き物は高め。ワイバーンは80〜90℃
export function incubRange(sp) {
  const S = SPECIES[sp] || {}; if (S.incub) return S.incub; const b = S.biome || {}, warm = Math.max(b.grass || 0, b.forest || 0, b.beach || 0, b.swamp || 0);
  const base = { s: [20, 30], m: [22, 32], l: [24, 34] }[S.egg || 'm'] || [22, 32];
  if ((b.snow || 0) > warm) return [base[0] - 12, base[1] - 12]; if ((b.volcano || 0) > warm) return [base[0] + 10, base[1] + 10]; return base;
}
// v10：赤ちゃんの「好物のおねだり」で欲しがる食べ物
export function comfortFoods(sp) { const S = SPECIES[sp] || {}; if (S.milkOnly) return ['wyv_milk']; return S.diet === 'herb' ? ['mejo', 'tinto', 'azul', 'amar', 'kib_b'] : ['prime', 'cookprime', 'jerky', 'cookmeat', 'kib_b']; }
export function weightMul(cur, max) { const r = cur / Math.max(1, max); return r <= 0.6 ? 1 : r <= 1 ? 1 - (r - 0.6) / 0.4 * 0.55 : 0; }
export function tameXpNeed(tl) { return Math.round(30 * Math.pow(tl + 1, 1.45)); }

// 色パレット（繁殖の突然変異で変化）
export const PALETTE = [0x8f7a5b, 0xd9cba6, 0xc9a23a, 0x6f8f4a, 0xd8cf9a, 0xb5563a, 0x5f6b3e, 0xc9b98a, 0x8a3b2a, 0x6a7d55, 0xb24a2f, 0x7a6a4e,
  0x4a3b2a, 0x6c6f5c, 0x5a7a3c, 0xd94a2a, 0x8a5a35, 0xe0c9a0, 0x3a2a1a, 0x9a4a2e, 0x2e1d14, 0x5b5236, 0x4d6b6e, 0xc24a2a, 0x6b4a32,
  0xe8e0cc, 0xc79a5a, 0x6e6a66, 0x4d5a36, 0x56677a, 0x2a6a9a, 0x9a2a8a, 0x2a9a6a, 0xe0d040, 0xf0f0f0, 0x202020, 0x40a0e0, 0xe08040];
