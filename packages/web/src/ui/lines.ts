import type { Blew, FallReport } from '../core/sim'

/** 電話の相手。落とすたびに a → b → c。声 (docs/voice.md) と、一字一句そろえる */
export const CLIENTS = [
  {
    name: '大工の棟梁',
    calls: [
      'おい!|そばは、まだか!',
      'さっきも、|いま出ましたって|言ったろう!',
      '腹が減って、|金づちが|持てねえ!',
    ],
    feast: 'こんなに食えるか! 食うけどよ!',
    happy: 'うめえなあ! ご苦労さん!',
    near: 'まあ、いいってことよ',
  },
  {
    name: '銭湯',
    calls: [
      'もしもし?|お湯より先に、|のびちまうよ',
      'あんた、|ほんとに|出たのかい?',
      'みんな、|のぼせちまったよ!',
    ],
    feast: '番台まで、せいろだらけだよ!',
    happy: 'おやまあ、いいにおいだねえ!',
    near: 'あら、ちょっと足りないねえ',
  },
  {
    name: '相撲部屋',
    calls: [
      'もしもし。|そばは、まだかね',
      '若い衆が、|ちゃぶ台を|かじり始めた',
      'わしが、|迎えに行こうか',
    ],
    feast: 'おかわりまで、あるとは',
    happy: 'ごっつぁんです!',
    near: 'もう少し、食えますが',
  },
  {
    name: '新聞社',
    calls: [
      '締め切り十分前だ!|そばはどこだ!',
      'いま出た?|見出しにするぞ!',
      '朝刊に載せてやる!',
    ],
    feast: '号外だ! そばの山だぞ!',
    happy: 'よし、これで年が越せる!',
    near: 'まあいい、分けて食うさ',
  },
  {
    name: 'お寺',
    calls: [
      'もしもし。|鐘は、もう|始まっておりますぞ',
      'いま出た、と。|はて、三度目ですな',
      '怒っては|おりません。|怒っては',
    ],
    feast: '煩悩が、また増えますなあ',
    happy: 'ありがたや、ありがたや',
    near: '足るを知る、と申します',
  },
] as const

/** やり直しの返事。声 hero.go.1〜8 と同じ順 */
export const GO = [
  'へい! いま出ました!',
  'へいへい、いま出ましたあ!',
  'いま、いま出ました!',
  'もう、すぐそこです',
  'はあ、はあ、いま、出ました!',
  'ほんとに! いま出ましたってば!',
  'ええい、いま出ましたあーっ!',
  'こんどこそ、出ましたよう!',
] as const

/** 二周めからの、店じまいの返事 */
export const SHUT = '今夜は、ここまでです……'

const WHAT: Record<string, string> = {
  mikan: 'みかん箱',
  bin: 'ごみ箱',
  taru: '酒樽',
  sign: '立て看板',
  cart: '米俵',
  dog: '犬',
  kid: '子ども',
  oke: '桶の山',
  geta: '下駄屋',
  umbrella: '傘の人',
  taxi: 'タクシー',
  tram: '電車',
  pilgrim: 'お参りの人',
  stall: '屋台',
  yukidaruma: '雪だるま',
  drunk: '酔っぱらい',
  barrel: '転がる樽',
  kadomatsu: '門松',
  yuki: '枝の雪',
}

/** 町ごとの、風の呼び名。二周めは、町の天気が変わる */
const WIND = [
  ['からっ風', '川風', '坂の吹きおろし', '雨まじりの風', '吹雪'],
  ['吹雪', '川風', '雪まじりの吹きおろし', '雨まじりの風', '初春の風'],
]

/**
 * 二周め (奇数の周) に、町へ着くたびに出す大札。危機の手が、一周めと入れかわっている (core/tuning.ts の SWAP)。
 * 名は、町の顔 (gfx/faces.ts)
 */
export const SWAPPED: readonly (readonly [string, string])[] = [
  ['雪の夜', '道が、すべる。小さく、こらえる'],
  ['月の川', '塔が、返ってくる'],
  ['雪の坂', '大きく寄せて、返ってくる'],
  ['夜明けの雨', 'こらえても、返ってくる'],
  ['初日の出', '二度、返ってくる'],
]

const BLEW: Partial<Record<Blew, string>> = {
  gust: '突風に、さらわれた',
  snow: '落ちた雪に、あおられた',
  tram: '電車の風に、もっていかれた',
}

/** 負けの一行。何のせいで落としたかを、まっすぐ言う */
export function blame(r: FallReport): string {
  const what = WHAT[r.kind ?? ''] ?? '何か'
  // 二周めの商店街は、雪
  if (r.back === 'slip')
    return r.leg === 0 ? '雪道で、寄せすぎた' : 'ぬれた道で、寄せすぎた'
  if (r.back) return '返ってきた塔に、つかまった'
  if (r.cause === 'wrong') return '傾いたほうと、逆へ切った'
  if (r.kind === 'tram') return '電車は、うしろへ回る'
  if (r.cause === 'hit')
    return r.reel ? `よろけて、${what}にも当たった` : `${what}に、ぶつかった`
  if (r.cause === 'greed') return `あの「+${r.picked}」が、命取り`
  if (r.cause === 'wind')
    return BLEW[r.blew ?? 'wind'] ?? `${WIND[r.lap % 2][r.leg]}に、あおられた`
  if (r.cause === 'curve') return '曲がり道で、もっていかれた'
  if (r.cause === 'heavy') return `おまけの${r.over}枚が、あだになった`
  if (r.cause === 'mess') return 'ずれた塔は、待ってくれない'
  if (r.cause === 'idle') return '揺れを、ほうっておいた'
  return '急に動いて、振られた'
}

/** 落としながらも回りきった人の、呼び名 */
export function spirit(falls: number): string {
  if (falls === 0) return '途中から、よく回りました'
  if (falls <= 2) return '七転び八起きの、手前'
  if (falls <= 6) return 'へこたれない出前持ち'
  return 'なんべんでも「いま出ました」'
}

/** 評判でつく、呼び名。1 度も落とさずに 5 軒を回ると 400〜600。おしまいの 3 つは、次の周まで落とさなかった人だけ */
const RANKS: readonly (readonly [number, string])[] = [
  [0, '見習い'],
  [40, '出前持ち'],
  [100, '一人前'],
  [200, '町いちばん'],
  [360, '名人'],
  [560, 'そば屋の語り草'],
  [800, '大晦日の名物'],
  [1100, '昭和の大名人'],
  [2000, '煩悩を、背負って走る人'],
  [4500, '出前の神さま'],
  [8000, '年越しを、忘れた人'],
]
export const rankOf = (n: number): string => RANKS.filter(([m]) => n >= m).pop()![1]
/** 次の呼び名と、それまでの評判。いちばん上なら、なし */
export function nextRank(n: number): { need: number; name: string } | null {
  const r = RANKS.find(([m]) => m > n)
  return r ? { need: r[0] - n, name: r[1] } : null
}
