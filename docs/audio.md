# 曲と効果音の作り方

絵と書体は [assets.md](assets.md)、声は [voice.md](voice.md)。

**いまの 7 曲は、Suno の曲に差し替えるまでの仮の曲**。曲はもう Suno で作って選んである。ダウンロードの枠が戻ったら(毎月 2 日ごろ)、落として 1 行打てば入れ替わる([曲の差し替え](#曲の差し替え))。効果音と合いの手(82 個)は、これで仕上がり。

## 置き場所

| 場所 | 中身 | git |
|---|---|---|
| `packages/web/media/audio/se.m4a` | 効果音と合いの手 74 個を、1 本につないだ物 | 入れる |
| `packages/web/media/audio/se0.m4a` | 入口と題で要る 8 個(のれん・戸・電話など)。小さくして、先に届ける | 入れる |
| `packages/web/src/audio/se.json` `se0.json` | どの音が、何秒目から何秒あるか | 入れる |
| `packages/web/media/audio/bgm/<id>_<base\|lead\|hot>.m4a` | 曲 | 入れる |
| `packages/web/src/audio/bgm.json` | 曲の速さ・長さ・何本に分かれているか | 入れる |
| `packages/web/tools/audio/` | 音を作る道具 | 入れる |
| `packages/web/art/audio/se/` `bgm/` | 書き出した元の wav | 入れない |
| `packages/web/art/audio/dl/` | 取り寄せた素材(3.0 GB) | 入れない |

`art/audio/` を消しても、公開が続いているかぎり、`fetch.py` で同じ版の素材を取り直せる。乱数の種を決めてあるので、同じ音がもう一度できる。

## 作る

```sh
cd packages/web
python -I tools/audio/fetch.py          # 素材を取り寄せる (はじめの 1 回だけ)
python -I tools/audio/pack.py se        # 効果音を全部作り、2 本につなぐ (11 秒)
python -I tools/audio/pack.py se --wav  # 作り直さず、art/audio/se/ の wav を並べ直すだけ
python -I tools/audio/pack.py bgm       # 仮の曲を作る。差し替えた曲には触らない (1 分ほど)
python -I tools/audio/check.py          # AAC を復号して、数で確かめる (6 秒)
python -I tools/audio/view.py 絵.png tram crash_l leg0_base   # 波形とスペクトルを絵にする
```

Python は 3.12 と `numpy` `scipy` `soundfile`(`view.py` だけ `matplotlib` も)。ffmpeg は、macOS の AAC (`aac_at`) が使える物。素材は人から落とした物なので、`-I` を付けて動かす。

| 直したい物 | ファイル |
|---|---|
| 効果音 | `sfx.py`。1 つの音が 1 つの関数。`@se(大きさ, 秒, …)` を付けて書き足せば、表にも入る |
| 合いの手 `st.*` | `stings.py` |
| 仮の曲 | `theme.py`(主題)、`songs.py`(編曲)、`mix.py`(混ぜ方) |
| 楽器 | `band.py`(楽器の棚)、`phys.py`(計算で鳴らす三味線・鉦・拍子木など)、`room.py`(部屋の響き) |

## 表の形

```jsonc
// se.json — [開始秒, 長さ秒]。3 つ目に 1 があれば、継ぎ目なしの輪
{ "door": [0.25, 0.9], "roll": [12.09, 2.0, 1] }
// bgm.json — pre は、1 周の前に付けた余白の秒
{ "leg0": { "bpm": 132, "len": 43.636667, "pre": 0.5, "stems": ["base", "lead", "hot"] } }
```

- **効果音**: 音と音のあいだは 0.25 秒の無音。輪は、前後に 0.1 秒ずつ同じ波形の続きを付けてある
- **曲**: 「周の終わりの 0.5 秒 + 1 周 + 周の頭の 0.5 秒」。残響の尾も、次の頭に回り込ませてある
- 1 周の長さと音の開始位置は、すべて 1/300 秒の倍数。44.1 kHz でも 48 kHz でも、ちょうど標本の上に乗る
- `gain`(省略すると 1)を曲に足すと、その曲だけ大きさを変えられる
- `once` は 1 回きりの曲(dawn)の印。`sound.ts` は、これがある曲を回さない。`from: "swap"` は差し替えた曲の印で、`pack.py bgm` が上書きしないためだけに使う

## 音量の決まり

曲を −17 LUFS に決め、効果音はそれを 1 倍で鳴らしたときに釣り合う大きさに作った。遊びの側では、これに 0.3〜1 倍をかける。

| 物 | 大きさ | 山 |
|---|---|---|
| 曲(全部足して) | −17 LUFS | −2 dBTP 以下 |
| 崩れる・ぶつかる・落ちる | −14 〜 −11 | −2.3 dBTP 以下 |
| 合いの手・ベル・警笛 | −16 〜 −12 | 〃 |
| せいろを積む・渡す | −18.5 〜 −17 | 〃 |
| 紙・布・小物 | −23 〜 −16 | 〃 |
| 路面・川・雨・人混みの輪 | −26 〜 −19 | 〃 |

効果音の大きさは、いちばん大きい 0.1 秒(合いの手は 0.4 秒)の LUFS。

## 遊びとの約束

`src/app/foley.ts` の鳴らし方に合わせて作ってある。片方を変えたら、もう片方も見る。

- 作ったが鳴らしていない音(`pack.py` の `SPARE`)は、配信する 1 本に入れない。使うときは、そこから外して `pack.py se --wav`
- `tram` は**大きさの変わらない輪**。近づいて遠ざかる大きさは、遊びの側でつける
- `crash_*` は、地面に着いた瞬間に鳴らす。`crash_l` だけ、カタッ、と鳴ってから 0.06 秒しずかになる
- `noren` は、遊びで最初に鳴る音。触れてすぐ聞こえるように、ふくらみの頭を切りつめてある
- 太鼓橋の上だけ、路面の音が `wood`(板の継ぎ目をゴトゴト越える)に替わる
- 題から出るときは `pickup`(受話器を取る)、出直しは `hang`(言うなり切る。ガチャ、チン)
- 当たったあとの音は、物ごとに重ねる(`AFTER`)。みかんは転がり、酒樽は水がこぼれ、門松は竹が鳴る。当たりの音の 0.02〜0.16 秒あとから
- 除夜の鐘は、`bell_temple` の 0.28 秒あとに `yukisuberi`(枝の雪がすべりだす)、0.9 秒あとの、雪が道に着いた瞬間に `dosa`。どれも、落ちる側の耳から聞こえる
- `stack` `serve` `st.*` は、**ハ長調のヨナ抜き(ド レ ミ ソ ラ)**。ハ長調かイ短調の曲の上なら濁らない

### iPhone の消音スイッチ

iPhone の Safari では、本体の消音スイッチが入っていると、このゲームの音は鳴らない(Web Audio の決まり)。電車や夜の寝床で開く人のことを考えて、そのままにしてある。消音でも鳴らしたいときは、音を解錠する所(`sound.ts` の `unlock`)で `navigator.audioSession.type = 'playback'` を入れる。

## 曲の区切り

1 小節は 4 拍。4 小節目と 8 小節目に、小さな変化を入れてある。

| id | 速さ | 小節 | 1 周 (秒) | 区切り (1 つ 8 小節) | base / lead / hot (LUFS) | 山 (dBTP) |
|---|---|---|---|---|---|---|
| title | 100 | 16 | 38.40 | A(クラリネット)→ A′(オルゴール) | 1 本だけ | −2.40 |
| leg0 | 132 | 24 | 43.64 | A → A′ → B。クラリネットとトランペットが、周の後ろで入れ替わる | −22.5 / −20.1 / −23.6 | −2.45 |
| leg1 | 138 | 24 | 41.74 | A → B → A。短調の和音 | −22.6 / −20.1 / −23.5 | −2.55 |
| leg2 | 144 | 24 | 40.00 | A → A′ → B | −21.7 / −20.6 / −23.6 | −2.82 |
| leg3 | 152 | 32 | 50.53 | A → B → A → C | −21.4 / −20.9 / −23.5 | −3.32 |
| leg4 | 160 | 32 | 48.00 | A(笛)→ B(弦)→ A(全員)→ C(登りつめる) | −21.8 / −20.5 / −23.5 | −2.18 |
| dawn | 84 | 12 | 39.76 | 前奏 → A → 結び。終わりへ向けて遅くなる。1 回きり | 1 本だけ | −4.65 |

`base` は低音と打楽器、`lead` は旋律と和音、`hot` は塔が高いときだけ足す合いの手。遊びの側は、名前ではなく**並び順**で音量を決める。1 本目はいつも鳴り、2 本目は塔が伸びるにつれて、3 本目は半分を超えてから入る。

## 曲の差し替え

### 選んである Suno の曲

選曲・番号・1 周の区切りは `tools/audio/suno.json`。区切りは Suno の拍の解析から取った。

| 使う所 | 曲 | 速さ | 1 周 |
|---|---|---|---|
| title | [歌つきの主題歌](https://suno.com/song/ce8e4b2b-5887-4c8f-b30b-84b038f94151) | 131 | 32 小節、58 秒 |
| leg0 | [手風琴と木魚の街の楽隊](https://suno.com/song/545d3909-3a24-49db-8448-3c794b35addc) | 134 | 24 小節、43 秒 |
| leg1 | [弦の速い短調](https://suno.com/song/b0989f78-f262-48bf-b262-4e4bfce98938) | 138 | 24 小節、42 秒 |
| leg2 | [ロカビリー](https://suno.com/song/e687d9b4-c948-45a0-8f84-f6a7333a3df6) | 147 | 24 小節、39 秒 |
| leg3 | [マンボ](https://suno.com/song/285804db-dd63-4fcf-a65c-80d4e1994539) | 152 | 32 小節、50 秒 |
| leg4 | [笛と太鼓の祭囃子](https://suno.com/song/2060721a-7150-4e71-ae40-90e7f38c0a60) | 157 | 32 小節、49 秒 |
| dawn | [題の節が、笛ひとつで帰ってくる](https://suno.com/song/99f619f8-f543-495a-9c50-658eb66ac5f1) | 76 | 1 回きり、46 秒 |

**人の耳では、まだ一度も聴き比べていない**。選んだ根拠は、Suno の「聴いて答える」機能の採点と、拍・声・調の解析だけ。同じ曲に聞くたびに点が変わるので、当てにしすぎないこと。落とす前に、上の頁で聴いて、気に入らなければ `suno.json` の `other` から替える(`bpm` `start` `bars` は、下の `--find` で取り直す)。

### 枠が戻ったら

1. Suno で 7 曲を落とす(wav があれば wav)。1 曲で枠を 1 つ使う
2. 1 つのフォルダに、`title` `leg0` `leg1` `leg2` `leg3` `leg4` `dawn` の名前で置く。全部そろっていなくてもよい。ある物だけ替わる
3. 差し替えて、確かめる

```sh
cd packages/web
python -I tools/audio/swap.py all <フォルダ>
python -I tools/audio/check.py bgm && npx vitest run src/audio
```

4. 聴いて確かめる。とくに、1 周の継ぎ目と、女将・紙芝居屋の声とのぶつかり
5. 7 曲とも替えたら、下の「素材と許諾」の MuseScore General の表示はいらなくなる

この手順は、同じ速さ・同じ頭の位置に作った身代わりの曲で、最後まで通してある。Suno から落とした実物では、まだ試していない。

### ほかの曲に替える

```sh
# 1. 速さと、回せる所を探す。--bpm には、頼んだ速さを書く (前後 6 % の中で探す)
python -I tools/audio/swap.py leg0 --bpm 132 --find 曲.mp3
# 2. 出てきた候補を貼って、書き出す。m4a・wav・bgm.json がそろう
python -I tools/audio/swap.py leg0 --bpm 131.8 --start 12.40 --bars 24 曲.mp3
# 3. 確かめる
python -I tools/audio/check.py && npx vitest run src/audio
```

`swap.py` がすること: 切り出し、継ぎ目のつなぎ(40 ms)、−17 LUFS・−3 dBTP へのそろえ、前後 0.5 秒の余白、使わなくなった古いファイルの片づけ。**1 拍目の見つけ方は、裏拍の強い曲では半拍ずれることがある**ので、書き出したら必ず耳で聞く。仮の曲に戻すには `pack.py bgm leg0`(名前を挙げると上書きする)。

**1 本だけの曲**(Suno はふつうこうなる)は、`stems` が `["base"]` だけになる。塔の高さで曲が厚くなる仕掛けは、楽器を足すかわりに、高い音の量と大きさで出す(`sound.ts` の `intensity`。低いときは 1.6 kHz から上を 11 dB 下げ、高くなると元に戻す)。楽器ごとに分けた音があれば(Suno では、曲を 1 つ落とすと、その曲を分けた物も同じ枠で落とせる)、`base=太鼓.wav base=低音.wav lead=節.wav hot=合いの手.wav` のように渡すと、いまの仮の曲と同じ入り方になる。同じ名前は足し合わせる。

差し替える曲に頼むこと(Suno で試したわけではなく、遊びの側の都合から決めたもの):

| こと | 理由 |
|---|---|
| ハ長調かイ短調 | ほかの調だと、`stack` `serve` `st.*` とぶつかる。だめなら `sfx.py` の `STACK` `SERVE` と `stings.py` の音を移すか、その 3 つを `rate: 2 ** (半音 / 12)` で鳴らす |
| 4 拍子、速さが変わらない | 回せる所を探すのも、つなぐのも、それが前提 |
| 1 周 36〜56 秒 + そのあとの続きが 2 秒以上 | 1 区間は 30〜37 秒。続きがないと、1 周の長さを曲に合わせられない |
| 歌なし、だんだん消える終わり方をしない | 声の芝居とぶつかる。消えていく所は回せない |
| 1.5〜4 kHz を混ませない | 声と効果音の通り道 |

dawn だけは回さない曲なので、`--sec 38 --once` のように長さを秒で渡す。

## 素材と許諾

| 素材 | 許諾 | 使った所 |
|---|---|---|
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)(Versilian Studios) | CC0 1.0 | 曲、合いの手、効果音の一部 |
| [VCSL](https://github.com/sgossner/VCSL)(Versilian Studios) | CC0 1.0 | 〃 |
| [Kenney Impact Sounds](https://github.com/Boyquotes/kenney-impact-sounds-for-godot)(Kenney) | CC0 1.0 | `hit_metal` `tram` |
| Freesound の録音 134 本 | すべて CC0 1.0 | 効果音 78 本(下の表)、伽耶琴 20 本(spt3125)、オルゴール 13 本(folkman)、ハルモニウム 23 本(cabled_mess) |
| [MuseScore General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/) 0.2 | MIT | **仮の曲だけ**(ギター・アコーディオン・ピアノ・ベース) |

三味線・鉦・拍子木などは、素材を使わず計算で鳴らしている。版は `fetch.py` に書いてある。

Freesound の録音は、公開されている写し([freesound-laion-640k](https://huggingface.co/datasets/benjamin-paine/freesound-laion-640k))から、1 本ごとの許諾の印が CC0 の物だけを取った。

MuseScore General の許諾は、作った物にも次の表示を求めている。仮の曲をすべて差し替えたら、いらなくなる。

> FluidR3 (original version) by Frank Wen Copyright (c) 2000-02, 2008 / Mono conversion (FluidR3Mono) by Michael Cowgill Copyright (c) 2014-17 / Adaptation for MuseScore_General.sf2 by S. Christian Collins Copyright (c) 2018-19 / Temple Blocks instrument provided by Ethan Winer Copyright (c) 2002 / Drumline Cymbals provided by Michael Schorsch Copyright (c) 2016. Shared under the MIT license ([全文](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md)).

<details>
<summary>効果音に使った Freesound の録音 78 本</summary>

| 使いみち | 録音の番号と作者 |
|---|---|
| すぽっ | [251659](https://freesound.org/people/blukotek/sounds/251659/) blukotek、[269501](https://freesound.org/people/michorvath/sounds/269501/) michorvath |
| そばをすする | [363963](https://freesound.org/people/pipevarela98/sounds/363963/) pipevarela98、[401932](https://freesound.org/people/qalba4j/sounds/401932/) qalba4j |
| のれん | [57279](https://freesound.org/people/narfnarfsillywilly/sounds/57279/) narfnarfsillywilly、[280205](https://freesound.org/people/memuse/sounds/280205/) memuse |
| カラス | [536732](https://freesound.org/people/egomassive/sounds/536732/) egomassive |
| 人に当たる布 | [475441](https://freesound.org/people/o_ciz/sounds/475441/) o_ciz |
| 人混み | [455688](https://freesound.org/people/kyles/sounds/455688/) kyles、[504906](https://freesound.org/people/knufds/sounds/504906/) knufds |
| 傘に落ちる雨 | [146194](https://freesound.org/people/brumbar/sounds/146194/) brumbar |
| 割れる大皿 | [128259](https://freesound.org/people/rebeat/sounds/128259/) rebeat |
| 割れる瀬戸物 | [164857](https://freesound.org/people/noelpty/sounds/164857/) noelpty |
| 割れる焼き物 | [399080](https://freesound.org/people/Kinoton/sounds/399080/) Kinoton |
| 割れる皿 | [128257](https://freesound.org/people/rebeat/sounds/128257/) rebeat、[128267](https://freesound.org/people/rebeat/sounds/128267/) rebeat、[128276](https://freesound.org/people/rebeat/sounds/128276/) rebeat、[511764](https://freesound.org/people/tatianafeudal/sounds/511764/) tatianafeudal、[565640](https://freesound.org/people/jc.sg/sounds/565640/) jc.sg、[565641](https://freesound.org/people/jc.sg/sounds/565641/) jc.sg、[565642](https://freesound.org/people/jc.sg/sounds/565642/) jc.sg |
| 割れる皿のかけら | [128278](https://freesound.org/people/rebeat/sounds/128278/) rebeat |
| 割れる鉢 | [186363](https://freesound.org/people/ragamuffin/sounds/186363/) ragamuffin |
| 受話器 | [218083](https://freesound.org/people/deraj/sounds/218083/) deraj |
| 口琴のばね | [518645](https://freesound.org/people/C-V/sounds/518645/) C-V |
| 古い車の警笛 | [572226](https://freesound.org/people/SieuAmThanh/sounds/572226/) SieuAmThanh |
| 回って倒れる皿 | [382652](https://freesound.org/people/bbrocer/sounds/382652/) bbrocer |
| 回る金だらい | [405763](https://freesound.org/people/Anthousai/sounds/405763/) Anthousai、[405765](https://freesound.org/people/Anthousai/sounds/405765/) Anthousai |
| 小銭 | [151842](https://freesound.org/people/asakuramichiru/sounds/151842/) asakuramichiru |
| 小銭 (さい銭) | [364848](https://freesound.org/people/RutgerMuller/sounds/364848/) RutgerMuller |
| 川 | [346139](https://freesound.org/people/Fra90hc/sounds/346139/) Fra90hc、[460234](https://freesound.org/people/PaulOcone/sounds/460234/) PaulOcone |
| 店の引き戸 | [189664](https://freesound.org/people/sangtao/sounds/189664/) sangtao |
| 木のきしみ | [590154](https://freesound.org/people/Greg_Surr/sounds/590154/) Greg_Surr、[590155](https://freesound.org/people/Greg_Surr/sounds/590155/) Greg_Surr |
| 木の小さな塊 (せいろの縁) | [475272](https://freesound.org/people/Sheyvan/sounds/475272/) Sheyvan |
| 木の小箱 (せいろの芯) | [475193](https://freesound.org/people/Sheyvan/sounds/475193/) Sheyvan |
| 木の橋の地の音 | [243762](https://freesound.org/people/Bruno_Garcez/sounds/243762/) Bruno_Garcez |
| 木の橋の板 | [455066](https://freesound.org/people/audioninja001/sounds/455066/) audioninja001 |
| 木箱がこわれる | [241601](https://freesound.org/people/Kreastricon62/sounds/241601/) Kreastricon62 |
| 木箱に当たる | [580843](https://freesound.org/people/Avreliy/sounds/580843/) Avreliy |
| 木箱・樽がこわれる | [66769](https://freesound.org/people/kevinkace/sounds/66769/) kevinkace |
| 樽 | [520140](https://freesound.org/people/cwmcnutt/sounds/520140/) cwmcnutt |
| 樽・電車の台車 | [520144](https://freesound.org/people/cwmcnutt/sounds/520144/) cwmcnutt |
| 湯気 | [234782](https://freesound.org/people/wubitog/sounds/234782/) wubitog |
| 濡れた路面 | [174820](https://freesound.org/people/goose278/sounds/174820/) goose278 |
| 瀬戸物が軽く当たる | [378923](https://freesound.org/people/13FPanska_Cerny_Jan/sounds/378923/) 13FPanska_Cerny_Jan |
| 瀬戸物の雪崩の流れ | [127200](https://freesound.org/people/DNABeast/sounds/127200/) DNABeast、[128263](https://freesound.org/people/rebeat/sounds/128263/) rebeat |
| 猫 | [64005](https://freesound.org/people/Department64/sounds/64005/) Department64 |
| 猫 (不安)・悲鳴の上の声 | [577879](https://freesound.org/people/unfa/sounds/577879/) unfa |
| 猫がのどを鳴らす | [473694](https://freesound.org/people/Joao_Janz/sounds/473694/) Joao_Janz |
| 猫の悲鳴 | [49784](https://freesound.org/people/urmumsacow/sounds/49784/) urmumsacow |
| 石だたみの雨 | [369493](https://freesound.org/people/blewis20/sounds/369493/) blewis20 |
| 突風 | [438869](https://freesound.org/people/craigsmith/sounds/438869/) craigsmith、[565140](https://freesound.org/people/SamsterBirdies/sounds/565140/) SamsterBirdies |
| 筆 | [415518](https://freesound.org/people/krokoi63/sounds/415518/) krokoi63 |
| 紙がパタン (扇) | [555109](https://freesound.org/people/wolfdoctor/sounds/555109/) wolfdoctor |
| 紙が起きる | [70760](https://freesound.org/people/kayasavas87/sounds/70760/) kayasavas87 |
| 紙芝居を抜き終わる所 | [82378](https://freesound.org/people/gynation/sounds/82378/) gynation |
| 紙芝居を抜く | [147286](https://freesound.org/people/Frank1100/sounds/147286/) Frank1100 |
| 自転車のチェーン | [614037](https://freesound.org/people/clothespeg/sounds/614037/) clothespeg |
| 自転車のブレーキ | [574120](https://freesound.org/people/Chilsville/sounds/574120/) Chilsville |
| 自転車のベル | [323122](https://freesound.org/people/geraldfiebig/sounds/323122/) geraldfiebig |
| 自転車の走る音 | [218301](https://freesound.org/people/SpliceSound/sounds/218301/) SpliceSound |
| 路面電車 | [159156](https://freesound.org/people/Heigh-hoo/sounds/159156/) Heigh-hoo、[250298](https://freesound.org/people/brumbar/sounds/250298/) brumbar |
| 路面電車の鐘 | [479980](https://freesound.org/people/craigsmith/sounds/479980/) craigsmith |
| 通りの雨 | [470483](https://freesound.org/people/Biavone/sounds/470483/) Biavone |
| 遠雷 | [236996](https://freesound.org/people/supercell10/sounds/236996/) supercell10、[581123](https://freesound.org/people/Fission9/sounds/581123/) Fission9 |
| 金物屋 | [27366](https://freesound.org/people/gallagho/sounds/27366/) gallagho |
| 除夜の鐘 (日本の梵鐘) | [397352](https://freesound.org/people/Vurca/sounds/397352/) Vurca |
| 雪を踏む | [420549](https://freesound.org/people/MarcMatthewsMusic/sounds/420549/) MarcMatthewsMusic |
| 黒電話の 2 つの鐘 | [616849](https://freesound.org/people/TRP/sounds/616849/) TRP |
| 黒電話を取る | [616840](https://freesound.org/people/TRP/sounds/616840/) TRP |
| 黒電話を置く | [556491](https://freesound.org/people/cookies+policy/sounds/556491/) cookies+policy |

</details>

## 確かめたこと

- **遊んでいるときの鳴り方**: `tools/shot/listen.ts` で、のれん → 題 → 走行 → 転倒 → 電話、電車、結びを、実時間で録った。全体で −15.6〜−15.2 LUFS、山 −4.9〜−4.6 dBTP。声が出ているあいだは曲と効果音が下がり、順番どおりに、重ならずに鳴る
- **数**(`check.py`、AAC を復号した波形): 85 個の位置のずれ 0 標本、3 本の拍のずれ 0、直流なし、輪と曲の継ぎ目に段差なし。打つ音は 5 ms 以内に立ち上がる(布・風・猫のように、ふくらむ音は除く)
- **ブラウザー**: Chrome 159・WebKit 27.2・Firefox 162 で復号し、44.1 kHz と 48 kHz のどちらでも位置のずれ 0
- **何の音に聞こえるか**: 音と言葉を結びつける AI(CLAP)に 58 とおりの説明から選ばせ、48 個が 3 位までに入った。残りの 10 個は、ほとんどが仲間どうし(皿と皿、鐘と鐘)の取りちがえ
- **人混み**: 音声認識に日本語・英語・スペイン語でかけ、意味のある言葉が出ないことを見た

まだ確かめていないこと:

- 人の耳では、一度も聞いていない
- Firefox と、スマートフォンの実機のスピーカー
- Freesound の許諾の印は写しの側の記録で、本家の頁では見直していない

仮の曲の弱い所: Suno に title を聞かせると、節の覚えやすさ 3/10、楽器の本物らしさ 2/10 だった。節は、はじめの案が Suno の「すでにある録音と同じ」という判定で断られたので作り直し、作り直した節は通った。ほかの曲と似ていないかを調べたのは、この判定だけ。

## 効果音の一覧

大きさは LUFS、山は dBTP。`python -I tools/audio/check.py --md` で、1 個ずつの表が出る。

| id | 秒 | 大きさ | 山 | id | 秒 | 大きさ | 山 |
|---|---|---|---|---|---|---|---|
| `door` | 0.90 | −15.1 | −2.8 | `crash_s` | 1.40 | −11.2 | −2.3 |
| `noren` | 0.60 | −20.0 | −7.8 | `crash_m` | 2.20 | −11.6 | −2.4 |
| `tap` | 0.40 | −14.3 | −2.3 | `crash_l` | 3.20 | −11.4 | −2.5 |
| `paper1`〜`3` | 0.22 〜 0.26 | −17.4 〜 −17.1 | −2.3 | `spin` | 2.00 | −14.3 | −2.5 |
| `unfold` | 0.95 | −16.2 | −2.7 | `plop` | 0.36 | −15.1 | −2.6 |
| `slide` | 0.42 | −20.6 | −10.5 | `crow` | 0.95 | −15.0 | −6.4 |
| `write` | 1.15 | −23.1 | −8.5 | `slurp` | 0.62 | −16.1 | −5.1 |
| `ring` | 1.25 | −13.0 | −5.7 | `coin` | 0.60 | −17.6 | −2.3 |
| `pickup` | 0.42 | −17.4 | −2.4 | `wind` | 2.00 | −18.4 | −6.7 |
| `hang` | 0.85 | −16.1 | −4.1 | `river` | 4.00 輪 | −24.2 | −10.5 |
| `bell` | 0.85 | −14.0 | −6.4 | `rain` | 4.00 輪 | −22.8 | −10.9 |
| `roll` | 2.00 輪 | −25.7 | −10.2 | `tram` | 3.00 輪 | −13.2 | −2.5 |
| `wet` | 2.00 輪 | −24.6 | −13.8 | `tram_bell` | 1.00 | −16.0 | −9.4 |
| `snow` | 2.00 輪 | −21.7 | −8.0 | `horn` | 0.80 | −14.5 | −6.3 |
| `wood` | 2.00 輪 | −18.8 | −2.6 | `bell_temple` | 6.00 | −12.5 | −2.5 |
| `brake` | 0.46 | −15.0 | −2.6 | `clap_wood` | 1.90 | −22.0 | −10.0 |
| `stack1`〜`12` | 0.30 | −18.1 〜 −16.9 | −2.3 | `steam` | 1.20 | −24.1 | −14.3 |
| `serve1`〜`10` | 0.28 | −18.5 〜 −17.4 | −2.6 | `crowd_loop` | 4.00 輪 | −23.6 | −13.0 |
| `rattle` | 1.50 輪 | −17.0 | −2.5 | `thunder_far` | 3.60 | −14.9 | −4.2 |
| `creak1`〜`3` | 0.36 〜 0.54 | −20.1 | −4.1 | `meow1`〜`3` | 0.46 〜 1.00 | −16.5 〜 −12.5 | −6.7 |
| `slow` | 0.55 | −15.0 | −3.2 | `purr` | 1.50 | −17.8 | −6.6 |
| `release` | 0.32 | −16.3 | −4.7 | `st.go` | 0.70 | −13.7 | −2.4 |
| `roll_drum` | 1.60 輪 | −14.7 | −2.5 | `st.save` | 0.90 | −12.5 | −2.6 |
| `hit_wood` | 0.55 | −12.5 | −2.4 | `st.deliver` | 1.60 | −13.1 | −2.6 |
| `hit_barrel` | 0.70 | −11.6 | −2.6 | `st.short` | 1.20 | −14.5 | −2.7 |
| `hit_metal` | 0.80 | −12.4 | −2.3 | `st.best` | 2.00 | −12.1 | −2.3 |
| `hit_soft` | 0.55 | −13.5 | −4.5 | `st.curtain` | 2.00 | −15.1 | −3.5 |
| `drop1`〜`4` | 0.55 〜 0.95 | −13.9 〜 −13.6 | −2.6 | `st.fail` | 1.60 | −14.0 | −2.6 |
