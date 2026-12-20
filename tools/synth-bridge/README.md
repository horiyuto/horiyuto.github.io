# synth-bridge（AI から音色を作るローカルの橋渡し・実験版）

Copilot などの AI が、開いている PRO-800 / minilogue xd のエディターに名前付きのパラメーターを渡して、音色を作る・少し変える・元に戻すための道具です。自分の PC の中だけで動きます。公開ページ（GitHub Pages）からは AI とつながらず、何も起動しません。

- 個人制作の実験版です。Behringer・KORG の公式ツールではなく、関係もありません
- 動作確認は、ヘッドレスの Chrome と仮想の本体（下の「テスト」）だけです。実機では確かめていません（末尾の「実機で未確認」）
- 必要なもの: Node.js 22 以上（追加のパッケージなし）、Web MIDI が使える Chrome か Edge、このリポジトリ一式（`git clone https://github.com/horiyuto/horiyuto.github.io`）。Windows で作っています（ほかの OS は未確認）
- できた音を Ableton Live で実機から録るときは [hwrec](../hwrec/README.md) へ

## 起動

```
node tools/synth-bridge/synth.mjs serve
```

表示された URL を PC の Chrome / Edge で開きます（`?ai` を付けたときだけ AI とつながります）。

- PRO-800: http://127.0.0.1:8777/pro800/?ai
- minilogue xd: http://127.0.0.1:8777/minilogue-xd/?ai（`&demo` で仮想の本体）

止めるときは Ctrl+C を押します。ポートを変えるときは `--port 8778` を付けます（CLI 側は `--bridge 8778` か環境変数 `SYNTH_BRIDGE_PORT`）。

## 操作（別のターミナルやチャットから）

機種は `pro800` / `xd` と書けます。

| 命令 | 内容 |
|---|---|
| `status [--brief]` | 開いているエディター・接続先（出力ポート名、ch は 1 始まり）・解放の状態・AI の最後の操作 |
| `describe xd [--brief]` | パラメーターの名前・範囲・選択肢・今の値（読込時から変わったものは `←元の値`） |
| `apply xd --set cutoff=600 --set vco1Wave=SAW` | 今の音を少し変える（画面だけ） |
| `apply --file tools/synth-bridge/examples/xd-warm-pad.json` | ファイルの値で新しく作る（`"mode":"new"`。初期値＋指定した値） |
| `apply … --send --port "出力ポート名" --ch 1` | 画面と同時に、本体の編集中の音へ送る（保存はしない） |
| `apply xd --send --port "出力ポート名" --ch 1` | 値なし：画面の音をそのまま送る |
| `undo xd [--force] [--screen]` | AI の操作を1つ戻す。送っていた場合は本体も送る前の音へ戻す（下記） |
| `release [xd]` | MIDI ポートを離す（Ableton Live に渡すため） |
| `take xd --port "出力ポート名" --ch 1 [--in "入力ポート名"]` | もう一度つなぐ（画面はそのまま） |

`node tools/synth-bridge/synth.mjs <命令> …` の形で実行します。結果は JSON で返り、失敗すると終了コード 1 になります。

値の書き方:

- PRO-800: パネルの目盛りの数値です。0〜10 で、FINE・ENVELOPE AMOUNT・POLY FIL ENV は −5〜+5。0.1 刻み。スイッチは `ON` / `OFF` など。
- minilogue xd: 本体の内部値です。多くは 0〜1023 で、PITCH・EG INT・LFO INT は 512 が中央。スイッチは `SAW`・`8'`・`CHORUS` など、パネルの表記。
- 名前（`--name`）: xd は 12 文字まで。PRO-800 は画面とライブラリでの呼び名だけで、本体には送りません。

## 送信の成否と元に戻す

- 送信が成功になるのは、最後まで送れて、xd では読み返しが全項目一致し、シーケンスも変わっていないときだけです。どれかが外れると、CLI は `ok:false`（終了コード 1）、画面は `✗`、`status` は `ai.last.sent.ok:false` と理由（`error`）を示します。画面の変更は残るので、`undo` で戻せます。
- PRO-800 は本体から編集中の音を読み返せません。送れたら成功ですが `verified:null`・`check:"未照合…"` と出ます。
- `undo` は、本体を「送る直前に本体にあった音」へ戻します。画面だけで作った未送信の音を、元の音とはみなしません。
  - xd: 送る直前に読んだ音へ戻し、読み返して確かめます。
  - PRO-800: このページが前に送った音で、その後に本体へ何も届いていない（つまみ・音色切替・ほかの送信がない）ときだけ、その音を送り直します。分からないときは本体へは何も送らず、`device.restored:false`（画面のみ）と答えます。
  - 各操作の `undo` 欄に、戻せる範囲（`画面と本体` / `画面のみ（送る前の本体の音が不明）` / `画面`）が出ます。

## Ableton Live との受け渡し（Windows）

Chrome / Edge は、Windows では MIDI を使ったページを閉じるか読み直すまで、ポートを離しません（`close()` だけでは離さない仕様）。そこで `release` は、ポートを閉じたあと画面と AI の履歴を保ったままページを読み直します。

1. `apply … --send …` で音を本体に送る（画面だけで作った音は `apply xd --send --port … --ch …` でそのまま送る）
2. `release` → `status` に `hwrec` が出たら、Live でそのポートを使う
3. 戻すときは Live 側でポートを外してから `take … --port … --ch …`

`hwrec` は録音側（Live）への引き渡し情報で、`synth`・`midi_out`・`midi_channel` の 3 項目だけです（録音側はほかの項目があると受け付けません）。出力名はポートの実名、ch は 1 始まりです。

```
"hwrec": { "synth": "minilogue xd", "midi_out": "minilogue xd SOUND", "midi_channel": 4 }
"hwrec": { "synth": "PRO-800", "midi_out": "PRO 800", "midi_channel": 2 }
```

照合の結果は `hwrec` の外、`ai.last.sent` に出ます（xd は `verified:true`・`sequenceKept:true`、PRO-800 は `verified:null`・`check:"未照合…"`）。`status --brief` では `● hwrec … ✓` / `● hwrec … 未照合`。

録音側（[hwrec](../hwrec/README.md)）の例: `python hwrec.py make-spec --hwrec status.json --page 0 --base examples\pro800_4bar.json --out spec.json`（`status.json` は `synth.mjs status pro800` の出力。機種を指定すると `pages[0]` がその機種です）。

出るのは、次をすべて満たすときだけです。満たさないときは `hwrecBlocked` に理由が出ます（`status --brief` では `○`）。

- 最後の AI の操作が送信で、成功している（xd は照合とシーケンス保持も成功）
- その後に取り消し・接続し直し・画面の変更がない
- その送信と同じ出力・ch を `release` で離し、このページが MIDI を開いていない
- デモの本体ではない

ブリッジは録音も Live の操作もしません。

ほかのタブで MIDI を使っていると、ブラウザはポートを離しません。そのタブも閉じるか、`?ai` で開いて `release` してください。

## 安全

- AI に渡しているのは上の 6 つの命令だけです。保存（本体の番号への書き込み）、生の MIDI、任意のコードは受け付けません。
- 値はすべてエディター側の表で確かめ、1つでも合わなければ何も変えずに断ります（名前・範囲・刻み・選択肢・機種・送り先のポート名と ch）。
- `--send` を付けない限り、⇄（送信オン）でも画面だけを変えます。送るのは指定した出力と ch が今の接続と一致するときだけで、行き先は本体の編集中の音です。
- minilogue xd は SysEx で編集中の音を読み、パラメーターと名前だけを差し替えて書き戻し、読み返して照合します。シーケンスとアルペジオの設定（156 バイト目以降）は変えません。PRO-800 は CC で送ります（読み返せないため照合はしません）。
- 受け付けるのは 127.0.0.1 からだけです。命令には一時フォルダのトークン（`%TEMP%\synth-bridge-8777.json`）が要り、ブラウザからは送れません。

## 作例

hwrec の例（Am–F–C–G の 4 小節）に合わせた音です。

- `examples/pro800-arp-pluck.json`: 8分のアルペジオ向けの短いプラック
- `examples/xd-warm-pad.json`: 3声のパッド（POLY、2つの SAW、コーラスとホール）

## テスト

```
node tools/synth-bridge/tests/e2e.mjs
```

ヘッドレスの Chrome / Edge で、仮想の minilogue xd（`minilogue-xd/mock-device.js`）と、テスト内の仮想の PRO-800 を相手に、全命令と断る場合、送信失敗、元に戻す、`hwrec` を確かめます。実機は使いません。環境変数 `HWREC_OUT=フォルダ` を付けると、作例 2 つを「画面だけ → そのまま送信 → 解放 → 読み直し → status」で流した `status` の出力（`status-pro800.json`・`status-xd.json`）と手順の記録（`run-log.json`）を書き出します。

## 実機で未確認

- 実機への送信と読み返し（xd の SysEx 書き戻し、PRO-800 の CC 受信）
- Windows で `release` のあと Live がポートを開けること、Live を外したあとの `take`
- xd の読み返しで、本体が値を丸めて照合に差が出ないか
- 実機のポート名（`hwrec.midi_out` はブラウザが見せる名前そのまま）
