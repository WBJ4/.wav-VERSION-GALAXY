const enterBtn = document.getElementById('enter');
const intro = document.getElementById('intro');
const museum = document.getElementById('museum');
const gallery = document.getElementById('gallery');

// Optional UI sounds. Put files with these exact names in the sfx folder,
// or delete the lines that use them.
const sfx = {
  click: new Audio('sfx/click.wav'),
  hover: new Audio('sfx/hover.wav'),
  enter: new Audio('sfx/enter.wav'),
};
function playSfx(name) {
  const s = sfx[name];
  if (!s) return;
  s.currentTime = 0;
  s.play().catch(() => {});
}

let current = null; // the one that is playing right now

function makeBubble(file) {
  const audio = new Audio('audio/' + encodeURIComponent(file));
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = `
    <button class="play">▶</button>
    <div class="name"></div>
    <div class="bar"><span></span></div>`;
  bubble.querySelector('.name').textContent = file.replace(/\.wav$/i, '');
  const btn = bubble.querySelector('.play');
  const fill = bubble.querySelector('.bar span');

  function stop() {
    audio.pause();
    audio.currentTime = 0;
    btn.textContent = '▶';
    bubble.classList.remove('playing');
    fill.style.width = '0';
  }

  btn.addEventListener('click', () => {
    playSfx('click');
    if (current && current !== stop) current();
    if (audio.paused) {
      audio.play();
      current = stop;
      btn.textContent = '❚❚';
      bubble.classList.add('playing');
    } else {
      stop();
      current = null;
    }
  });
  audio.addEventListener('timeupdate', () => {
    fill.style.width = (audio.currentTime / audio.duration * 100) + '%';
  });
  audio.addEventListener('ended', () => { stop(); current = null; });
  bubble.addEventListener('mouseenter', () => playSfx('hover'));
  return bubble;
}

enterBtn.addEventListener('click', async () => {
  playSfx('enter');
  intro.classList.add('leave');
  setTimeout(() => {
    intro.remove();
    museum.classList.remove('hidden');
  }, 800);
  try {
    const res = await fetch('manifest.json');
    const files = await res.json();
    files.forEach(f => gallery.appendChild(makeBubble(f)));
  } catch (e) {
    gallery.textContent = 'No sounds found yet.';
  }
});
