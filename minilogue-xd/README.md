# minilogue xd パネルエディター

KORG minilogue xd の音色を、実機に近い並びのパネルで読み込み・編集・保存する Web MIDI のページです。PC の Chrome / Edge で使います。個人制作で、KORG の公式ツールではありません。

▶ 開く: https://horiyuto.github.io/minilogue-xd/ （実機がなくても、デモの音色で画面を試せます。`?demo` を付けると仮想の minilogue xd につながります: ● → 🔍 → 接続）

▶ ローカルで開く: リポジトリの一番上で `python -m http.server 8000` を実行し、http://localhost:8000/minilogue-xd/ を開きます。

## できること

| 記号 | 内容 |
|---|---|
| ● | 接続。チャンネルは Search Device で自動検出。USB のほか MIDI 端子（MIDI インターフェース経由）も可 |
| ⇣ ⇡ ⇄ | 本体の編集中の音を読む・送る・操作をそのまま送る（CC / NRPN。CC の無い項目は SysEx で編集中の音へ） |
| 💾 | 本体の番号に保存。控え → 確認 → 書き込み → 読み返しで照合。違えば元に戻す |
| 📂 ⤓ | .syx / .mnlgxdprog / .mnlgxdlib / .mnlgxdpreset を開く、.syx / .mnlgxdprog / .mnlgxdlib に書き出す |
| ↶ ↷ Δ | 元に戻す・やり直す・読込時からの変更一覧（1項目ずつ戻せる） |
| ▤ | 全500音のバックアップとライブラリ（ブラウザ内に保存） |
| ◐ | A/B モーフ（つまみは連続、スイッチは中央で切り替え） |
| 〰 | 音色まね。WAV / MP3 の単音から VCO・MIXER・FILTER・EG・AMP EG を推定（目安）。実機で鳴らして録音し補正もできる |

本体のつまみ・レバー・Program Change は画面に反映し、画面の操作は本体に反映します。鍵盤（37鍵）とジョイスティックは接続中に本体を鳴らします。押した時のノート番号を覚えて離すので、押鍵中に OCTAVE や音色が変わっても音は残りません。離鍵・切断・画面の切り替えでは、自分の鳴らした音とスティックを戻します。

## パネルの絵

位置は Owner's Manual p.5 の前面パネル図、色と質感は KORG 公式の真上写真を参考に、SVG と CSS で描いています。写真や製品画像は埋め込まず、KORG のロゴ（文字ロゴを含む）も入れていません。ロゴの位置は空白です。OLED にはオシロスコープの代わりに音色番号と名前を出します。

## 安全

- ⇡ ⇄ が変えるのは本体の「編集中の音」だけです。保存済みの音は 💾 で確認したときだけ書き換えます。
- Global 設定（SysEx `51`）は送りません。シーケンスのデータは読み書きとも、そのまま保ちます（編集しません）。

## 仕様の出典と読み方

出典: KORG「minilogue xd MIDI Implementation」Revision 1.01（[KORG ダウンロード](https://www.korg.com/us/support/download/manual/0/811/4440/)、2020.03.10 公開の TXT）と Owner's Manual（[製品ダウンロード](https://www.korg.com/us/support/download/product/0/811/)）。

文書のあいまいな点は、KORG 純正の工場出荷プログラム500音（Sound Librarian 同梱）で確かめました。このデータはリポジトリに含めていません。

| 文書の記載 | 実際（工場データで確認） |
|---|---|
| 10bit 値は H / L の順 | 下位バイトが先（リトルエンディアン） |
| SYNC / RING は 0 = ON | 1 = ON |
| プログラム番号は 8bit | 9bit（000〜499） |
| 7bit 変換「384→336 bytes」 | 1024 → 1171 bytes（TABLE 2 が正しい） |
| シーケンスの先頭 `SQ` | 工場データは旧形式 `SEQD`。本体は `SQ` + `FF FF` に直すので、照合前にそろえる |

ほかの読み方: VOICE MODE TYPE は保存値 1 = ARP〜4 = POLY、0 = ARP LATCH。Program Level は保存値 12〜132（102 = 0 dB）で NRPN は保存値 − 12。マイクロチューニングのユーザースケールは保存値 128〜139 = NRPN 112〜123。

## 実機で未確認

実機ではまだ確かめていません。仮想の本体（`mock-device.js`）でだけ確かめています。

- 実機との読み込み・送信・💾 保存と読み返し・MIDI 端子経由の接続
- VCO OCTAVE の LED の順（上 = 2'）と、鍵盤の基準音（OCTAVE 0 で一番左が C3 = 48）
- NRPN の MSB（文書は「--」。0 で送ります）
- CHORD の種類の数（取扱説明書は Mono を含む15、MIDI Implementation は14。14 を使用）
- 本体から作った「プログラムだけ」の .mnlgxdlib が KORG Sound Librarian で開けるか
- 音色まねの EG の時間とカットオフ周波数の曲線（仕様に無いので目安）

## 仕様上できないこと

- MASTER（音量）は本体だけのつまみで、MIDI では変えられません。
- 音色まねは、マルチエンジンとエフェクトを推定しません。
- TEMPO と 16 ボタンはシーケンスの表示だけです。

## AI から操作（ローカルだけ）

`tools/synth-bridge` を起動して `?ai` 付きで開くと、AI が名前付きのパラメーターで音色を作る・変える・戻すことができます。保存はできません。使い方は [tools/synth-bridge/README.md](../tools/synth-bridge/README.md) にあります。

## 開発

外部ライブラリ・外部通信なしの静的ページです。

```
node --test "minilogue-xd/tests/*.test.js"
node minilogue-xd/tests/e2e.mjs
```

- `tests/core.test.js`・`tests/mock.test.js`: 7bit 変換、ダンプ、CC / NRPN、ライブラリファイル、仮想の本体。`XD_FACTORY_DIR=<Prog_NNN.prog_bin のあるフォルダ>` を付けると工場データ500音の往復も確かめます。
- `tests/e2e.mjs`: ヘッドレスの Chrome / Edge で、接続・つまみ・レバー・鍵盤・保存・ライブラリ・ファイル・モーフ・音色まね・スマホ幅を確かめます（`minesweeper/tests/cdp.mjs` を使用）。スクリーンショットは `ARTIFACTS_DIR` に保存します。
