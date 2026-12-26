const $ = id => document.getElementById(id);
const enterBtn = $('enter'), intro = $('intro'), museum = $('museum'), dock = $('dock'), panel = $('panel');
const gallery = $('gallery'), likedBox = $('liked'), plBox = $('playlists');

// ---------- saved data (lives in this browser) ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let liked = load('liked', []);
let playlists = load('playlists', []); // [{name, pic, songs:[]}]
let theme = load('theme', { a: '#7ab0ff', b: '#b36bff', c: '#ff6bd6', bg: '#070b16' });
let shuffleOn = false, autoplayOn = true;
let allFiles = [], manifest = [];

// ---------- theme ----------
function applyTheme() {
  const r = document.documentElement.style;
  r.setProperty('--a', theme.a); r.setProperty('--b', theme.b);
  r.setProperty('--c', theme.c); r.setProperty('--bg', theme.bg);
}
applyTheme();

// ---------- optional interface sounds (sfx folder) ----------
const sfx = { click: new Audio('sfx/click.wav'), hover: new Audio('sfx/hover.wav'), enter: new Audio('sfx/enter.wav') };
const playSfx = n => { const s = sfx[n]; if (!s) return; s.currentTime = 0; s.play().catch(() => {}); };

// ---------- audio engine: volume, bass, reverb ----------
const player = new Audio();
player.crossOrigin = 'anonymous';
let ctx, gain, bassNode, dry, wet, convolver, wired = false;
function makeImpulse(c) {
  const len = c.sampleRate * 2.2, buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  }
  return buf;
}
function wire() {
  if (wired) return; wired = true;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaElementSource(player);
  bassNode = ctx.createBiquadFilter(); bassNode.type = 'lowshelf'; bassNode.frequency.value = 180;
  gain = ctx.createGain();
  dry = ctx.createGain(); wet = ctx.createGain(); wet.gain.value = 0;
  convolver = ctx.createConvolver(); convolver.buffer = makeImpulse(ctx);
  src.connect(bassNode); bassNode.connect(dry); bassNode.connect(convolver); convolver.connect(wet);
  dry.connect(gain); wet.connect(gain); gain.connect(ctx.destination);
  gain.gain.value = +$('vol').value; bassNode.gain.value = +$('bass').value; wet.gain.value = +$('reverb').value;
}
$('vol').oninput = e => { player.volume = 1; if (gain) gain.gain.value = +e.target.value; else player.volume = +e.target.value; };
$('bass').oninput = e => { wire(); bassNode.gain.value = +e.target.value; };
$('reverb').oninput = e => { wire(); wet.gain.value = +e.target.value; };

// ---------- playback ----------
let current = null; // {file, bubbles:[]}
const nameOf = f => f.replace(/\.(wav|mp3|ogg)$/i, '');
const urlOf = f => 'audio/' + encodeURIComponent(f);
let queue = [];

function setButtons(file, playing) {
  document.querySelectorAll('.bubble').forEach(b => {
    const on = playing && b.dataset.file === file;
    b.classList.toggle('playing', on);
    b.querySelector('.play').textContent = on ? '\u275a\u275a' : '\u25b6';
    if (!on) b.querySelector('.bar span').style.width = '0';
  });
}
function playFile(file, list) {
  if (list) queue = list;
  wire(); if (ctx.state === 'suspended') ctx.resume();
  if (current === file && !player.paused) { player.pause(); setButtons(file, false); return; }
  if (current !== file) { player.src = urlOf(file); current = file; }
  player.play().catch(() => {});
  setButtons(file, true);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: nameOf(file), artist: 'GY2', album: 'WAV Version Galaxy' });
    navigator.mediaSession.setActionHandler('play', () => player.play());
    navigator.mediaSession.setActionHandler('pause', () => player.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => next());
    navigator.mediaSession.setActionHandler('previoustrack', () => prev());
  }
}
function next() {
  const list = queue.length ? queue : allFiles;
  if (!list.length) return;
  let i = list.indexOf(current);
  const f = shuffleOn ? list[Math.floor(Math.random() * list.length)] : list[(i + 1) % list.length];
  playFile(f, list);
}
function prev() {
  const list = queue.length ? queue : allFiles;
  const i = list.indexOf(current);
  playFile(list[(i - 1 + list.length) % list.length], list);
}
player.addEventListener('ended', () => { if (autoplayOn) next(); else setButtons(current, false); });
player.addEventListener('timeupdate', () => {
  if (!player.duration) return;
  document.querySelectorAll('.bubble.playing .bar span').forEach(s => s.style.width = (player.currentTime / player.duration * 100) + '%');
});

// ---------- little menu on each bubble ----------
function closeMenus() { document.querySelectorAll('.menu').forEach(m => m.remove()); }
document.addEventListener('click', e => { if (!e.target.closest('.menu') && !e.target.closest('.dots')) closeMenus(); });

function openMenu(bubble, file) {
  closeMenus();
  const m = document.createElement('div'); m.className = 'menu';
  const isLiked = liked.includes(file);
  m.innerHTML = '<div class="hey">Hey there</div>';
  const likeBtn = document.createElement('button');
  likeBtn.textContent = isLiked ? 'Unlike song' : 'Like song';
  likeBtn.onclick = () => {
    liked = isLiked ? liked.filter(x => x !== file) : [...liked, file];
    save('liked', liked); closeMenus(); renderLiked();
  };
  const addBtn = document.createElement('button'); addBtn.textContent = 'Add to playlist';
  addBtn.onclick = () => showPlaylistChoices(m, file);
  m.append(likeBtn, addBtn);
  bubble.appendChild(m);
}
function showPlaylistChoices(m, file) {
  m.innerHTML = '<div class="hey">Pick a playlist</div>';
  const newBtn = document.createElement('button'); newBtn.textContent = '+ New playlist';
  newBtn.onclick = () => {
    const name = prompt('Playlist name?'); if (!name) return;
    playlists.push({ name, pic: '', songs: [file] }); save('playlists', playlists); closeMenus(); renderPlaylists();
  };
  m.appendChild(newBtn);
  playlists.forEach((p, i) => {
    const b = document.createElement('button'); b.textContent = p.name;
    b.onclick = () => { if (!p.songs.includes(file)) p.songs.push(file); save('playlists', playlists); closeMenus(); renderPlaylists(); };
    m.appendChild(b);
  });
}

// ---------- bubbles ----------
function makeBubble(file, list) {
  const bubble = document.createElement('div');
  bubble.className = 'bubble'; bubble.dataset.file = file;
  bubble.innerHTML = '<button class="dots">\u22ef</button><button class="play">\u25b6</button><div class="name gradtext"></div><div class="bar"><span></span></div>';
  bubble.querySelector('.name').textContent = nameOf(file);
  const info = manifest.find(m => m.name === file);
  if (info && info.date) { const tag = document.createElement('span'); tag.className = 'num'; tag.textContent = new Date(info.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); bubble.appendChild(tag); }
  bubble.querySelector('.play').onclick = () => { playSfx('click'); playFile(file, list); };
  bubble.querySelector('.dots').onclick = e => { e.stopPropagation(); playSfx('click'); openMenu(bubble, file); };
  bubble.addEventListener('mouseenter', () => playSfx('hover'));
  return bubble;
}
function fill(box, files, emptyText) {
  box.innerHTML = '';
  if (!files.length) { box.innerHTML = '<p class="empty">' + emptyText + '</p>'; return; }
  files.forEach(f => box.appendChild(makeBubble(f, files)));
  if (current) setButtons(current, !player.paused);
}
function renderLiked() { fill(likedBox, liked.filter(f => allFiles.includes(f)), 'No liked songs yet. Tap the three dots on a sound.'); }

// ---------- playlists ----------
function renderPlaylists() {
  plBox.innerHTML = '';
  if (!playlists.length) { plBox.innerHTML = '<p class="empty">No playlists yet. Make one above.</p>'; return; }
  playlists.forEach((p, i) => {
    const card = document.createElement('div'); card.className = 'plcard';
    const pic = document.createElement('div'); pic.className = 'pic';
    if (p.pic) pic.style.backgroundImage = 'url(' + p.pic + ')';
    const title = document.createElement('div'); title.className = 'gradtext'; title.style.fontWeight = '700'; title.textContent = p.name;
    const ul = document.createElement('ul');
    p.songs.forEach(s => { const li = document.createElement('li'); li.textContent = nameOf(s); ul.appendChild(li); });
    const row = document.createElement('div'); row.className = 'row';
    const mk = (t, fn) => { const b = document.createElement('button'); b.textContent = t; b.onclick = fn; row.appendChild(b); };
    mk('Play', () => { if (p.songs.length) playFile(p.songs[0], p.songs); });
    mk('Rename', () => { const n = prompt('New name?', p.name); if (n) { p.name = n; save('playlists', playlists); renderPlaylists(); } });
    mk('Picture', () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => {
        const fr = new FileReader();
        fr.onload = () => { const img = new Image(); img.onload = () => {
          const c = document.createElement('canvas'); c.width = c.height = 200;
          const x = c.getContext('2d'); const s = Math.min(img.width, img.height);
          x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
          p.pic = c.toDataURL('image/jpeg', 0.8); save('playlists', playlists); renderPlaylists();
        }; img.src = fr.result; };
        fr.readAsDataURL(inp.files[0]);
      };
      inp.click();
    });
    mk('Delete', () => { if (confirm('Delete this playlist?')) { playlists.splice(i, 1); save('playlists', playlists); renderPlaylists(); } });
    card.append(pic, title, ul, row); plBox.appendChild(card);
  });
}
$('plmake').onclick = () => {
  const n = $('plname').value.trim(); if (!n) return;
  playlists.push({ name: n, pic: '', songs: [] }); save('playlists', playlists); $('plname').value = ''; renderPlaylists();
};

// ---------- toolbar, dock, EQ panel ----------
// admin password check (note: anyone can read this in the page source)
const ADMIN_PASSWORD = 'JAYCE1232';
function unlock() {
  if ($('pw').value === ADMIN_PASSWORD) { $('lock').classList.add('hidden'); $('adminbox').classList.remove('hidden'); sessionStorage.setItem('admin', '1'); }
  else { $('pw').value = ''; $('pw').placeholder = 'Wrong password'; }
}
$('pwgo').onclick = unlock;
$('pw').onkeydown = e => { if (e.key === 'Enter') unlock(); };
if (sessionStorage.getItem('admin') === '1') { $('lock').classList.add('hidden'); $('adminbox').classList.remove('hidden'); }
document.querySelectorAll('.dockbtn[data-view]').forEach(b => b.onclick = () => {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  $('view-' + b.dataset.view).classList.remove('hidden');
  document.querySelectorAll('.dockbtn').forEach(x => x.classList.remove('active'));
  b.classList.add('active'); playSfx('click');
  if (b.dataset.view === 'liked') renderLiked();
  if (b.dataset.view === 'playlists') renderPlaylists();
});
$('eqbtn').onclick = () => panel.classList.toggle('hidden');

// ---------- gear: theme picker ----------
const gear = document.createElement('button');
gear.id = 'gear'; gear.textContent = '\u2699'; gear.className = 'hidden';
document.body.appendChild(gear);
const themeBox = document.createElement('div'); themeBox.id = 'themebox'; themeBox.className = 'hidden';
themeBox.innerHTML = '<div class="panelrow"><label>Color 1</label><input type="color" id="t-a"></div><div class="panelrow"><label>Color 2</label><input type="color" id="t-b"></div><div class="panelrow"><label>Color 3</label><input type="color" id="t-c"></div><div class="panelrow"><label>Back</label><input type="color" id="t-bg"></div><button id="t-reset">Reset theme</button><hr><button id="shuffle" class="pill">Shuffle: off</button><button id="autoplay" class="pill on">Autoplay: on</button>';
document.body.appendChild(themeBox);
['a', 'b', 'c', 'bg'].forEach(k => {
  const el = $('t-' + k); el.value = theme[k];
  el.oninput = () => { theme[k] = el.value; save('theme', theme); applyTheme(); };
});
$('t-reset').onclick = () => {
  theme = { a: '#7ab0ff', b: '#b36bff', c: '#ff6bd6', bg: '#070b16' }; save('theme', theme); applyTheme();
  ['a', 'b', 'c', 'bg'].forEach(k => $('t-' + k).value = theme[k]);
};
gear.onclick = () => themeBox.classList.toggle('hidden');
$('shuffle').onclick = e => { shuffleOn = !shuffleOn; e.target.textContent = 'Shuffle: ' + (shuffleOn ? 'on' : 'off'); e.target.classList.toggle('on', shuffleOn); };
$('autoplay').onclick = e => { autoplayOn = !autoplayOn; e.target.textContent = 'Autoplay: ' + (autoplayOn ? 'on' : 'off'); e.target.classList.toggle('on', autoplayOn); };

// ---------- view counter (free Abacus service) ----------
fetch('https://abacus.jasoncameron.dev/hit/gy2-audios-wbj4/visits')
  .then(r => r.json())
  .then(d => { $('views').textContent = d.value; })
  .catch(() => { $('views').textContent = 'unavailable'; });

// ---------- whoop sound with echo trail (made in code) ----------
function whoop() {
  const c = new (window.AudioContext || window.webkitAudioContext)();
  const out = c.createGain(); out.gain.value = 0.35;
  const delay = c.createDelay(); delay.delayTime.value = 0.22;
  const fb = c.createGain(); fb.gain.value = 0.5;
  const echo = c.createGain(); echo.gain.value = 0.6;
  out.connect(c.destination);
  out.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(echo); echo.connect(c.destination);
  [0, 0.16].forEach((t, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(260 * (i ? 1.5 : 1), c.currentTime + t);
    o.frequency.exponentialRampToValueAtTime(1500 * (i ? 1.5 : 1), c.currentTime + t + 0.5);
    g.gain.setValueAtTime(0.0001, c.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.9, c.currentTime + t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.9);
    o.connect(g); g.connect(out); o.start(c.currentTime + t); o.stop(c.currentTime + t + 1);
  });
}

// ---------- enter ----------
enterBtn.addEventListener('click', async () => {
  whoop(); intro.classList.add('leave');
  setTimeout(() => { intro.remove(); museum.classList.remove('hidden'); dock.classList.remove('hidden'); gear.classList.remove('hidden'); }, 800);
  try {
    const res = await fetch('manifest.json');
    manifest = (await res.json()).map(m => typeof m === 'string' ? { name: m, date: '' } : m); // works with either list style
    allFiles = manifest.map(m => m.name);
    fill(gallery, allFiles, 'No sounds found yet.');
  } catch (e) { gallery.textContent = 'No sounds found yet.'; }
});
