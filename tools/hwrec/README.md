# hwrec 0.4.0（実機シンセ録音・実験版）

AI などが作った MIDI フレーズを Ableton Live から外部シンセ（Behringer PRO-800 / KORG minilogue xd）に送り、そのライン出力を Live の新しいクリップに録音するコマンドです。フレーズはノートだけで、CC・プログラムチェンジ・音色は送りません（音作りは [synth-bridge](../synth-bridge/README.md) とエディターで行います）。

- 個人制作の実験版です。Ableton・Behringer・KORG の公式ツールではなく、関係もありません
- 動作確認は付属の仮想 Live（`virtual_live\`）だけです。実際の Live・シンセ・オーディオインターフェースでは確かめていません。使うときは毎回、音量を下げて内容を確認してください
- 公開サイト（GitHub Pages）からは動きません。自分の PC で起動したときだけ使えます

## ファイル
- `hwrec.py`: コマンド本体（Python 3 標準ライブラリのみ）
- `AbletonHWRec\`: Live に入れる補助 Remote Script 0.3.0（127.0.0.1:9878）。モニター設定、ループ Off、録音テイクを受け持ちます
- `examples\`: 4/4・4 小節の例（PRO-800 アルペジオ、minilogue xd パッド）
- `virtual_live\`, `tests\`: 仮想 Live と端から端までのテスト（Live・シンセは不要）

## 必要なもの
- Windows 10 / 11（Live のログと接続機器の一覧を読むため）
- Ableton Live（Remote Script を使える版）
- Python 3
- ライン入力のあるオーディオインターフェースと、USB で PC につないだシンセ
- **AbletonMCP**（別途導入。ここには含みません）: Live の Set を編集する Remote Script（127.0.0.1:9877）。仮想 Live で確かめた版は [ahujasid/ableton-mcp 1.9.0（b13266a）の `AbletonMCP_Remote_Script/__init__.py`](https://github.com/ahujasid/ableton-mcp/blob/b13266a772236970ee9b8b7610cbaae58e11863f/AbletonMCP_Remote_Script/__init__.py) で、導入先は `ドキュメント\Ableton\User Library\Remote Scripts\AbletonMCP\__init__.py` です。hwrec は次の命令を使い、`get_script_info` の `capabilities` に無ければ `abletonmcp_too_old` で止まります
  - `get_target_identity` `get_track_routing` `set_track_routing` `create_midi_track` `create_audio_track` `set_track_name` `create_clip` `add_notes_to_clip` `set_clip_name` `get_clip_notes` `set_current_song_time`

## 導入
1. 作業中の Set を保存し、Live を終了
2. `AbletonHWRec` フォルダを `ドキュメント\Ableton\User Library\Remote Scripts\` にコピー
3. Live を起動し、設定 > Link, Tempo & MIDI で
   - Control Surface の空き欄に AbletonMCP と AbletonHWRec（どちらも Input / Output は None）
   - シンセの MIDI 出力ポート（例「PRO 800」「minilogue xd SOUND」）の Track を On
4. 設定 > Audio で使うオーディオインターフェースを選び、Input Config で使う入力（例 1、2 の mono と 1/2 の stereo）を有効に
5. カウントインは None
6. 使うオーディオインターフェースを環境変数に設定（Live の Audio 設定の入力デバイス名の一部。大文字小文字は区別しません）
   ```
   $env:HWREC_AUDIO_DEVICE = "USB Audio Interface"   # PowerShell の例
   ```
7. `python hwrec.py check-env` で確認（読み取りのみ。`this_live_audio` に起動中の Live がログに書いた入力デバイス、`synth_ports` に Live のログにあるポート名の候補が出ます。候補は今つながっているとは限らないので、Live の設定画面でも確かめてください）

## 配線の例
- PRO-800（モノ）: OUTPUT → IN 1。spec は `"audio_input": "1"`, `"audio_channels": "mono"`
- minilogue xd（ステレオ）: L/MONO → IN 1、R → IN 2。spec は `"1/2"`, `"stereo"`
- 入力が 2 つで 2 台をつないだままにするなら、どちらもモノ（xd は L/MONO → IN 2、`"2"`, `"mono"`）
- 聴くのはオーディオインターフェースの直接モニターで。Live 側のモニターは Off のままにします（ハウリング防止）

## 流れ
1. エディター（PC で起動したもの）で音を作り、実機の編集中の音へ一時送信して MIDI を解放します。status の `pages[i].hwrec` に `{synth, midi_out, midi_channel}` が出ます（手順は [synth-bridge](../synth-bridge/README.md)）。PRO-800 は送った音を読み返せないので、本体の音が送ったとおりかは耳で確かめてください
2. その hwrec と例から spec を作ります（Live には触れません）
3. プレビュー → 承認の順で進めます。承認のトークンはプレビューしたときの Set の状態に結びついていて、状態が変わると使えません

```
python hwrec.py make-spec --hwrec status.json --page 0 --base examples\pro800_4bar.json --out spec.json
python hwrec.py plan  spec.json                          # Set の変更内容（変更なし）
python hwrec.py setup spec.json --approve setup-…        # トラックとフレーズを用意（音なし）
python hwrec.py record spec.json --slot 1                # 入力確認の文を表示（再生なし）
python hwrec.py record spec.json --slot 1 --input-confirmed "確認文"                   # 録音の内容とトークン（再生なし）
python hwrec.py record spec.json --slot 1 --input-confirmed "確認文" --approve rec-…   # 再生して録音（音が出る）
python hwrec.py status / abort                           # テイクの状態 / 中止
```

- `--hwrec` は status 全体（`--page` は 0 始まり）か、3 項目だけの JSON（`-` で標準入力）。hwrec がない（未送信・未解放の）ページや、3 項目以外を含むものは止めます
- `--base` から音符・小節数・入力・`name` を取ります。配線が違うときは `--audio-input 2 --audio-channels mono` のように上書き
- エディターが MIDI ポートを開いたままだと Live から送れないことがあります（Windows では 1 つのポートを 2 つのアプリで同時に開けないことがあるため）。録音の前にエディターを閉じるか、ポートを解放してください。シンセ本体でプログラムを切り替えると、一時送信した音は消えます

**入力の確認**: Live の API では Ext. In がどの機器かを判定できないため、録音には毎回人の確認が必要です。プレビューが「Live の Audio 設定の入力デバイスが「…」で、PRO-800 の出力がその IN 1 につながっていますか」と確認文（例 `USB Audio Interface IN 1 = PRO-800 #3f9a1c2e`）を示します。`#` 以降は Live を起動するたびに変わるので、前回の確認は使えません。あわせて、起動中の Live がログに書いた入力デバイスが `HWREC_AUDIO_DEVICE` と違えば、確認があっても録音しません（以前の起動の記録は根拠にしません）。AI に頼むときも、確認文への返事と録音の承認は自分で行ってください。

**spec の項目**: `synth`（"PRO-800" か "minilogue xd"）、`midi_out`（Live に出るポート名そのまま）、`midi_channel`（1〜16）、`audio_input`（"1"、"2"、"1/2"）、`audio_channels`（"mono" か "stereo"）、`bars`、`tail_bars`（余韻、既定 1）、`time_signature`（Set と同じ）、`notes`（`pitch`、`start`・`duration` は拍、`velocity`）、`name`。MIDI インターフェース経由の DIN 接続など、ポート名にシンセ名が入らないときは `"midi_out_via_interface": true`。

**名前の扱い**
- `synth` は表記ゆれ（"PRO 800"、"PRO800"、"Behringer PRO-800"、"minilogue-xd"、"KORG minilogue xd" など）を受け付けます。"PRO-1" や "minilogue"（xd なし）は別機種として止めます
- `midi_out` は Live のポート名と完全に一致させます。エディター（Web MIDI）と Live で表記が違うとき（例: "PRO-800" と "PRO 800"）は止めて、Live 側の名前を `same_model` で示します（自動では読み替えません）
- "PRO-8000" などの別型番、"MIDIOUT2 (…)" 形式の 2 番目のポート、minilogue xd の "MIDI IN" / "MIDI OUT"（本体の MIDI 端子行き。音源は "SOUND"）は止めます
- "PRO 800" と "2- PRO 800" のように同じ機種らしいポートが複数あるときも止めます

## 安全のしくみ
- 書き込むのは「HWREC <シンセ> MIDI / AUDIO」トラックだけ。テイクごとに両方空いた新しい行を使い、上書きしません。アーム中・再生中のトラックは設定を変えません
- MIDI トラックは入力 No Input・デバイスなし（MIDI のループ防止）。オーディオはモニター Off で、録音のときだけアーム
- 録音前に Live の中で再確認: 停止中、カウントイン None、録音ボタン Off、ほかのトラックがアーム・再生・同じポートへのモニター In なし、ポートと入力が承認時と同じ、フレーズのノートが spec と同じ
- 補助スクリプトは、プレビューと同じ内容で、その後 Set が変わっていないときだけ録音を始めます
- 再生位置はほかのトラックの Arrangement クリップより後ろの小節頭に移します
- 録音の長さが足りない・始まらない・途中で止められた場合は失敗として報告します（途中までのクリップは残します）。最後に停止とアーム解除を確かめます

## 元に戻す
- Live で HWREC トラックを削除（または Ctrl+Z）
- 補助スクリプトをやめる: Control Surface を None にして `Remote Scripts\AbletonHWRec` を削除

## テスト
```
python -B -m unittest tests.test_e2e -v
```
Live・シンセは不要ですが、導入した AbletonMCP の `__init__.py`（上の 1.9.0 で確認）を読み込んで仮想 Live で動かします。既定の場所（`ドキュメント\Ableton\User Library\Remote Scripts\AbletonMCP\`）にないときは環境変数 `HWREC_ABLETONMCP_SCRIPT` でファイルを指定してください。
