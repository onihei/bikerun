# BIKE RUN

タイミングよく画面をタップするだけの、ハイパーカジュアル3D自転車ランナー。スマホWebがメインターゲット（PCのマウス/キーボードにも対応）。

## 遊び方

- 自転車は自動で前進する。**タップでジャンプ**（PC: クリック / Space / ↑ / Enter）
- 障害物と穴を飛び越える。路面に光る帯が出るので、**帯の上でタップすると PERFECT**（コンボで得点が増え、一瞬加速する）
- **空中でもう一度タップするとダブルジャンプ**（1ジャンプにつき1回、いつでも）。早く押すほど高く飛び、遅いと低めの追加ホップで距離が伸びる。赤い高い壁は早めのダブル、広い穴はダブルでしか越えられない
- **天井（低い屋根）の下でダブルジャンプすると頭をぶつける**。中のハードルは1回で越える
- PERFECT は「必要な種類のジャンプ」で帯から踏み切ったときだけ。種類を間違えて越えると GOOD 止まりでコンボが切れる。帯は 1回=金の1本線、2回=ピンクの2本線。操作のテキストヒントは出さない（死んで覚える）
- ジャンプ台は乗るだけで大ジャンプ。リップ直前でタップすると **BIG AIR**、空中でタップすると **バックフリップ**（回転しきる前に着地するとクラッシュ）
- 障害物すれすれで抜けると CLOSE ボーナス、放物線に沿って並ぶコインはジャンプの目印
- 500mごとにゾーンが変わり、景色・色・BGMの熱量が上がっていく

## アーキテクチャ

tuberun / nasbi / kaeru と同系統の pnpm + Turbo モノレポ。

```
packages/
  shared/  型・バリデーション・ハイスコアロジック（web/server共有）
  server/  Hono ハイスコアAPI + 静的配信（port 10500）
  web/     Vite + React + React Three Fiber + Zustand
```

- **3D**: Three.js + R3F。フラットシェーディングのローポリ表現 + 軽い Bloom/ビネット。路面・木・障害物・コイン・パーティクルはすべて InstancedMesh。自転車とライダーはプリミティブの組み合わせで、脚は2ボーンIKでペダリングする
- **ゲームロジック**: `web/src/game/` は three 非依存の純粋TSで、vitest でテスト
  - `physics.ts` 放物線・踏切可能区間・理想踏切位置
  - `patterns.ts` 障害物パターン生成（その地点の速度で必ず越えられる幅・間隔にする。ダブル用の壁・広い穴は1回ジャンプでは越えられない幅、天井は1回なら当たらずダブルなら当たる高さ）
  - `runtime.ts` 固定ステップ（120Hz）の走行・ジャンプ・判定・スコア
- **オーディオ**: 音声ファイルなし。`web/src/audio/audio-engine.ts` がSE/BGMをWeb Audioでリアルタイム合成（BGMは先読みステップシーケンサー）。AudioContext はようこそ画面の「入室」ジェスチャーで unlock
- **ニックネーム**: `susipero:nickname` を localStorage で共有（nasbi/kaeru/tuberun と同じ名前が使われる）

## 開発

```sh
pnpm install
pnpm dev        # web: http://localhost:5173 / server: http://localhost:10500
pnpm test
pnpm build
```

webのdevサーバは `/api` を localhost:10500 へプロキシする。serverを起動していなくてもランキング以外は動く。

## デプロイ

```sh
# 初回のみ: susipero でポート確認 → clone → pnpm install → nginx 設定
ssh susipero 'bash -s' < scripts/remote-setup.sh

./deploy.sh   # VITE_BASE_PATH=/bikerun/ でbuild → susipero へ scp → pm2 restart（初回はstart）
```

公開URL: https://susipero.com/bikerun/

- server のポートは 10500（`deploy.sh` の `PORT`、`scripts/add-bikerun-nginx.py` の `PORT` 環境変数、`packages/server/src/index.ts` の既定値、`packages/web/vite.config.ts` の dev プロキシ）。衝突する場合は `remote-setup.sh` が空きポートの候補を表示するので、4か所を合わせて変える
- nginx が `/bikerun/` を `~/workspace/bikerun/packages/web/dist/` から配信し、`/bikerun/api/*` を `127.0.0.1:10500` へ rewrite プロキシする（`scripts/add-bikerun-nginx.py` が /etc/nginx/nginx.conf への挿入結果を /tmp/nginx.conf.bikerun に書く。tuberun等と同じ方式）
- サーバ側 `~/workspace/bikerun` は GitHub リポジトリ（https://github.com/onihei/bikerun）の clone。server の hono 等のランタイム依存は `deploy.sh` が本番に導入する（本番に pnpm は不要。npx で実行）
- ハイスコアは `packages/server/data/highscores.json` に保存される
