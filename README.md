# いま出ました

昭和三十三年、大晦日。肩にせいろを積み上げ、片手運転で町を抜けて、年越しそばを五軒へ届ける。指 1 本の自転車ゲーム。スマホの Web が主な相手(PC のマウスとキーボードでも遊べる)。

公開 URL: https://susipero.com/bikerun/

- 企画と、参考にした本物の資料: [docs/design.md](docs/design.md)
- 手触りの数値と、確かめ方: [docs/feel.md](docs/feel.md)
- 絵・声・曲の作り方と許諾: [docs/assets.md](docs/assets.md) / [docs/voice.md](docs/voice.md) / [docs/audio.md](docs/audio.md)

## 遊び方

- 指を左右になぞるだけ(PC は ドラッグ / ← → / A D)
- 注文の 3 分の 2 あまりは、女将が道ばたから投げてよこす。断れない。残りは、道ばたの札「+1」「+2」「+5」のそばまで寄って、自分で取りにいく
- 点は「評判」1 本。(届けた枚数 + おまけ + 腕前) × 倍。倍は、落とさず**注文に届いた** 1 軒ごとに 1 つ上がる。17・25・28・33・38 枚まで積んだ「大盛り」なら、その軒だけ、もう 1 つ付く。積むほどもうかり、積むほど危ない
- 塔が傾いたら、**傾いたほうへ寄せる**。限りを越えかけると、まわりの時間だけがゆっくりになる。危なくなってから寄せてばかりいると、せいろがずれて、だんだん待ってくれなくなる。寄せ方は町ごとにちがう(坂は大きく、雨は小さくこらえる、参道は返ってくる塔をもう一度)
- 落とすと、評判は残り、倍が ×1 に戻る。走り直すのは、落とした町から。客から電話が来るので「いま出ました!」と答える。次の 1 回で注文を届ければ、失った倍の半分が戻る
- 一度も落とさずに五軒を回ると「二周めへ ×6 から」。同じ町が、雪の夜や初日の出に替わり、町ごとの寄せ方も入れかわる。周ごとに速く、塔は待ってくれなくなる。二周めからは、同じ町で 2 度つづけて落とすと店じまい
- 一度でも届けたことのある人には、日替わりの「きょうのお題」が 1 つ(大風の日、おすそわけの日、人出の日、大急ぎの日、ご祝儀の日)。題の画面に、前の晩の自分の評判も出る
- 町ごとに、指のすることがちがう。止まった物をよける / 吹き返す川風を渡る / S 字と転がる樽 / 歩く人と電車 / 人の流れを縫い、除夜の鐘が鳴るたびに枝から落ちる雪をよける。目の前を渡る犬や子ども、樽にも注意
- 五軒の注文は合わせて 108 枚。コースと番付は日替わり。「大盛り」と「無傷」の判は、判取帳(10 個)にたまっていく

## 作り

pnpm + Turbo のモノレポ。

```
packages/
  shared/  型・名前の検査・番付の並べ方(web と server で共有)
  server/  Hono。番付の API と静的配信(port 10500)
  web/     Vite + Three.js。UI は素の DOM
    src/core/   走りの計算。描画も音も知らない。固定刻み 1/120 秒、種と指が同じなら結果も同じ
    src/bot/    人のまねをする遊び手。見てから動くまでの遅れ、指のずれ、欲の深さを持つ
    src/gfx/    紙の町。シェーダはすべて自作
    src/app/    場面の流れ、指の読み取り、音の割り当て
    src/audio/  再生のしくみ
    src/ui/     のれん、題、電話、伝票、結び
    media/      配信する絵・音・書体。組み立てると assets/ に入る(public/ に置かない。理由は docs/assets.md)
    tools/      絵・声・曲を作る道具、撮影、ボットでの計測
```

数値はすべて `src/core/tuning.ts` にある。音はのれんをくぐるタップで解錠する。名前は `susipero:nickname` を localStorage で共有する(nasbi / kaeru / tuberun と同じ)。

## 曲は、まだ仮

いま鳴っているのは、手元で作った仮の曲。本番の 7 曲は Suno で作って選び終えてあり、ダウンロードの枠が戻ったら `packages/web/tools/audio/swap.py` で差し替える。手順は [docs/audio.md](docs/audio.md)。

## 声の表示の義務

声は Drama-3-Japanese(Fish Audio Community License)で作った。**Built with Fish Audio**。この表示は、遊びの中(題と結び)と、ここから外せない。商用で使えるのは、年商 50 万ドル未満のあいだだけ。くわしくは [docs/voice.md](docs/voice.md)。

## 開発

```sh
pnpm install
pnpm dev        # web: http://localhost:5173 / server: http://localhost:10500
pnpm test
pnpm build
```

web の dev サーバーは `/api` を localhost:10500 へ渡す。server が無くても、番付のほかは動く。

ボットに遊ばせて、むずかしさを測る(画面なし。数秒で終わる):

```sh
cd packages/web
npx tsx tools/play/run.ts 24 novice normal good
TUNE='WIND.river=0.3,TOWER.a1=0.02' npx tsx tools/play/run.ts 24 normal   # 数値を差し替えて比べる
```

URL の印: `?leg=0..4` その区間から / `?seed=101` コースの種(練習。番付へは送らない) / `?bot=good` ボットに運転させる / `?debug` `window.__game` を出す。

## デプロイ

```sh
# 初回のみ: susipero でポート確認 → clone → pnpm install → nginx 設定
ssh susipero 'bash -s' < scripts/remote-setup.sh

./deploy.sh   # VITE_BASE_PATH=/bikerun/ で build → susipero へ scp → pm2 restart(初回は start)
```

- server のポートは 10500(`deploy.sh` の `PORT`、`scripts/add-bikerun-nginx.py` の `PORT` 環境変数、`packages/server/src/index.ts` の既定値、`packages/web/vite.config.ts` の dev プロキシ)。ぶつかるときは `remote-setup.sh` が空きポートの候補を出すので、4 か所を合わせて変える
- nginx が `/bikerun/` を `~/workspace/bikerun/packages/web/dist/` から配信し、`/bikerun/api/*` を `127.0.0.1:10500` へ渡す(`scripts/add-bikerun-nginx.py` が /etc/nginx/nginx.conf への挿入結果を /tmp/nginx.conf.bikerun に書く)
- サーバー側の `~/workspace/bikerun` は GitHub リポジトリ(https://github.com/onihei/bikerun)の clone。server の実行時の依存は `deploy.sh` が本番に入れる(本番に pnpm は要らない。npx で実行)
- 番付は `packages/server/data/hyouban.json`。旧作「BIKE RUN」の `highscores.json` は読まない(得点の桁が違うため。消してもよい)
