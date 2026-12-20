import { sections, games, tracks } from './tracks.js'

const icons = {
  note: ['.......####.', '....#######.', '....####..#.', '....#.....#.', '....#.....#.', '....#.....#.', '....#..ooo#.', '.ooo#..oooo.', '.oooo...oo..', '..oo........'],
  plane: ['.....##.....', '.....##.....', '....####....', '....#oo#....', '############', '############', '.##.####.##.', '....####....', '.....##.....', '....####....', '...######...'],
  canyon: ['....oooo....', '...oooooo...', '...oooooo..#', '##.oooooo.##', '###.oooo..##', '###......###', '####....####', '#####...####', '######.#####'],
  clouds: ['......ooo...', '.....ooooo..', '..###ooooo..', '.#####ooo...', '.#######....', '#########...', '......####..', '....########', '...#########'],
  city: ['...o........', '...#....##..', '..###...##..', '..#o#...#o..', '..###.#.##..', '#.#o#.####..', '#####.##o###', '#o###.#####o', '############'],
  volcano: ['..o...o.....', '...o.o...o..', '.....o.o....', '....oooo....', '...#o#o##...', '...##oo##...', '..##oo##o#..', '.###o####o#.', '###o########'],
  fortress: ['.....oo.....', '...######...', '#..#oooo#..#', '############', 'oo###oo###oo', '############', '#..#oooo#..#', '...######...', '.....oo.....'],
  cruiser: ['.....oo.....', '....####....', '.#..#oo#....', '###########.', '#oo#oo#oo###', '###########.', '..########..', '...######...'],
  star: ['.....oo.....', '.....oo.....', '....####....', '....####....', 'oo###oo###oo', 'oo###oo###oo', '....####....', '....####....', '.....oo.....', '.....oo.....'],
  truck: ['.o.o.o.o....', '.#######....', '.#oooooo.##.', '.#######.#o#', '.#######.###', '############', '############', '.##.....##..', '.oo.....oo..'],
  katana: ['..........o#', '.........o#.', '........o#..', '.......o#...', '......o#....', '.....o#.....', '..#.o#......', '..####......', '...##.......', '..####......', '.##..#......', '##..........'],
  leaf: ['.......####.', '.....######.', '....#######.', '...######o#.', '..######o##.', '..#####o###.', '..####o####.', '..###o####..', '...#o####...', '...o####....', '..o.........', '.o..........'],
  gem: ['...######...', '..#o#oo#o#..', '.#oo#oo#oo#.', '############', '.##..##..##.', '..##.##.##..', '...##..##...', '....####....', '.....##.....'],
  bomb: ['........o...', '.......o.o..', '......#.....', '....####....', '..########..', '.###oo#####.', '.##oo######.', '.##########.', '.##########.', '..########..', '....####....'],
  monster: ['.....oo.....', '....####....', '....####....', '############', '.##########.', '..##o##o##..', '..########..', '.####..####.', '.###....###.', '.##......##.'],
  ball: ['....####....', '..########..', '.##oo######.', '.#oo#######.', '############', '############', '############', '.##########.', '..########..', '....####....'],
  train: ['............', '..########..', '.##########.', '.#oo#oo#oo#.', '.#oo#oo#oo#.', '.##########.', '.##########.', '..#.#..#.#..', 'oooooooooooo', '.o.o.o.o.o.o'],
  ship: ['.....##.....', '....#oo#....', '....#oo#....', '...######...', '..##.##.##..', '.###.##.###.', '####.##.####', '###..##..###', '##..o..o..##', '....o..o....'],
  bubble: ['.##########.', '############', '##o##oo##o##', '##o##oo##o##', '############', '############', '.##########.', '....##......', '...##.......', '..#.........'],
  bubbles: ['.......###..', '......#ooo#.', '......#o..#.', '.###...###..', '#ooo#.......', '#o..#..##...', '#...#.#o.#..', '.###...##...', '.........##.', '........#o.#', '.........##.'],
}

const fallback = ['#2a1f55', '#ffd27a', '#9fe7ff']
const svg = 'http://www.w3.org/2000/svg'

function jacket(icon, colors) {
  const [bg, main, accent] = colors
  const rows = icons[icon]
  const width = rows[0].length
  const x0 = Math.round((20 - width) / 2)
  const y0 = Math.round((20 - rows.length) / 2) + 1
  const rects = [`<rect width="20" height="20" fill="${bg}"/>`,
    '<path fill="#fff" opacity=".07" d="M0 14h4v-2h4v-2h4V8h4V6h4v14H0z"/>',
    `<path fill="${accent}" opacity=".85" d="M2 2h1v1H2zM16 3h1v1h-1zM17 15h1v1h-1zM3 17h1v1H3z"/>`]
  rows.forEach((row, y) => [...row].forEach((cell, x) => {
    if (cell !== '.') rects.push(`<rect x="${x0 + x}" y="${y0 + y}" width="1.02" height="1.02" fill="${cell === 'o' ? accent : main}"/>`)
  }))
  return `<svg class="jacket" viewBox="0 0 20 20" shape-rendering="crispEdges" aria-hidden="true" xmlns="${svg}">${rects.join('')}</svg>`
}

const clock = seconds => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const shelf = document.querySelector('#shelf')
document.querySelector('#count').textContent = `${tracks.length}曲`

for (const section of sections) {
  const list = tracks.filter(track => (track.made ?? 'game') === section.made)
  if (!list.length) continue
  const id = `section-${section.made}`
  const block = document.createElement('section')
  block.setAttribute('aria-labelledby', id)
  block.innerHTML = `<h2 id="${id}">${escape(section.title)}</h2><ol class="records"></ol>`
  const records = block.querySelector('ol')
  for (const track of list) {
    const game = games[track.game]
    const colors = track.colors ?? game?.colors ?? fallback
    const label = track.title ?? track.description
    const work = game?.name ?? track.album
    const item = document.createElement('li')
    item.className = 'record'
    item.id = track.id
    item.style.cssText = `--c0:${colors[0]};--c1:${colors[1]};--c2:${colors[2]}`
    item.innerHTML = `
      <div class="slot">
        <button class="sleeve" type="button" aria-label="${escape(label)}を再生">
          <span class="disc" aria-hidden="true"></span>
          ${jacket(track.icon ?? game?.icon ?? 'note', colors)}
          <span class="badge" aria-hidden="true"></span>
        </button>
      </div>
      <h3>${escape(label)}${track.sub ? ` <span lang="en">${escape(track.sub)}</span>` : ''}</h3>
      <p class="meta"><span>${escape(work)}</span><span class="length">${clock(track.duration)}</span></p>
      ${game ? `<a class="play" href="${game.url}" aria-label="${escape(work)}で遊ぶ">このゲームで遊ぶ</a>` : ''}`
    const record = { track, item, label, work }
    item.querySelector('button').addEventListener('click', () => toggle(record))
    records.append(item)
  }
  shelf.append(block)
}

const player = document.querySelector('.player')
const toggleButton = player.querySelector('.toggle')
const nowTitle = player.querySelector('strong')
const nowGame = player.querySelector('.now span')
const seek = player.querySelector('.seek')
const time = player.querySelector('.time')
const status = player.querySelector('[role="status"]')
const audio = new Audio()
audio.preload = 'none'
let current = null
let seeking = false

function setState() {
  if (!current) return
  const playing = !audio.paused && !audio.error
  current.item.classList.toggle('playing', playing)
  current.item.querySelector('.sleeve').setAttribute('aria-label', `${current.label}を${playing ? '一時停止' : '再生'}`)
  toggleButton.setAttribute('aria-label', playing ? '一時停止' : '再生')
  toggleButton.classList.toggle('playing', playing)
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
}

function showTime() {
  const total = Number.isFinite(audio.duration) ? audio.duration : current?.track.duration || 0
  seek.max = total
  if (!seeking) seek.value = audio.currentTime
  const position = seeking ? Number(seek.value) : audio.currentTime
  const text = `${clock(position)} / ${clock(total)}`
  time.textContent = text
  seek.setAttribute('aria-valuetext', text)
  seek.style.setProperty('--progress', total ? `${(position / total) * 100}%` : '0%')
}

function toggle(record) {
  status.textContent = ''
  if (current === record && !audio.error) {
    if (audio.paused) audio.play().catch(fail)
    else audio.pause()
    return
  }
  if (current) {
    current.item.classList.remove('current', 'loading', 'playing')
    current.item.querySelector('.sleeve').setAttribute('aria-label', `${current.label}を再生`)
  }
  current = record
  const { track, item, label, work } = record
  seeking = false
  audio.src = track.src
  item.classList.add('current', 'loading')
  nowTitle.textContent = label
  nowGame.textContent = work
  player.hidden = false
  document.body.classList.add('with-player')
  showTime()
  setState()
  if ('mediaSession' in navigator && 'MediaMetadata' in window) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: label, album: work })
  }
  audio.play().catch(fail)
}

function fail(error) {
  if (error?.name === 'AbortError') return
  current?.item.classList.remove('loading')
  status.textContent = 'この曲を再生できませんでした。'
  setState()
}

toggleButton.addEventListener('click', () => toggle(current))
seek.addEventListener('input', () => { seeking = true; showTime() })
seek.addEventListener('change', () => { audio.currentTime = Number(seek.value); seeking = false; showTime() })
audio.addEventListener('playing', () => { current?.item.classList.remove('loading'); setState() })
audio.addEventListener('waiting', () => current?.item.classList.add('loading'))
audio.addEventListener('pause', () => { if (audio.paused) current?.item.classList.remove('loading'); setState() })
audio.addEventListener('play', setState)
audio.addEventListener('timeupdate', showTime)
audio.addEventListener('durationchange', showTime)
audio.addEventListener('ended', () => { audio.currentTime = 0; showTime(); setState() })
audio.addEventListener('error', () => { if (current && audio.getAttribute('src')) fail(audio.error) })

if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => audio.play().catch(fail))
  navigator.mediaSession.setActionHandler('pause', () => audio.pause())
  try {
    navigator.mediaSession.setActionHandler('seekto', d => { audio.currentTime = d.seekTime; showTime() })
  } catch (error) {
    if (error.name !== 'NotSupportedError') throw error
  }
}

function showShared() {
  document.querySelectorAll('.shared').forEach(item => item.classList.remove('shared'))
  const target = document.getElementById(location.hash.slice(1))
  if (!target?.classList.contains('record')) return
  target.classList.add('shared')
  target.scrollIntoView({ block: 'center' })
}

showShared()
addEventListener('hashchange', showShared)
