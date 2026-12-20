// レコード棚に並べる曲の一覧。曲を足すときは tracks に1件追加する。
// 制作経緯が確認できた曲だけ made: 'self' または 'ai' を指定する。未指定はゲームBGM。
// ゲーム以外の曲には game の代わりに album（作品名）を指定する。曲名が不明なら title の代わりに description を使う。
// src は再生を押したときに読み込む。長さ（秒）は音源ファイルの実測値。

export const sections = [
  { made: 'self', title: '自分で作曲した曲' },
  { made: 'ai', title: 'AIと作った曲' },
  { made: 'game', title: 'ゲームBGM' },
]

const site = 'https://horiyuto.github.io'

export const games = {
  kenpaku: { name: '斬響（ZANKYO）', url: `${site}/kenpaku/`, icon: 'katana', colors: ['#1d1033', '#ff4f8b', '#5ff2ff'] },
  'sky-ace': { name: 'SKY ACE', url: `${site}/sky-ace/`, icon: 'plane' },
  'denshoku-kaido': { name: '電飾街道', url: `${site}/denshoku-kaido/`, icon: 'truck', colors: ['#2b1240', '#ffb627', '#ff4f6d'] },
  'komorebi-match': { name: 'こもれびマッチ', url: `${site}/komorebi-match/`, icon: 'leaf', colors: ['#1f4a35', '#9be26b', '#ffe38a'] },
  'kirameki-drop': { name: 'きらめきドロップ', url: `${site}/kirameki-drop/`, icon: 'gem', colors: ['#3b1d6e', '#ff9be0', '#8cf4ff'] },
  minesweeper: { name: 'ほりほりスイーパー', url: `${site}/minesweeper/`, icon: 'bomb', colors: ['#2f5d2e', '#2a2238', '#ffd166'] },
  'starling-monsters': { name: '星灯りモンスターズ', url: `${site}/starling-monsters/`, icon: 'monster' },
  'starling-pinball': { name: '星灯りピンボール', url: `${site}/starling-pinball/`, icon: 'ball' },
  'kanji-yako': { name: '漢字夜行', url: `${site}/kanji-yako/`, icon: 'train', colors: ['#0d1a45', '#ffd27a', '#8fb7ff'] },
  'gatewave-defense': { name: 'Gatewave Defense', url: `${site}/gatewave-defense/`, icon: 'ship', colors: ['#10304f', '#ffcf4a', '#4fe3c1'] },
  'flick-meigen': { name: 'フリック名言', url: `${site}/flick-meigen/`, icon: 'bubble', colors: ['#3d1650', '#ff7a59', '#fff1c9'] },
  'utakata-kotoba': { name: '泡沫ことば', url: `${site}/utakata-kotoba/`, icon: 'bubbles', colors: ['#0f2f4a', '#9fe7ff', '#ffe9a8'] },
}

export const tracks = [
  { id: 'zankyo-duel', game: 'kenpaku', description: '対戦BGM（126 BPM）', src: `${site}/kenpaku/zankyo-duel.wav`, duration: 22.9 },
  { id: 'sky-ace-s1', game: 'sky-ace', title: '昼の海峡', sub: 'Skyline Run', src: `${site}/sky-ace/bgm/s1.mp3`, duration: 74.1, colors: ['#1f5fae', '#ffffff', '#ffd25e'] },
  { id: 'sky-ace-s2', game: 'sky-ace', title: '夕暮れの峡谷', sub: 'Canyon Dusk', src: `${site}/sky-ace/bgm/s2.mp3`, duration: 63.7, icon: 'canyon', colors: ['#8a2f3d', '#ffb15e', '#ffe9c2'] },
  { id: 'sky-ace-s3', game: 'sky-ace', title: '夜明けの雲海', sub: 'Above the Clouds', src: `${site}/sky-ace/bgm/s3.mp3`, duration: 72.3, icon: 'clouds', colors: ['#5b5aa6', '#ffc4d6', '#fff6e8'] },
  { id: 'sky-ace-s4', game: 'sky-ace', title: '夜の都市', sub: 'Neon Skyway', src: `${site}/sky-ace/bgm/s4.mp3`, duration: 75.7, icon: 'city', colors: ['#1c1240', '#ff5fd2', '#5ff2ff'] },
  { id: 'sky-ace-s5', game: 'sky-ace', title: '火山地帯', sub: 'Magma Run', src: `${site}/sky-ace/bgm/s5.mp3`, duration: 54.7, icon: 'volcano', colors: ['#3a1414', '#ff6a2b', '#ffd34d'] },
  { id: 'sky-ace-s6', game: 'sky-ace', title: '宇宙要塞', sub: 'Starfortress', src: `${site}/sky-ace/bgm/s6.mp3`, duration: 77.1, icon: 'fortress', colors: ['#0b0d24', '#b8c4ff', '#ffe27a'] },
  { id: 'sky-ace-boss', game: 'sky-ace', title: 'ボス戦', sub: 'Interceptor', src: `${site}/sky-ace/bgm/boss.mp3`, duration: 41.8, colors: ['#3d1030', '#ff4f6d', '#ffd3dc'] },
  { id: 'sky-ace-boss2', game: 'sky-ace', title: '巨大戦艦', sub: 'Dreadnought', src: `${site}/sky-ace/bgm/boss2.mp3`, duration: 40.0, icon: 'cruiser', colors: ['#26202a', '#ff8a3d', '#c9c2d6'] },
  { id: 'sky-ace-final', game: 'sky-ace', title: '最終決戦', sub: 'Final Approach', src: `${site}/sky-ace/bgm/final.mp3`, duration: 52.3, icon: 'star', colors: ['#120a2e', '#ffd25e', '#ff6fa8'] },
  { id: 'kaido-rock', game: 'denshoku-kaido', title: '街道ロック', src: `${site}/denshoku-kaido/audio/kaido-rock.mp3`, duration: 109.8 },
  { id: 'komorebi-path', game: 'komorebi-match', title: 'こもれびの小径', src: `${site}/komorebi-match/audio/komorebi-path.mp3`, duration: 133.6 },
  { id: 'kirameki-chip-pop', game: 'kirameki-drop', title: 'きらきらチップポップ', src: `${site}/kirameki-drop/assets/bgm-kirameki.mp3`, duration: 103.4 },
  { id: 'kusamura', game: 'minesweeper', title: 'くさむらの昼さがり', src: `${site}/minesweeper/bgm.mp3`, duration: 104 },
  { id: 'lanterns', game: 'starling-monsters', title: '窓辺の灯り', src: `${site}/starling-monsters/music/lanterns.mp3`, duration: 43.68, colors: ['#3a2350', '#ffcf6b', '#fff3d1'] },
  { id: 'sunpath', game: 'starling-monsters', title: '風を追いかけて', src: `${site}/starling-monsters/music/sunpath.mp3`, duration: 60.48, colors: ['#1f5a4a', '#ffe17a', '#c8f5a8'] },
  { id: 'stardust', game: 'starling-monsters', title: '石の中の星', src: `${site}/starling-monsters/music/stardust.mp3`, duration: 36.48, colors: ['#1a1838', '#9aa8ff', '#fff3a6'] },
  { id: 'skyguard', game: 'starling-monsters', title: '空を守るもの', src: `${site}/starling-monsters/music/skyguard.mp3`, duration: 60.48, colors: ['#401a2a', '#ff7a6b', '#ffd9a0'] },
  { id: 'akatsuki', game: 'starling-pinball', description: 'あかつき台のBGM', src: `${site}/starling-pinball/audio/akatsuki.mp3`, duration: 96.1, colors: ['#4a1d3d', '#ffab5e', '#fff0c4'] },
  { id: 'yozora', game: 'starling-pinball', description: 'よぞら台のBGM', src: `${site}/starling-pinball/audio/yozora.mp3`, duration: 102.5, colors: ['#121a44', '#8fa8ff', '#fff3a6'] },
  { id: 'window-of-stars', game: 'kanji-yako', description: 'ピアノと弦のBGM', src: `${site}/kanji-yako/window-of-stars.mp3`, duration: 96.5 },
  { id: 'sunline', game: 'gatewave-defense', title: 'Sunline', src: `${site}/gatewave-defense/sunline.m4a`, duration: 61 },
  { id: 'kotoba-beam', game: 'flick-meigen', title: 'ことばのビーム', src: `${site}/flick-meigen/audio/kotoba-beam.mp3`, duration: 80.5 },
  { id: 'minamo', game: 'utakata-kotoba', title: '水面の月片', src: `${site}/utakata-kotoba/minamo.flac`, duration: 96 },
]
