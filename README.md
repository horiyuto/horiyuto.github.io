# horiyuto.github.io
horiyuto の制作物まとめ（ゲーム・音楽・学習。どれもブラウザですぐ見られます）

- トップ: https://horiyuto.github.io/
- ゲームコレクション（友だちへのシェア用）: https://horiyuto.github.io/games/
- レコード棚（ゲームのBGMをその場で聴ける）: https://horiyuto.github.io/music/
- PRO-800 パネルエディタ: https://horiyuto.github.io/pro800/
- minilogue xd パネルエディタ: https://horiyuto.github.io/minilogue-xd/

レコード棚には [music/tracks.js](music/tracks.js) の `tracks` に曲を追加します。`id`（共有リンク用）、`title`（正式名がなければ代わりに `description` で用途を説明）、`src`（公開音源のURL）、`duration`（秒）、`game`（ゲームID）または `album`（作品名）を指定します。制作経緯を確認できた曲にだけ `made: 'self'`（自作）または `made: 'ai'`（AIと制作）を付け、未確認のゲーム曲は指定せず「ゲームBGM」に並べます。

## シンセのエディター（個人制作）
Behringer PRO-800 と KORG minilogue xd 用です。各社の公式ツールではありません。実機がなくても、デモの音色で画面を試せます。実機とつなぐときは、PC の Chrome / Edge（Web MIDI）を使います。使い方は各ページの「使い方」（xd は「？」）、詳しくは [minilogue-xd/README.md](minilogue-xd/README.md)。

自分の PC で起動して使う実験版（公開サイトからは動きません）:
- [tools/synth-bridge](tools/synth-bridge/README.md): AI（Copilot など）からエディターの音色を作る・変える・戻す
- [tools/hwrec](tools/hwrec/README.md): 作った音で実機を Ableton Live から鳴らし、録音する

どちらも仮想の機器でだけ動作を確かめています。実機と実際の Live では未確認です。PRO-800 は送った音を本体から読み返せないため、送信結果は照合できません。
