// アイテム・レシピ・エングラム定義
export const ITEMS = {};
const def = (id, o) => { ITEMS[id] = { id, st: 100, w: 0.1, ...o }; };

// ---- 資源 ----
def('wood', { n: '木材', ic: '🪵', w: 0.5, cat: 'res', fuel: 30 });
def('thatch', { n: 'わら', ic: '🌾', w: 0.02, st: 200, cat: 'res', fuel: 7 });
def('stone', { n: '石', ic: '🪨', w: 0.5, cat: 'res', ammoFor: 'sling' });
def('flint', { n: '火打石', ic: '🔸', w: 0.05, cat: 'res' });
def('fiber', { n: '繊維', ic: '🌿', w: 0.01, st: 300, cat: 'res' });
def('hide', { n: '皮', ic: '🟫', w: 0.01, st: 200, cat: 'res' });
def('pelt', { n: '毛皮', ic: '🧶', w: 0.01, st: 200, cat: 'res' });
def('chitin', { n: 'キチン', ic: '🐚', w: 0.01, cat: 'res' });
def('keratin', { n: 'ケラチン', ic: '🦴', w: 0.01, cat: 'res' });
def('metal', { n: '鉄鉱石', ic: '⛰️', w: 1, cat: 'res' });
def('ingot', { n: '金属インゴット', ic: '🔩', w: 1, st: 200, cat: 'res' });
def('crystal', { n: '結晶', ic: '💎', w: 1, cat: 'res' });
def('obsidian', { n: '黒曜石', ic: '⬛', w: 1, cat: 'res' });
def('oil', { n: '原油', ic: '🛢️', w: 1, cat: 'res' });
def('charcoal', { n: '木炭', ic: '⚫', w: 0.1, cat: 'res' });
def('spark', { n: 'スパークパウダー', ic: '✨', w: 0.1, cat: 'res', fuel: 60 });
def('gunpowder', { n: '火薬', ic: '💥', w: 0.1, cat: 'res' });
def('paste', { n: 'セメントペースト', ic: '🧪', w: 0.01, cat: 'res' });
def('polymer', { n: 'ポリマー', ic: '🟣', w: 0.25, cat: 'res' });
def('elec', { n: '電子部品', ic: '🔌', w: 0.1, cat: 'res' });
def('abyssite', { n: '深淵鉱石', ic: '', w: 1, cat: 'res', desc: '深淵の島でしか採れない、紫に光る黒い鉱石。アセンダント装備の素材' });
def('salt', { n: '保存塩', ic: '', w: 0.05, st: 100, cat: 'res', desc: '海岸の岩から採れる塩。保存箱に入れると、ワイバーンミルクが長持ちする' });
def('gas', { n: 'ガソリン', ic: '⛽', w: 0.1, cat: 'res', fuel: 300, gasFuel: true });
def('element', { n: 'エレメント', ic: '', w: 0.5, st: 100, cat: 'res', desc: 'ボス・エリート（Lv160以上）・アルファのワイバーンなどが落とす、青白く光る不思議な物質。TEK装備の素材。TEKレプリケーターで欠片20個に分けられる' });

// ---- 食料 ---- fd:食料 wt:水分 hp:回復 tor:気絶値 sp:腐敗秒/個 to:腐敗後
const berry = (id, n, ic, o = {}) => def(id, { n, ic, w: 0.01, cat: 'food', fd: 4, wt: 1, sp: 900, berry: true, ...o });
berry('mejo', 'メジョベリー', '🫐');
berry('tinto', 'ティントベリー', '🍒');
berry('amar', 'アマルベリー', '🟠');
berry('azul', 'アズールベリー', '🔵');
berry('narco', 'ナルコベリー', '🍇', { tor: 7.5 });
berry('stim', 'スティムベリー', '🍏', { tor: -7.5, wt: -3 });
def('rawmeat', { n: '生肉', ic: '🥩', w: 0.1, st: 40, cat: 'food', fd: 10, hp: -3, sp: 600, to: 'spoiled', meat: 1, cookTo: 'cookmeat' });
def('rareflower', { n: 'レアフラワー', ic: '🌺', w: 0.1, st: 100, cat: 'food', fd: 2, sta: 40, sp: 2400, to: 'spoiled' }); // v8：テリジノなどが採る珍しい花。食べるとスタミナ回復
def('cookmeat', { n: '焼いた肉', ic: '🍖', w: 0.1, st: 30, cat: 'food', fd: 25, hp: 12, sp: 1500, to: 'spoiled' });
def('prime', { n: '極上の生肉', ic: '🥓', w: 0.1, st: 20, cat: 'food', fd: 15, hp: -3, sp: 400, to: 'spoiled', meat: 2, cookTo: 'cookprime' });
def('cookprime', { n: '焼いた極上肉', ic: '🍗', w: 0.1, st: 20, cat: 'food', fd: 50, hp: 25, sp: 1000, to: 'spoiled' });
// v9：保存食（干し肉はとても長持ち）と、腐った肉の再利用（コンポスト箱で肥料に → 畑でベリーが育つ）
def('jerky', { n: '干し肉', ic: '🥓', w: 0.1, st: 30, cat: 'food', fd: 35, hp: 10, sp: 28800, to: 'spoiled', desc: '塩で漬けて乾かした肉。8時間もつ。保存箱に焼いた肉と保存塩を入れておいても少しずつできる' });
def('primejerky', { n: '極上の干し肉', ic: '🥩', w: 0.1, st: 20, cat: 'food', fd: 55, hp: 30, sta: 30, sp: 28800, to: 'spoiled', desc: '焼いた極上肉で作った干し肉。8時間もつ。体力とスタミナも回復' });
def('fertilizer', { n: '肥料', ic: '🟫', w: 0.5, st: 50, cat: 'res', desc: 'コンポスト箱で腐った肉とわらから作る。畑に入れるとベリーが育つ' });
def('spoiled', { n: '腐った肉', ic: '🦠', w: 0.1, st: 100, cat: 'food', fd: 5, hp: -10, tor: 20, sp: 3600, desc: '食べるとお腹をこわす。すり鉢で麻酔薬に、コンポスト箱で肥料になる。クモのテイムにも使える' });
def('egg_s', { n: '小さな卵', ic: '🥚', w: 0.5, st: 100, cat: 'food', fd: 10, sp: 2400 });
def('egg_m', { n: '中くらいの卵', ic: '🥚', w: 1, st: 100, cat: 'food', fd: 20, sp: 2400 });
def('egg_l', { n: '大きな卵', ic: '🥚', w: 2, st: 100, cat: 'food', fd: 40, sp: 2400 });
def('kib_b', { n: '基本キブル', ic: '🍪', w: 0.1, st: 100, cat: 'food', fd: 20, sp: 7200, kib: 1 });
def('kib_q', { n: '上質キブル', ic: '🥮', w: 0.1, st: 100, cat: 'food', fd: 30, sp: 7200, kib: 2 });
def('kib_p', { n: '至高キブル', ic: '🧁', w: 0.1, st: 100, cat: 'food', fd: 40, sp: 7200, kib: 3 });
def('medbrew', { n: '医療用ブリュー', ic: '🧉', w: 0.5, st: 100, cat: 'food', hpRegen: 40 });
def('narcotic', { n: '麻酔薬', ic: '💊', w: 0.1, st: 100, cat: 'food', tor: 40, narc: true });
def('stimulant', { n: '興奮剤', ic: '💉', w: 0.1, st: 100, cat: 'food', tor: -40, wt: -10, stam: 30 });
def('fegg', { n: '受精卵', ic: '🥚', w: 2, st: 1, cat: 'egg' });
// ワイバーン：巣から奪う受精卵と、赤ちゃん専用のミルク
def('wegg_f', { n: 'ファイア・ワイバーンの卵', ic: '', w: 3, st: 1, cat: 'egg', fert: 1, desc: '80〜90℃の高温で温めないと孵らない。焚き火10〜15個かエアコンで囲む' });
def('wegg_l', { n: 'ライトニング・ワイバーンの卵', ic: '', w: 3, st: 1, cat: 'egg', fert: 1, desc: '80〜90℃の高温で温めないと孵らない。焚き火10〜15個かエアコンで囲む' });
def('wegg_p', { n: 'ポイズン・ワイバーンの卵', ic: '', w: 3, st: 1, cat: 'egg', fert: 1, desc: '80〜90℃の高温で温めないと孵らない。焚き火10〜15個かエアコンで囲む' });
def('wyv_milk', { n: 'ワイバーンミルク', ic: '', w: 0.1, st: 20, cat: 'food', fd: 4, wt: 3, sp: 1500, noFridge: 1, desc: '赤ちゃんワイバーンが食べられる唯一の食料。すぐ腐る（冷蔵庫は効かない）。保存箱に保存塩と一緒に入れると長持ち' });

// ---- 道具・武器 ----
const tool = (id, o) => def(id, { st: 1, cat: 'tool', w: 1, dur: 40, ...o });
tool('pick_s', { n: '石のピッケル', ic: '⛏️', dmg: 15, hv: 'pick', hvm: 1, dur: 40, spd: 0.6, mdl: 'pick' });
tool('axe_s', { n: '石の斧', ic: '🪓', dmg: 18, hv: 'axe', hvm: 1, dur: 40, spd: 0.6, mdl: 'axe' });
tool('pick_m', { n: '金属のピッケル', ic: '⛏️', dmg: 28, hv: 'pick', hvm: 2.2, dur: 400, spd: 0.55, mdl: 'pickm', w: 3 });
tool('axe_m', { n: '金属の斧', ic: '🪓', dmg: 30, hv: 'axe', hvm: 2.2, dur: 400, spd: 0.55, mdl: 'axem', w: 3 });
tool('sickle', { n: '金属の鎌', ic: '🌙', dmg: 22, hv: 'sickle', hvm: 2, dur: 300, spd: 0.5, mdl: 'sickle', w: 2 });
tool('torch', { n: '松明', ic: '🔥', dmg: 4, hv: null, dur: 600, spd: 0.6, mdl: 'torch', light: true, w: 0.5 });
tool('spear', { n: '槍', ic: '🔱', dmg: 16, dur: 40, spd: 0.65, range: 3.4, mdl: 'spear', w: 1.5 });
tool('club', { n: '棍棒', ic: '🏏', dmg: 5, tor: 18, dur: 40, spd: 0.6, mdl: 'club', w: 1.5 });
tool('sword_a', { n: 'アセンダントの剣', ic: '', dmg: 84, dur: 520, spd: 0.46, range: 3.2, mdl: 'sword', w: 3, desc: '深淵の遺跡の設計図でしか作れない最高ランクの剣' });
tool('pick_a', { n: 'アセンダントのツルハシ', ic: '', dmg: 40, hv: 'pick', hvm: 3.6, dur: 900, spd: 0.5, mdl: 'pickm', w: 3, desc: '深淵の遺跡の設計図でしか作れない最高ランクのツルハシ' });
tool('sword', { n: '金属の剣', ic: '🗡️', dmg: 42, dur: 120, spd: 0.5, range: 3, mdl: 'sword', w: 3 });
tool('waterskin', { n: '水袋', ic: '💧', dur: 100, cat: 'water', cap: 100, mdl: 'skin', w: 0.5 });
// 遠距離武器 rng: 弾速, ammo: 使用弾
tool('sling', { n: 'パチンコ', ic: '🎯', cat: 'ranged', ammo: ['stone'], dmg: 12, tor: 20, rng: 45, cd: 0.9, dur: 60, mdl: 'sling', mag: 1 });
tool('bow', { n: '弓', ic: '🏹', cat: 'ranged', ammo: ['arrow_s', 'arrow_t'], dmg: 1, rng: 70, cd: 0.9, dur: 100, mdl: 'bow', mag: 1, draw: true });
tool('xbow', { n: 'クロスボウ', ic: '🏹', cat: 'ranged', ammo: ['arrow_s', 'arrow_t'], dmg: 1.7, rng: 110, cd: 2.2, dur: 200, mdl: 'xbow', mag: 1, w: 4 });
tool('pistol', { n: '簡易ピストル', ic: '🔫', cat: 'ranged', ammo: ['bullet_s'], dmg: 1, rng: 200, cd: 0.6, dur: 200, mdl: 'pistol', mag: 6, gun: true, w: 3 });
tool('rifle', { n: 'ロングネックライフル', ic: '🔭', cat: 'ranged', ammo: ['bullet_r', 'dart_t'], dmg: 1, rng: 300, cd: 1.6, dur: 300, mdl: 'rifle', mag: 1, gun: true, w: 5, scope: true });
tool('ar', { n: '突撃銃', ic: '🔫', cat: 'ranged', ammo: ['bullet_a'], dmg: 1, rng: 260, cd: 0.11, dur: 600, mdl: 'ar', mag: 30, gun: true, auto: true, w: 6 });
tool('bola', { n: 'ボーラ', ic: '🪀', cat: 'throw', st: 10, dmg: 2, rng: 30, cd: 1.2, dur: 1, mdl: 'bola', bola: true, w: 1, desc: '小型・中型の野生生物を一時的に拘束。タッチ操作では、中央付近の対象に照準補助が働く。' });
// v11：新しい道具・武器（スコープ・GPS・ショットガン・ロケットランチャー・C4・TEKライフル・クライオポッド）
tool('climbpick', { n: 'クライミングピック', ic: '⛏️', cat: 'gadget', climb: true, dur: 9999, mdl: 'climbp', w: 2, desc: '持ち物にあると、洞窟の崖（岩棚）に向かって進みながらジャンプ長押しでよじ登れる（スタミナを使う）' }); // v12.5
tool('spyglass', { n: '望遠鏡', ic: '🔭', cat: 'optic', zoom: 4, orng: 300, dur: 400, mdl: 'spyglass', w: 0.5, desc: '持って攻撃ボタンでのぞく（もう一度で戻る）。300m先の生き物の種類・性別・レベル・体力・気絶値がわかる' });
tool('binoc', { n: '双眼鏡', ic: '', cat: 'optic', zoom: 7, orng: 500, dur: 600, mdl: 'binoc', w: 0.8, desc: '望遠鏡より遠くまで（500m）・大きく見える。生き物の種類・性別・レベル・体力・気絶値がわかる' });
tool('gps', { n: 'GPS', ic: '🛰️', cat: 'gadget', gps: true, dur: 9999, mdl: 'gps', w: 0.3, desc: '持ち物にあると、画面に現在地の座標と方角が出る。地図にも正確な位置と座標が出る' });
tool('det', { n: 'C4の起爆装置', ic: '', cat: 'gadget', det: true, dur: 9999, mdl: 'det', w: 0.3, desc: '持って攻撃ボタン：自分が仕掛けたC4（300m以内）をすべて爆発させる' });
tool('shotgun', { n: 'ポンプアクションショットガン', ic: '', cat: 'ranged', ammo: ['shell'], dmg: 1, rng: 140, cd: 0.95, dur: 300, mdl: 'shotgun', mag: 6, gun: true, pellets: 7, spread: 0.055, w: 5, desc: '散弾を7発まとめて撃つ。近いほど強い' });
tool('netgun', { n: 'ネットガン', ic: '🕸️', cat: 'ranged', ammo: ['netshot'], dmg: 0, rng: 36, cd: 1.4, dur: 150, mdl: 'netgun', mag: 1, gun: true, net: true, w: 6, desc: '捕獲用ネット弾を放物線で撃ち出す。当たった生き物を約50秒その場に拘束（飛んでいれば墜落）。ボス以外のすべての生き物に効き、プレイヤーも15秒捕まえられる' }); // v11.9
tool('rocketl', { n: 'ロケットランチャー', ic: '🚀', cat: 'ranged', ammo: ['rocket'], dmg: 1, rng: 75, cd: 1.6, dur: 120, mdl: 'rocketl', mag: 1, gun: true, boom: 6, w: 9, desc: '着弾すると半径6mが爆発。石や金属の建物も壊せる' });
tool('tekrifle', { n: 'TEKライフル', ic: '', cat: 'ranged', ammo: ['eshard'], dmg: 1, rng: 420, cd: 0.32, dur: 900, mdl: 'tekrifle', mag: 25, gun: true, tek: true, w: 4, desc: 'エレメントの欠片で撃つ光線銃。弾がほぼまっすぐ飛ぶ' });
def('c4', { n: 'C4爆薬', ic: '🧨', w: 1, st: 20, cat: 'c4', desc: '持って攻撃ボタンで、ねらった所（6m以内）に仕掛ける。起爆装置で爆発（半径7m・建物にも大ダメージ）' });
def('cryopod', { n: 'クライオポッド', ic: '', w: 1, st: 1, cat: 'cryo', desc: '持って自分の恐竜をねらい攻撃ボタン：小さく冷凍して持ち運べる。入っている時にもう一度ねらった場所で攻撃ボタン：出す' });
const ammo = (id, n, ic, o) => def(id, { n, ic, w: 0.1, st: 100, cat: 'ammo', ...o });
ammo('arrow_s', '石の矢', '➹', { dmg: 22 });
ammo('arrow_t', '麻酔矢', '💤', { dmg: 12, tor: 110 });
ammo('bullet_s', '簡易弾', '•', { dmg: 55 });
ammo('bullet_r', '簡易ライフル弾', '▪️', { dmg: 95 });
ammo('dart_t', '麻酔ダーツ', '🎯', { dmg: 25, tor: 260 });
ammo('bullet_a', '高度なライフル弾', '🔸', { dmg: 38 });
ammo('shell', 'ショットガンの散弾', '', { dmg: 24 });
ammo('rocket', 'ロケット弾', '', { dmg: 520, w: 2 });
ammo('netshot', '捕獲用ネット弾', '🕸️', { dmg: 0, w: 1, st: 20, desc: 'ネットガンに装填。命中すると大きな網が広がって相手を包む' }); // v11.9
ammo('eshard', 'エレメントの欠片', '', { dmg: 85, w: 0.02, desc: 'TEKライフルの弾。TEK防具（ジェット・ダッシュ・暗視）の動力にもなる' });

// ---- 防具 (頭/胴/手/脚/足) ----
export const SLOTS = ['head', 'chest', 'hands', 'legs', 'feet'];
export const SLOT_N = { head: '頭', chest: '胴', hands: '手', legs: '脚', feet: '足' };
const ARMOR = {
  cloth: { n: '布', arm: 3, hypo: 6, hyper: 6, dur: 25, col: 0xd8c9a3, w: 0.5 },
  hide: { n: '皮', arm: 6, hypo: 15, hyper: 4, dur: 45, col: 0x8b5a2b, w: 1 },
  fur: { n: '毛皮', arm: 9, hypo: 42, hyper: 0, dur: 60, col: 0xe9e4da, w: 2 },
  chitin: { n: 'キチン', arm: 13, hypo: 0, hyper: 6, dur: 70, col: 0x3d4a3a, w: 3 },
  flak: { n: 'フラック', arm: 22, hypo: 0, hyper: 0, dur: 120, col: 0x7b8790, w: 4 },
};
ARMOR.asc = { n: 'アセンダント', arm: 34, hypo: 24, hyper: 24, dur: 300, col: 0x2e333a, w: 4, acid: 0.85 };
ARMOR.haz = { n: 'ハザードスーツ', arm: 8, hypo: 32, hyper: 32, dur: 140, col: 0xd8b830, w: 2, haz: 1 }; // v11：毒・酸・暑さ寒さに強い
ARMOR.tek = { n: 'TEK', arm: 40, hypo: 40, hyper: 40, dur: 500, col: 0x1e242c, w: 3, tek: 1 }; // v11：胴＝ジェット／脚＝ダッシュ／頭＝暗視（エレメントの欠片を使う）
const PIECE = { head: ['の帽子', '🧢'], chest: ['のシャツ', '👕'], hands: ['の手袋', '🧤'], legs: ['のズボン', '👖'], feet: ['のブーツ', '🥾'] };
for (const [mat, a] of Object.entries(ARMOR)) for (const s of SLOTS) {
  const nm = mat === 'chitin' || mat === 'flak' || mat === 'asc' || mat === 'tek' ? { head: 'の兜', chest: 'の胸当て', hands: 'の籠手', legs: 'の脚甲', feet: 'のブーツ' }[s] : mat === 'haz' ? { head: 'のマスク', chest: 'の上着', hands: 'の手袋', legs: 'のズボン', feet: 'のブーツ' }[s] : PIECE[s][0];
  const TEKD = { chest: '：ジャンプ長押しで空中を飛べる（ジェット）', legs: '：走ると更に速い（ダッシュ）', head: '：Nキー/👁️ボタンで暗視の切り替え' };
  def(`${mat}_${s}`, { n: a.n + nm, ic: PIECE[s][1], st: 1, cat: 'armor', slot: s, arm: a.arm, hypo: a.hypo, hyper: a.hyper, dur: a.dur, col: a.col, w: a.w, mat, haz: a.haz, tek: a.tek, desc: a.tek && TEKD[s] ? `TEK防具${TEKD[s]}。エレメントの欠片を少しずつ使う` : a.haz ? '毒・酸・ガスのダメージを1つにつき15%減らす。暑さ寒さにも強い' : undefined });
}

// v12.5：洞窟の毒ガス・地底湖のためのマスク（頭）
def('gasmask_head', { n: 'ガスマスク', ic: '😷', st: 1, cat: 'armor', slot: 'head', arm: 4, hypo: 6, hyper: 6, dur: 90, col: 0x3a4048, w: 1, mat: 'gasmask', gas: 1, desc: '毒ガスを吸わなくなる（洞窟の毒ガスの窪地・沼の裂け目）。視界も少しましになる' });
def('scuba_head', { n: 'スキューバマスク', ic: '🤿', st: 1, cat: 'armor', slot: 'head', arm: 3, hypo: 12, hyper: 2, dur: 90, col: 0x2a6a8a, w: 1, mat: 'scuba', gas: 1, scuba: 1, desc: '水の中で息が長く続く（酸素の減りが1/4）。毒ガスも防ぐ' });
// ---- 鞍 ----
export const SADDLES = { parasaur: 'パラサウロロフス', raptor: 'ラプトル', trike: 'トリケラトプス', stego: 'ステゴサウルス', ptera: 'プテラノドン', ankylo: 'アンキロサウルス', carno: 'カルノタウルス', mammoth: 'マンモス', saber: 'サーベルタイガー', direwolf: 'ダイアウルフ', sarco: 'サルコスクス', scorp: 'プルモノスコルピウス', bronto: 'ブロントサウルス', mega: 'メガロドン', rex: 'ティラノサウルス', spino: 'スピノサウルス', galli: 'ガリミムス', pachy: 'パキケファロサウルス', megalo: 'メガロケロス', ichthy: 'イクチオサウルス', rhino: 'ケブカサイ', argent: 'アルゲンタヴィス', diplo: 'ディプロドクス', allo: 'アロサウルス', theri: 'テリジノサウルス', plesio: 'プレシオサウルス', mosa: 'モササウルス', giga: 'ギガノトサウルス',
  iguano: 'イグアノドン', equus: 'エクウス', pela: 'ペラゴルニス', castor: 'カストロイデス', tape: 'タペジャラ', kapro: 'カプロスクス', thyla: 'ティラコレオ', bary: 'バリオニクス', kentro: 'ケントロサウルス',
  megalania: 'メガラニア', doed: 'ドエディクルス', daeodon: 'ダエオドン', megather: 'メガテリウム', dunkle: 'ダンクルオステウス', paracer: 'パラケラテリウム', yuty: 'ユウティラヌス', basilo: 'バシロサウルス', quetz: 'ケツァルコアトルス', arthro: 'アースロプレウラ',
  // v11.7：追加の恐竜の鞍
  griffin: 'グリフィン', snowowl: 'スノーアウル', // v12.3
  maia: 'マイアサウラ', acro: 'アクロカントサウルス', cerato: 'ケラトサウルス', deinon: 'ディノニクス', gastor: 'ガストルニス', pachyrh: 'パキリノサウルス', styraco: 'スティラコサウルス', brachio: 'ブラキオサウルス',
  dimetro: 'ディメトロドン', saurope: 'サウロペルタ', chalico: 'カリコテリウム', andrew: 'アンドリューサルクス', direbear: 'ダイアベア', phiomia: 'フィオミア', terator: 'テラトルニス', krono: 'クロノサウルス' };
for (const [sp, n] of Object.entries(SADDLES)) def(`saddle_${sp}`, { n: `${n}の鞍`, ic: '🪑', st: 1, cat: 'saddle', sp, w: 4, arm: 25 });
ITEMS.saddle_quetz.n = 'ケツァルコアトルスのプラットフォームサドル'; ITEMS.saddle_quetz.desc = '大きな台つきの鞍。仲間のプレイヤーが背中に乗って一緒に飛べる（最大2人）'; ITEMS.saddle_quetz.arm = 30;

// ---- 構造物 ----
export const MATS = { thatch: { n: 'わら', col: 0xc9a85a, hp: 300, tier: 0 }, wood: { n: '木', col: 0x8a5a32, hp: 4000, tier: 1 }, stone: { n: '石', col: 0x8d8d88, hp: 10000, tier: 2 }, metal: { n: '金属', col: 0x6d7880, hp: 25000, tier: 3 } };
export const PARTS = { found: '土台', wall: '壁', doorframe: '出入口', door: 'ドア', ceil: '天井', ramp: '階段', pillar: '柱', window: '窓枠', gateway: '恐竜用ゲート枠', gate: '恐竜用ゲート' };
const partOk = { thatch: ['found', 'wall', 'doorframe', 'door', 'ceil'], wood: Object.keys(PARTS), stone: Object.keys(PARTS), metal: Object.keys(PARTS) };
for (const [m, mv] of Object.entries(MATS)) for (const p of partOk[m]) def(`st_${m}_${p}`, { n: `${mv.n}の${PARTS[p]}`, ic: { found: '⬜', wall: '🧱', doorframe: '🚪', door: '🚪', ceil: '🟫', ramp: '🪜', pillar: '🏛️', window: '🪟', gateway: '⛩️', gate: '🚧' }[p], st: 100, w: p === 'gate' || p === 'gateway' ? 8 : 2, cat: 'struct', s: `${m}_${p}`, mat: m, part: p });
const obj = (id, s, n, ic, o = {}) => def(id, { n, ic, st: 10, w: 3, cat: 'struct', s, ...o });
obj('st_campfire', 'campfire', '焚き火', '🔥');
obj('st_torch', 'torchstand', '松明立て', '🕯️');
obj('st_bag', 'bag', '革の寝袋', '🛏️', { desc: '目覚める場所（3回で壊れる）。ファストトラベルの行き先にすると1回で消える' });
obj('st_bed', 'bed', 'シンプルベッド', '🛏️', { desc: '何度でも使える目覚める場所。ベッド・寝袋どうしでファストトラベルできる（体だけが移動し、持ち物はこのベッドの足元の荷物袋に残る）' });
obj('st_tekport', 'tekport', 'TEKテレポーター', '', { w: 20, desc: 'パッドの上の自分・持ち物・まわりの自分の恐竜・パッドに乗っている仲間を、別のTEKテレポーターへまとめて転送（エレメント1つ）' });
obj('st_box_s', 'box_s', '小型収納箱', '📦');
obj('st_box_l', 'box_l', '大型収納箱', '🗄️');
obj('st_mortar', 'mortar', 'すり鉢とすりこぎ', '🥣');
obj('st_cookpot', 'cookpot', '料理鍋', '🍲');
obj('st_forge', 'forge', '精錬炉', '🏭');
obj('st_smithy', 'smithy', '鍛冶台', '⚒️');
obj('st_fab', 'fab', 'ファブリケーター', '🖨️');
obj('st_bin', 'bin', '保存箱', '🧊', { desc: '中の食べ物が腐りにくい（1/4の速さ）。焼いた肉と保存塩を入れておくと干し肉ができる' });
obj('st_fridge', 'fridge', '冷蔵庫', '🧊', { desc: 'ガソリンで動く冷蔵庫。動いている間、中の食べ物はほとんど腐らない（1/16の速さ）' });
obj('st_compost', 'compost', 'コンポスト箱', '🪣', { desc: '腐った肉2つとわら4つで肥料を1つ作る（約45秒）' });
obj('st_trough', 'trough', 'エサ箱', '🥣', { desc: '幼年（成長10%）以上の恐竜は、まわり25mからここの食べ物を自分で食べにくる' });
obj('st_crop', 'crop', '小さな畑', '🌱', { desc: '肥料を入れるとベリーが育つ（約1分ごと・肥料1つで4回）' });
obj('st_ac', 'ac', 'エアコン', '', { desc: 'まわりの温度を上げる（約+20℃）。ワイバーンの卵の孵化に。何台も並べられる' });
// v11：電気と工業設備（発電機のまわり30mの電気機器は、配線が自動でつながってガソリンなしで動く）
obj('st_igrill', 'igrill', '工業用グリル', '', { desc: '生肉をまとめて速く焼く（60枠）。ガソリンか発電機の電気で動く' });
obj('st_gen', 'gen', '発電機', '', { desc: 'ガソリンで発電。まわり30mの電気機器（冷蔵庫・ファブリケーター・エアコン・照明・工業用精錬炉・化学実験台・自動タレット）に自動で配線される' });
obj('st_lamp', 'lamp', '電灯', '💡', { w: 1, desc: '発電機の電気で光る明るい照明（まわり30mに発電機が必要）' });
obj('st_iforge', 'iforge', '工業用精錬炉', '', { w: 8, desc: '精錬炉の5倍の速さ。精錬炉のレシピも作れる（100枠）。ガソリンか電気で動く' });
obj('st_chem', 'chem', '化学実験台', '', { w: 6, desc: 'すり鉢のレシピ（火薬・スパークパウダー・麻酔薬など）を3倍の速さで作る。電気が必要' });
obj('st_turret', 'turret', '自動タレット', '', { w: 6, desc: '電気が来ていると、40m以内の敵（襲ってくる野生の生き物）を高度なライフル弾で自動で撃つ' });
obj('st_replicator', 'replicator', 'TEKレプリケーター', '', { w: 10, desc: 'TEK装備を作る最上位の作業台。ファブリケーターのレシピも作れる。電気いらず' });
export const TROPHY_SP = { raptor: 'ラプトル', carno: 'カルノタウルス', rex: 'ティラノサウルス', allo: 'アロサウルス', spino: 'スピノサウルス', giga: 'ギガノトサウルス', saber: 'サーベルタイガー', direwolf: 'ダイアウルフ', sarco: 'サルコスクス', mega: 'メガロドン', mosa: 'モササウルス', thyla: 'ティラコレオ', bary: 'バリオニクス', yuty: 'ユウティラヌス', dunkle: 'ダンクルオステウス' };
for (const [sp, n] of Object.entries(TROPHY_SP)) obj('st_trophy_' + sp, 'trophy_' + sp, `アルファ・${n}のトロフィー`, '🏆', { w: 5, trophy: sp });

// ---- 特殊 ----
const spc = (id, n, ic, o = {}) => def(id, { n, ic, st: 20, w: 0.5, cat: 'special', ...o });
spc('art_fang', '牙のアーティファクト', '🦷', { art: 1 });
spc('art_pack', '群れのアーティファクト', '🐺', { art: 1 });
spc('art_wis', '叡智のアーティファクト', '🔮', { art: 1 });
spc('art_rock', '巨岩のアーティファクト', '🗿', { art: 1 });
spc('art_fire', '炎のアーティファクト', '☄️', { art: 1 });
spc('art_abyss', '深淵のアーティファクト', '', { art: 1, desc: '深淵の島の洞窟の最奥にある鍵。炎竜への挑戦に必要' });
spc('bp_any', '設計図', '', { st: 1, w: 0.1, desc: '倒した生き物の戦利品。使うと書かれている物の作り方をすぐに覚える（エングラムのポイントはいらない）' }); // v10：中身（何の設計図か）はスタックごとのデータ x.bp
spc('bp_asc', 'アセンダント防具の設計図', '', { bp: ['asc_head', 'asc_chest', 'asc_hands', 'asc_legs', 'asc_feet'], desc: '使うとアセンダント防具（最高ランク）を作れるようになる' });
spc('bp_sword_a', 'アセンダントの剣の設計図', '', { bp: ['sword_a'], desc: '使うとアセンダントの剣を作れるようになる' });
spc('bp_pick_a', 'アセンダントのツルハシの設計図', '', { bp: ['pick_a'], desc: '使うとアセンダントのツルハシを作れるようになる' });
spc('trib_claw', 'ラプトルの爪', '🪝');
spc('trib_sarco', 'サルコスクスの鱗皮', '🐊');
spc('trib_saber', 'サーベルタイガーの牙', '🐯');
spc('trib_mega', 'メガロドンの歯', '🦈');
spc('trib_rex', 'ティラノサウルスの牙', '🦖');
spc('trib_spino', 'スピノサウルスの帆', '⛵');
spc('crest_queen', '巨蟲女王の紋章', '🕷️');
spc('crest_ape', '猿王の紋章', '🦍');
spc('heart_dragon', '炎竜の心臓', '❤️‍🔥');

// ---- レシピ ---- [出力, 個数, 素材, ステーション, 必要Lv, EP, 時間, XP]
// ステーション: null=インベントリ, campfire, mortar, cookpot, forge, smithy, fab
export const RECIPES = [];
const R = (out, q, req, st, lv, ep, t = 1, xp = 2) => RECIPES.push({ out, q, req, st, lv, ep, t, xp });
R('pick_s', 1, { wood: 1, stone: 1, thatch: 10 }, null, 1, 0, 2, 2);
R('torch', 1, { flint: 1, stone: 1, wood: 1 }, null, 1, 0, 1.5, 2);
R('spear', 1, { wood: 8, flint: 2, fiber: 12 }, null, 2, 2, 2, 3);
R('st_campfire', 1, { thatch: 12, flint: 16, stone: 16, wood: 2 }, null, 2, 3, 3, 4);
R('axe_s', 1, { flint: 1, wood: 1, stone: 1 }, null, 3, 3, 2, 3);
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`cloth_${s}`, 1, { fiber: s === 'chest' ? 40 : s === 'legs' ? 50 : 20 }, null, 3, 2, 2, 3);
R('waterskin', 1, { hide: 4, fiber: 12 }, null, 4, 3, 2, 3);
R('club', 1, { wood: 4, fiber: 15 }, null, 4, 3, 2, 3);
R('st_box_s', 1, { wood: 25, thatch: 7, fiber: 25 }, null, 4, 3, 3, 4);
R('st_bag', 1, { hide: 15, thatch: 10, fiber: 20 }, null, 4, 3, 3, 4);
for (const p of ['found', 'wall', 'doorframe', 'door', 'ceil']) R(`st_thatch_${p}`, 1, { thatch: { found: 30, wall: 14, doorframe: 12, door: 7, ceil: 15 }[p], wood: { found: 8, wall: 4, doorframe: 3, door: 2, ceil: 4 }[p], fiber: { found: 9, wall: 4, doorframe: 4, door: 4, ceil: 4 }[p] }, null, 3, 2, 1, 2);
R('sling', 1, { hide: 1, wood: 2, fiber: 5 }, null, 5, 4, 2, 3);
R('st_torch', 1, { wood: 5, stone: 10, thatch: 5, flint: 1 }, null, 6, 3, 2, 3);
R('st_mortar', 1, { stone: 65, hide: 15 }, null, 6, 4, 3, 5);
R('narcotic', 1, { narco: 5, spoiled: 1 }, 'mortar', 6, 4, 1, 2);
R('spark', 2, { flint: 2, stone: 1 }, 'mortar', 8, 4, 1, 1);
R('stimulant', 1, { stim: 5, spark: 2 }, 'mortar', 10, 4, 1, 2);
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`hide_${s}`, 1, { hide: s === 'chest' ? 40 : s === 'legs' ? 50 : 15, fiber: 12 }, null, 10, 4, 3, 4);
R('bow', 1, { wood: 15, hide: 10, fiber: 20 }, null, 10, 6, 3, 5);
R('arrow_s', 2, { flint: 2, thatch: 2, fiber: 2 }, null, 10, 3, 0.5, 1);
for (const p of Object.keys(PARTS)) R(`st_wood_${p}`, p === 'gate' || p === 'gateway' ? 1 : 1, { wood: { found: 80, wall: 40, doorframe: 30, door: 20, ceil: 40, ramp: 50, pillar: 20, window: 30, gateway: 150, gate: 120 }[p], thatch: { found: 30, wall: 15, doorframe: 12, door: 7, ceil: 15, ramp: 20, pillar: 8, window: 12, gateway: 50, gate: 40 }[p], fiber: { found: 20, wall: 10, doorframe: 8, door: 7, ceil: 10, ramp: 12, pillar: 5, window: 8, gateway: 30, gate: 30 }[p] }, null, p === 'gate' || p === 'gateway' ? 18 : 10, p === 'gate' || p === 'gateway' ? 8 : 5, 1.5, 3);
R('arrow_t', 1, { arrow_s: 1, narcotic: 1 }, null, 12, 6, 0.5, 2);
R('saddle_parasaur', 1, { hide: 70, fiber: 30 }, null, 12, 8, 4, 10);
R('st_bin', 1, { stone: 30, wood: 30, thatch: 20, fiber: 15 }, null, 12, 5, 3, 5);
R('st_compost', 1, { wood: 20, thatch: 15, stone: 10 }, null, 10, 4, 3, 4);
R('st_trough', 1, { wood: 30, thatch: 20, stone: 15, fiber: 10 }, null, 16, 6, 3, 5);
R('st_crop', 1, { wood: 25, stone: 20, thatch: 15, fiber: 10 }, null, 14, 6, 3, 5);
R('jerky', 2, { cookmeat: 2, salt: 1, fiber: 1 }, 'cookpot', 10, 4, 4, 3);
R('primejerky', 1, { cookprime: 1, salt: 1, fiber: 1 }, 'cookpot', 18, 6, 5, 4);
R('st_fridge', 1, { ingot: 30, elec: 10, polymer: 8, crystal: 12, paste: 10 }, 'fab', 40, 14, 6, 16);
R('st_ac', 1, { ingot: 80, elec: 15, polymer: 10, paste: 20 }, 'fab', 52, 18, 6, 20);
// アセンダント（深淵の遺跡の設計図で覚える。スキルボードには出ない）
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`asc_${s}`, 1, { abyssite: s === 'chest' ? 30 : s === 'legs' ? 25 : 12, ingot: s === 'chest' ? 60 : 30, polymer: 15, crystal: 20 }, 'fab', 60, 0, 6, 30);
R('sword_a', 1, { abyssite: 25, ingot: 40, hide: 20, crystal: 10 }, 'fab', 60, 0, 6, 30);
R('pick_a', 1, { abyssite: 20, ingot: 30, wood: 10, crystal: 10 }, 'fab', 60, 0, 6, 30);
R('st_bed', 1, { wood: 15, thatch: 80, hide: 30, fiber: 40 }, null, 14, 6, 4, 6);
R('st_cookpot', 1, { stone: 75, thatch: 15, wood: 10, flint: 5 }, null, 14, 8, 4, 8);
R('st_forge', 1, { stone: 125, flint: 5, hide: 65, wood: 20 }, null, 15, 10, 5, 10);
R('kib_b', 1, { egg_s: 1, cookmeat: 1, mejo: 10, fiber: 5 }, 'cookpot', 15, 6, 3, 4);
R('medbrew', 1, { tinto: 20, narcotic: 2 }, 'cookpot', 16, 6, 2, 3);
R('saddle_raptor', 1, { hide: 90, fiber: 40 }, null, 16, 10, 4, 12);
R('ingot', 1, { metal: 2 }, 'forge', 15, 0, 6, 1);
R('charcoal', 1, { wood: 1 }, 'campfire', 1, 0, 8, 0);
R('cookmeat', 1, { rawmeat: 1 }, 'campfire', 1, 0, 10, 1);
R('cookprime', 1, { prime: 1 }, 'campfire', 1, 0, 14, 1);
R('paste', 1, { chitin: 1, stone: 1 }, 'mortar', 18, 6, 1, 1);
R('paste', 1, { keratin: 1, stone: 1 }, 'mortar', 18, 0, 1, 1);
R('st_box_l', 1, { wood: 40, thatch: 35, fiber: 25 }, null, 18, 8, 4, 6);
R('saddle_trike', 1, { hide: 220, fiber: 120 }, null, 18, 12, 5, 15);
R('bola', 1, { hide: 10, fiber: 10, stone: 4 }, null, 8, 8, 2, 3);
R('gunpowder', 1, { spark: 1, charcoal: 1 }, 'mortar', 20, 8, 1, 1);
R('st_smithy', 1, { stone: 55, wood: 35, hide: 20, ingot: 5 }, null, 20, 12, 5, 12);
R('pick_m', 1, { hide: 10, ingot: 10, wood: 10 }, 'smithy', 20, 12, 4, 10);
R('axe_m', 1, { hide: 10, ingot: 10, wood: 10 }, 'smithy', 20, 12, 4, 10);
for (const p of Object.keys(PARTS)) R(`st_stone_${p}`, 1, { stone: { found: 80, wall: 40, doorframe: 30, door: 20, ceil: 40, ramp: 50, pillar: 20, window: 30, gateway: 160, gate: 120 }[p], wood: { found: 35, wall: 15, doorframe: 12, door: 7, ceil: 15, ramp: 20, pillar: 8, window: 12, gateway: 50, gate: 40 }[p], thatch: { found: 15, wall: 8, doorframe: 6, door: 4, ceil: 8, ramp: 10, pillar: 4, window: 6, gateway: 30, gate: 20 }[p] }, null, 22, p === 'gate' || p === 'gateway' ? 12 : 8, 2, 4);
R('sword', 1, { ingot: 20, hide: 15, wood: 5 }, 'smithy', 25, 12, 4, 10);
R('kib_q', 1, { egg_m: 1, cookprime: 1, amar: 10, fiber: 10 }, 'cookpot', 25, 8, 3, 6);
R('sickle', 1, { ingot: 18, hide: 10, wood: 10 }, 'smithy', 26, 10, 4, 8);
R('saddle_ptera', 1, { hide: 120, fiber: 50 }, null, 26, 12, 5, 15);
R('pistol', 1, { ingot: 60, hide: 15, wood: 5 }, 'smithy', 28, 15, 5, 15);
R('bullet_s', 2, { ingot: 1, gunpowder: 3 }, 'smithy', 28, 6, 1, 1);
R('saddle_stego', 1, { hide: 280, fiber: 150, ingot: 20 }, 'smithy', 28, 14, 5, 18);
R('saddle_sarco', 1, { hide: 250, fiber: 100, ingot: 20 }, 'smithy', 30, 14, 5, 18);
R('saddle_scorp', 1, { hide: 200, fiber: 80, chitin: 40 }, 'smithy', 30, 12, 5, 15);
R('xbow', 1, { ingot: 30, wood: 15, fiber: 40 }, 'smithy', 30, 15, 5, 15);
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`chitin_${s}`, 1, { chitin: s === 'chest' ? 30 : s === 'legs' ? 25 : 12, hide: 10, fiber: 6 }, 'smithy', 32, 12, 3, 8);
R('saddle_carno', 1, { hide: 300, fiber: 150, ingot: 30 }, 'smithy', 32, 16, 5, 20);
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`fur_${s}`, 1, { pelt: s === 'chest' ? 60 : s === 'legs' ? 50 : 25, hide: 20, fiber: 12, ingot: 4 }, 'smithy', 34, 12, 3, 8);
R('saddle_ankylo', 1, { hide: 330, fiber: 170, ingot: 40 }, 'smithy', 34, 16, 5, 20);
R('saddle_mammoth', 1, { hide: 360, fiber: 180, ingot: 40 }, 'smithy', 36, 16, 5, 20);
R('saddle_saber', 1, { hide: 300, fiber: 150, ingot: 30 }, 'smithy', 36, 16, 5, 20);
R('saddle_direwolf', 1, { hide: 300, fiber: 150, ingot: 30 }, 'smithy', 38, 16, 5, 20);
R('gas', 5, { oil: 3, hide: 6 }, 'forge', 1, 0, 8, 4);
R('rifle', 1, { ingot: 95, wood: 20, hide: 25 }, 'smithy', 42, 20, 6, 25);
R('bullet_r', 2, { ingot: 1, gunpowder: 6 }, 'smithy', 42, 10, 1, 1);
R('dart_t', 2, { ingot: 1, narcotic: 3, gunpowder: 3 }, 'smithy', 42, 10, 1, 2);
R('kib_p', 1, { egg_l: 1, cookprime: 2, azul: 15, fiber: 20 }, 'cookpot', 45, 12, 3, 8);
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`flak_${s}`, 1, { ingot: s === 'chest' ? 40 : s === 'legs' ? 35 : 15, paste: 10, hide: 15, fiber: 6 }, 'smithy', 48, 18, 4, 12);
for (const p of Object.keys(PARTS)) R(`st_metal_${p}`, 1, { ingot: { found: 50, wall: 25, doorframe: 20, door: 12, ceil: 25, ramp: 30, pillar: 12, window: 20, gateway: 120, gate: 90 }[p], paste: { found: 20, wall: 10, doorframe: 8, door: 5, ceil: 10, ramp: 12, pillar: 5, window: 8, gateway: 50, gate: 40 }[p] }, 'smithy', 50, p === 'gate' || p === 'gateway' ? 18 : 12, 2, 6);
R('saddle_mega', 1, { hide: 380, fiber: 180, ingot: 50 }, 'smithy', 50, 20, 6, 25);
R('saddle_bronto', 1, { hide: 500, fiber: 250, ingot: 80, paste: 40 }, 'smithy', 52, 22, 6, 30);
R('st_fab', 1, { ingot: 50, paste: 25, crystal: 20, spark: 30, polymer: 10, oil: 20 }, 'smithy', 55, 25, 8, 30);
R('polymer', 1, { obsidian: 2, paste: 2 }, 'fab', 55, 10, 2, 2);
R('elec', 1, { ingot: 1, polymer: 1 }, 'fab', 55, 10, 2, 2);
R('saddle_rex', 1, { hide: 500, fiber: 250, ingot: 120, paste: 60 }, 'smithy', 58, 25, 6, 40);
R('saddle_spino', 1, { hide: 480, fiber: 240, ingot: 110, paste: 50 }, 'smithy', 60, 25, 6, 40);
R('ar', 1, { polymer: 35, ingot: 50, elec: 35, crystal: 10 }, 'fab', 65, 30, 8, 50);
R('bullet_a', 5, { ingot: 1, gunpowder: 9 }, 'fab', 65, 12, 1, 2);
R('saddle_galli', 1, { hide: 80, fiber: 40 }, null, 14, 8, 4, 10);
R('saddle_pachy', 1, { hide: 90, fiber: 45 }, null, 16, 8, 4, 10);
R('saddle_megalo', 1, { hide: 110, fiber: 50 }, null, 18, 10, 4, 12);
R('saddle_ichthy', 1, { hide: 120, fiber: 60 }, null, 20, 10, 4, 12);
R('saddle_rhino', 1, { hide: 260, fiber: 120, ingot: 25 }, 'smithy', 30, 14, 5, 18);
R('saddle_argent', 1, { hide: 280, fiber: 140, ingot: 25 }, 'smithy', 32, 16, 5, 20);
R('saddle_diplo', 1, { hide: 300, fiber: 150, ingot: 30 }, 'smithy', 34, 16, 5, 20);
R('saddle_allo', 1, { hide: 340, fiber: 170, ingot: 45 }, 'smithy', 40, 18, 5, 24);
R('saddle_theri', 1, { hide: 400, fiber: 200, ingot: 60, paste: 30 }, 'smithy', 46, 20, 6, 28);
R('saddle_plesio', 1, { hide: 450, fiber: 220, ingot: 90, paste: 40 }, 'smithy', 54, 22, 6, 32);
R('saddle_mosa', 1, { hide: 600, fiber: 300, ingot: 150, paste: 80, polymer: 20 }, 'fab', 68, 30, 8, 50);
R('saddle_iguano', 1, { hide: 100, fiber: 50 }, null, 17, 9, 4, 11);
R('saddle_equus', 1, { hide: 90, fiber: 40 }, null, 15, 8, 4, 10);
R('saddle_pela', 1, { hide: 100, fiber: 50 }, null, 20, 10, 4, 12);
R('saddle_castor', 1, { hide: 150, fiber: 80 }, null, 22, 10, 4, 12);
R('saddle_tape', 1, { hide: 160, fiber: 70, ingot: 10 }, 'smithy', 27, 12, 5, 15);
R('saddle_snowowl', 1, { hide: 300, fiber: 140, ingot: 30, pelt: 20 }, 'smithy', 55, 18, 6, 25); // v12.3
R('saddle_griffin', 1, { hide: 380, fiber: 160, ingot: 45, pelt: 25, chitin: 20 }, 'smithy', 62, 22, 6, 32);
R('saddle_kapro', 1, { hide: 180, fiber: 80, ingot: 10 }, 'smithy', 26, 12, 5, 15);
R('saddle_thyla', 1, { hide: 260, fiber: 120, ingot: 25 }, 'smithy', 32, 14, 5, 18);
R('saddle_bary', 1, { hide: 280, fiber: 130, ingot: 25 }, 'smithy', 33, 14, 5, 18);
R('saddle_kentro', 1, { hide: 280, fiber: 140, ingot: 25 }, 'smithy', 33, 14, 5, 18);
R('saddle_megalania', 1, { hide: 260, fiber: 120, chitin: 30, ingot: 20 }, 'smithy', 34, 14, 5, 18);
R('saddle_doed', 1, { hide: 300, fiber: 150, ingot: 35 }, 'smithy', 37, 16, 5, 20);
R('saddle_daeodon', 1, { hide: 320, fiber: 160, ingot: 35 }, 'smithy', 38, 16, 5, 20);
R('saddle_megather', 1, { hide: 360, fiber: 180, ingot: 45 }, 'smithy', 42, 18, 5, 24);
R('saddle_dunkle', 1, { hide: 380, fiber: 180, ingot: 60 }, 'smithy', 44, 18, 6, 26);
R('saddle_paracer', 1, { hide: 450, fiber: 220, ingot: 70, paste: 30 }, 'smithy', 48, 20, 6, 28);
R('saddle_yuty', 1, { hide: 480, fiber: 240, ingot: 90, paste: 40 }, 'smithy', 55, 24, 6, 35);
R('saddle_basilo', 1, { hide: 500, fiber: 250, ingot: 100, paste: 50 }, 'smithy', 58, 25, 6, 38);
R('saddle_quetz', 1, { hide: 550, fiber: 280, ingot: 120, paste: 60 }, 'smithy', 62, 28, 6, 42);
// ---- v11.7：追加の恐竜の鞍 ----
R('saddle_phiomia', 1, { hide: 80, fiber: 40 }, null, 10, 6, 4, 8);
R('saddle_maia', 1, { hide: 160, fiber: 80 }, null, 20, 10, 4, 12);
R('saddle_gastor', 1, { hide: 150, fiber: 70 }, null, 22, 10, 4, 12);
R('saddle_terator', 1, { hide: 150, fiber: 70 }, null, 24, 10, 5, 14);
R('saddle_pachyrh', 1, { hide: 200, fiber: 100 }, null, 24, 12, 5, 15);
R('saddle_styraco', 1, { hide: 210, fiber: 110 }, null, 25, 12, 5, 15);
R('saddle_dimetro', 1, { hide: 220, fiber: 100, ingot: 15 }, 'smithy', 28, 12, 5, 15);
R('saddle_chalico', 1, { hide: 240, fiber: 120, ingot: 20 }, 'smithy', 30, 14, 5, 16);
R('saddle_deinon', 1, { hide: 240, fiber: 110, ingot: 20 }, 'smithy', 34, 14, 5, 16);
R('saddle_cerato', 1, { hide: 280, fiber: 140, ingot: 30 }, 'smithy', 38, 16, 5, 18);
R('saddle_saurope', 1, { hide: 300, fiber: 150, ingot: 35 }, 'smithy', 44, 18, 5, 20);
R('saddle_direbear', 1, { hide: 340, fiber: 170, ingot: 40 }, 'smithy', 50, 20, 6, 24);
R('saddle_brachio', 1, { hide: 480, fiber: 240, ingot: 70, paste: 30 }, 'smithy', 58, 24, 6, 32);
R('saddle_andrew', 1, { hide: 420, fiber: 200, ingot: 70, paste: 30 }, 'smithy', 62, 24, 6, 32);
R('saddle_acro', 1, { hide: 480, fiber: 240, ingot: 90, paste: 40 }, 'smithy', 76, 26, 6, 36);
R('saddle_krono', 1, { hide: 520, fiber: 260, ingot: 110, paste: 50 }, 'smithy', 80, 28, 6, 40);
R('saddle_giga', 1, { hide: 700, fiber: 350, ingot: 180, paste: 100, polymer: 30 }, 'fab', 78, 35, 8, 60);
R('saddle_arthro', 1, { hide: 220, fiber: 100, chitin: 40, ingot: 15 }, 'smithy', 34, 14, 5, 18);
// ---- v11：Lv40〜65 ----
R('spyglass', 1, { ingot: 5, crystal: 4, hide: 6, fiber: 10 }, 'smithy', 40, 10, 3, 10);
R('climbpick', 1, { ingot: 12, hide: 8, fiber: 15, wood: 4 }, 'smithy', 28, 10, 4, 10); // v12.5
R('gasmask_head', 1, { hide: 12, fiber: 20, chitin: 8, crystal: 6, ingot: 2 }, 'smithy', 34, 12, 4, 10);
R('scuba_head', 1, { hide: 10, chitin: 10, crystal: 8, ingot: 4, fiber: 15 }, 'smithy', 42, 12, 4, 12);
R('binoc', 1, { ingot: 12, crystal: 10, polymer: 4, hide: 10 }, 'fab', 60, 14, 4, 16);
R('st_igrill', 1, { ingot: 120, paste: 30, crystal: 20, gas: 10 }, 'smithy', 60, 18, 6, 20);
// ---- v11：Lv70〜95 ----
for (const s of ['head', 'chest', 'hands', 'legs', 'feet']) R(`haz_${s}`, 1, { ingot: s === 'chest' ? 20 : 10, polymer: s === 'chest' ? 12 : 6, hide: 15, fiber: 20, gas: 2 }, 'fab', 70, 14, 4, 14);
R('gps', 1, { ingot: 15, elec: 15, polymer: 10, crystal: 5 }, 'fab', 70, 14, 4, 14);
R('shotgun', 1, { ingot: 80, polymer: 10, hide: 25, wood: 10 }, 'fab', 72, 22, 6, 30);
R('shell', 3, { ingot: 1, gunpowder: 3, hide: 1 }, 'smithy', 72, 10, 1, 2);
R('st_gen', 1, { ingot: 120, elec: 20, polymer: 15, crystal: 20, paste: 20 }, 'fab', 75, 22, 8, 30);
R('st_lamp', 2, { ingot: 6, elec: 2, crystal: 4, polymer: 1 }, 'fab', 75, 8, 2, 4);
R('st_iforge', 1, { ingot: 400, elec: 60, polymer: 30, crystal: 50, paste: 80 }, 'fab', 80, 30, 10, 50);
R('st_chem', 1, { ingot: 120, elec: 30, polymer: 20, crystal: 20, paste: 50 }, 'fab', 82, 26, 8, 40);
R('c4', 1, { gunpowder: 12, polymer: 1, spark: 5, elec: 1 }, 'fab', 85, 24, 3, 10);
R('det', 1, { ingot: 10, elec: 6, polymer: 4, crystal: 6 }, 'fab', 85, 10, 3, 10);
R('rocketl', 1, { ingot: 80, polymer: 30, elec: 20, crystal: 15, paste: 30 }, 'fab', 88, 30, 8, 50);
R('rocket', 1, { ingot: 4, gunpowder: 20, polymer: 4, crystal: 2 }, 'fab', 88, 14, 3, 6);
R('netgun', 1, { ingot: 60, polymer: 12, hide: 40, fiber: 80, wood: 20 }, 'smithy', 42, 18, 6, 30); // v11.9：ネットガン
R('netshot', 2, { wood: 2, fiber: 30, ingot: 3, polymer: 1 }, 'smithy', 42, 6, 2, 4);
R('st_turret', 1, { ingot: 140, elec: 70, polymer: 50, crystal: 20, paste: 50 }, 'fab', 90, 32, 10, 60);
// ---- v11：Lv100以上（TEK） ----
R('cryopod', 1, { polymer: 15, crystal: 15, elec: 10, ingot: 20, element: 1 }, 'replicator', 106, 30, 6, 40);
R('st_replicator', 1, { ingot: 500, elec: 150, polymer: 120, crystal: 120, element: 10, abyssite: 30 }, 'fab', 105, 40, 20, 120);
R('eshard', 20, { element: 1 }, 'replicator', 105, 0, 4, 2);
R('tekrifle', 1, { element: 5, ingot: 80, polymer: 40, crystal: 30 }, 'replicator', 110, 35, 10, 80);
// v11.8：TEKテレポーターは廃止（テレポートは右上の🌀ボタンから）
for (const [s, lv] of [['head', 112], ['hands', 112], ['feet', 114], ['legs', 116], ['chest', 120]]) R(`tek_${s}`, 1, { element: s === 'chest' ? 12 : 6, ingot: 40, polymer: 25, crystal: 20 }, 'replicator', lv, 25, 8, 60);
// ---- v11：エングラムの段階（Lv40〜65／Lv70〜95／Lv100〜）に合わせて必要レベルを並べ直す ----
{ const L = { xbow: 40, pick_m: 40, axe_m: 40, sickle: 42, rifle: 45, bullet_r: 45, dart_t: 46, st_fab: 55, st_ac: 58, saddle_argent: 42, saddle_thyla: 44, saddle_bary: 45, saddle_ankylo: 46, saddle_doed: 48,
    ar: 78, bullet_a: 78, st_fridge: 72, saddle_rex: 75, saddle_spino: 76, saddle_yuty: 78, saddle_quetz: 85, saddle_giga: 105 };
  for (const sl of ['head', 'chest', 'hands', 'legs', 'feet']) L[`flak_${sl}`] = 50;
  for (const pt of Object.keys(PARTS)) { L[`st_stone_${pt}`] = pt === 'gate' || pt === 'gateway' ? 42 : 40; L[`st_metal_${pt}`] = pt === 'gate' || pt === 'gateway' ? 72 : 70; }
  for (const r of RECIPES) if (L[r.out] != null && r.ep > 0) r.lv = L[r.out]; }

// ---- v12.2：クラフトの場所（requiredStation）----
// 手持ち（hand）で作れるのはサバイバルの基本だけ。ほかは作業台・ファブリケーター・化学実験台・TEKレプリケーターなどの専用
// （精錬炉は、鍛冶台に必要なインゴットを作るために手持ちで作れるまま）
export const HAND_OK = new Set(['pick_s', 'axe_s', 'torch', 'spear', 'club', 'sling', 'bow', 'arrow_s', 'arrow_t', 'bola', 'waterskin', 'st_campfire', 'st_torch', 'st_mortar', 'st_box_s', 'st_bag', 'st_bed', 'st_forge', 'st_smithy',
  ...['head', 'chest', 'hands', 'legs', 'feet'].flatMap(sl => [`cloth_${sl}`, `hide_${sl}`]), ...['found', 'wall', 'doorframe', 'door', 'ceil'].map(pt => `st_thatch_${pt}`), ...Object.keys(PARTS).map(pt => `st_wood_${pt}`)]);
export const REQ_STATION = { smithy: 'smithy', fab: 'fabricator', chem: 'chemistry_bench', replicator: 'tek_replicator', forge: 'forge', iforge: 'industrial_forge', mortar: 'mortar', cookpot: 'cookpot', campfire: 'campfire', igrill: 'industrial_grill' };
for (const r of RECIPES) { if (!r.st && !HAND_OK.has(r.out)) r.st = 'smithy'; r.requiredStation = r.st ? (REQ_STATION[r.st] || r.st) : 'hand'; }
export const STATIONS = { campfire: '焚き火', mortar: 'すり鉢', cookpot: '料理鍋', forge: '精錬炉', smithy: '鍛冶台', fab: 'ファブリケーター', iforge: '工業用精錬炉', chem: '化学実験台', replicator: 'TEKレプリケーター', igrill: '工業用グリル' };
// v11：上位の作業台は、下位の作業台のレシピも作れる（作る速さの倍率つき）
export const STATION_ALIAS = { iforge: ['iforge', 'forge'], chem: ['chem', 'mortar'], replicator: ['replicator', 'fab'], igrill: ['igrill', 'campfire'] };
export const STATION_SPEED = { iforge: 5, chem: 3, replicator: 2, igrill: 4 };
// 化学実験台は弾薬（矢・弾・ダーツ・散弾・ロケット弾）もまとめて速く作れる
export const stationMatch = (stType, r) => stType ? (STATION_ALIAS[stType] || [stType]).includes(r.st) || (stType === 'chem' && !!r.st && r.st !== 'replicator' && ITEMS[r.out] && ITEMS[r.out].cat === 'ammo') : !r.st;
// v11：設備の段階（クラフト画面の見出し用）
export const STATION_TIER = { mortar: '序盤', cookpot: '序盤', smithy: '中盤（鉄器作業台）', fab: '終盤（近代作業台・ガソリンか電気）', iforge: '高レベル（ガソリンか電気）', chem: '高レベル（電気）', replicator: 'エンドコンテンツ（TEK）' };
// エングラム = EP を持つレシピ（重複出力は最初のもの）
export const ENGRAMS = [];
{ const seen = new Set(); for (const r of RECIPES) { if (seen.has(r.out)) continue; seen.add(r.out); if (r.ep > 0 || r.lv === 1 && !r.st) ENGRAMS.push(r); } }
export const STARTER_ENGRAMS = ['pick_s', 'torch'];
// エングラムの前提条件（上位の設計図を覚えるには下位が必要）。存在しない／前提の方が必要レベルが高いものは自動で外す
export const PREREQ = {};
{ const add = (o, ...pre) => { PREREQ[o] = (PREREQ[o] || []).concat(pre); };
  add('axe_s', 'pick_s'); add('pick_m', 'pick_s'); add('axe_m', 'axe_s'); add('sickle', 'pick_m'); add('sword', 'pick_m'); add('club', 'spear');
  add('bow', 'spear'); add('arrow_s', 'bow'); add('arrow_t', 'arrow_s', 'narcotic'); add('xbow', 'bow'); add('bola', 'sling'); add('pistol', 'gunpowder'); add('bullet_s', 'pistol'); add('rifle', 'pistol'); add('bullet_r', 'rifle'); add('dart_t', 'rifle', 'narcotic'); add('ar', 'rifle'); add('bullet_a', 'ar');
  for (const sl of ['head', 'chest', 'hands', 'legs', 'feet']) { add(`hide_${sl}`, `cloth_${sl}`); add(`fur_${sl}`, `hide_${sl}`); add(`chitin_${sl}`, `hide_${sl}`); add(`flak_${sl}`, `chitin_${sl}`); }
  const prev = { wood: 'thatch', stone: 'wood', metal: 'stone' };
  for (const m of ['thatch', 'wood', 'stone', 'metal']) { const b = `st_${m}_`; add(b + 'wall', b + 'found'); add(b + 'doorframe', b + 'wall'); add(b + 'door', b + 'doorframe'); add(b + 'ceil', b + 'wall'); add(b + 'ramp', b + 'found'); add(b + 'pillar', b + 'found'); add(b + 'window', b + 'wall'); add(b + 'gateway', b + 'wall'); add(b + 'gate', b + 'gateway');
    if (prev[m]) add(b + 'found', `st_${prev[m]}_found`); }
  add('st_torch', 'torch'); add('st_mortar', 'st_campfire'); add('narcotic', 'st_mortar'); add('spark', 'st_mortar'); add('stimulant', 'st_mortar'); add('paste', 'st_mortar'); add('gunpowder', 'spark');
  add('st_forge', 'st_campfire'); add('st_smithy', 'st_forge'); add('st_cookpot', 'st_campfire'); add('kib_b', 'st_cookpot'); add('kib_q', 'kib_b'); add('kib_p', 'kib_q'); add('medbrew', 'st_cookpot');
  add('st_fab', 'st_smithy'); add('polymer', 'st_fab'); add('elec', 'st_fab'); add('st_box_l', 'st_box_s'); add('st_bin', 'st_box_s'); add('jerky', 'st_cookpot'); add('primejerky', 'jerky'); add('st_fridge', 'st_fab', 'st_bin'); add('st_crop', 'st_compost'); add('st_trough', 'st_box_s');
  // v11
  add('binoc', 'spyglass'); add('st_igrill', 'st_campfire'); add('shotgun', 'rifle'); add('shell', 'shotgun'); add('st_gen', 'st_fab'); add('st_lamp', 'st_gen'); add('st_fridge', 'st_gen'); add('st_iforge', 'st_forge', 'st_gen'); add('st_chem', 'st_mortar', 'st_gen'); add('c4', 'gunpowder'); add('det', 'c4');
  add('rocketl', 'ar'); add('rocket', 'rocketl'); add('st_turret', 'st_gen', 'bullet_a'); add('gps', 'elec'); add('cryopod', 'st_replicator'); add('st_replicator', 'st_fab'); add('tekrifle', 'st_replicator'); add('st_tekport', 'st_replicator'); add('saddle_arthro', 'saddle_scorp');
  for (const sl of ['head', 'chest', 'hands', 'legs', 'feet']) { add(`haz_${sl}`, `cloth_${sl}`); add(`tek_${sl}`, 'st_replicator', `flak_${sl}`); }
  add('gasmask_head', 'spyglass'); add('scuba_head', 'gasmask_head'); add('climbpick', 'pick_m'); // v12.5
  add('saddle_giga', 'saddle_rex'); add('saddle_quetz', 'saddle_argent'); add('saddle_yuty', 'saddle_rex'); add('netgun', 'xbow'); add('saddle_snowowl', 'saddle_argent'); add('saddle_griffin', 'saddle_argent'); add('netshot', 'netgun'); add('saddle_brachio', 'saddle_bronto'); add('saddle_acro', 'saddle_carno'); add('saddle_krono', 'saddle_plesio'); add('saddle_deinon', 'saddle_raptor'); add('saddle_styraco', 'saddle_trike'); add('saddle_pachyrh', 'saddle_trike'); // v11.7
  const E = new Map(ENGRAMS.map(r => [r.out, r]));
  for (const k of Object.keys(PREREQ)) { const r = E.get(k); PREREQ[k] = r ? [...new Set(PREREQ[k])].filter(q => E.has(q) && E.get(q).lv <= r.lv && q !== k) : []; if (!PREREQ[k].length) delete PREREQ[k]; } }

export function item(id) { return ITEMS[id] || { id, n: id, ic: '❔', w: 0, st: 1, cat: 'misc' }; }
