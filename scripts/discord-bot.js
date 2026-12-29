// posts the featured audio and top played in Discord, and removes the old post
const fs = require('fs');
// ===== YOUR WORDS: change these however you like (\n means new line) =====
const FEATURED_TEXT = '# FEATURED AUDIO\n**{name}**\n\n[Listen on GY2 audios](<{link}>)';
const TOP_TEXT = '# TOP PLAYED\n{list}\n\n[Listen on GY2 audios](<{link}>)';
// ==========================================================================
const WEBHOOK = (process.env.DISCORD_WEBHOOK || '').trim();
const TOP_WEBHOOK = (process.env.DISCORD_WEBHOOK_TOP || '').trim() || WEBHOOK; // second channel
const SITE = 'https://wbj4.github.io/GY2-Audio-s/';
const COUNTER = 'https://abacus.jasoncameron.dev/get/gy2-audios-wbj4/';
const SB_URL = 'https://neyjvqxdvddptvdjscxc.supabase.co';
const SB_KEY = 'sb_publishable_8ZYGkj2Xi-nQIf_P6pF1ng_2c8lctds'; // public key, safe to share
const STATE = 'discord-state.json';

const nameOf = f => f.replace(/\.(wav|mp3|ogg)$/i, '');
const soundId = name => [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 1000000007, 7);
const wait = ms => new Promise(r => setTimeout(r, ms));

async function count(key) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(COUNTER + key);
    if (r.status === 404) return 0;
    if (r.ok) return (await r.json()).value;
    await wait(5000);
  }
  throw new Error('Could not read the counter ' + key);
}

// every sound on the site, newest first (same order the website uses)
async function sounds() {
  const a = await fetch(SITE + 'manifest.json?t=' + Date.now());
  if (!a.ok) throw new Error('Could not read the site');
  const github = (await a.json()).map(m => typeof m === 'string' ? { name: m, date: '' } : m);
  const b = await fetch(SB_URL + '/storage/v1/object/list/audio', {
    method: 'POST',
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefix: '', limit: 1000, offset: 0 })
  });
  if (!b.ok) throw new Error('Could not read Supabase');
  const list = await b.json();
  const names = new Set(list.map(o => o.name));
  const kept = github.filter(m => !names.has(soundId(m.name) + '.hidden'));
  const cloud = list.filter(o => /\.(wav|mp3|ogg)$/i.test(o.name) && !kept.some(m => m.name === o.name))
    .map(o => ({ name: o.name, date: o.created_at }));
  return kept.concat(cloud).sort((x, y) => (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0)).map(m => m.name);
}

// post the new message first, then delete the old one
async function update(state, slot, hook, key, text) {
  const old = state[slot] || {};
  const info = await fetch(hook);
  if (!info.ok) throw new Error('Discord does not know the ' + slot + ' webhook: ' + info.status);
  const channel = (await info.json()).channel_id;
  if ((old.key || '') === key && old.channel === channel && (!key || old.text === text)) return console.log(slot + ': no change');
  let id = null;
  if (key) {
    const r = await fetch(hook + '?wait=true', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } })
    });
    if (!r.ok) throw new Error('Discord would not take the post: ' + r.status + ' ' + await r.text());
    id = (await r.json()).id;
  }
  state[slot] = { key, id, channel, text };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  if (old.id) {
    const r = await fetch(hook + '/messages/' + old.id, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) console.log('Could not delete the old post: ' + r.status);
  }
  console.log(slot + ': updated');
}

// posts once when the version number on the site changes (old announcements stay)
const clean = t => t.replace(/<[^>]*>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
async function announce(state) {
  const hook = (process.env.DISCORD_WEBHOOK_NEWS || '').trim();
  if (!hook) return;
  const page = await (await fetch(SITE + 'index.html?t=' + Date.now())).text();
  const found = page.match(/What's new in (V\s*[\d.]+)<\/h3>\s*<ul>([\s\S]*?)<\/ul>/);
  if (!found) return console.log('news: could not find the list on the site');
  const version = found[1];
  const old = state.news || {};
  if (old.key === version && old.style === 'embed') return console.log('news: no change');
  const items = [...found[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => '- ' + clean(m[1]));
  // the embed: a box with a colored bar on the side
  const embed = {
    title: 'GY2 audios ' + version + ' is out!',
    url: SITE,
    color: 0x9b6bff, // the bar color
    description: 'Go to the __[link](' + SITE + ')__\n\n**What\'s new**\n' + items.join('\n'),
    image: { url: SITE + '1000009416.png' } // the banner picture, uploaded to GitHub
  };
  const r = await fetch(hook + '?wait=true', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } })
  });
  if (!r.ok) throw new Error('Discord would not take the announcement: ' + r.status + ' ' + await r.text());
  state.news = { key: version, id: (await r.json()).id, style: 'embed' };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  // a plain post of this same version gets replaced by the embed
  if (old.id && old.key === version) await fetch(hook + '/messages/' + old.id, { method: 'DELETE' });
  console.log('news: posted ' + version);
}

async function main() {
  if (!WEBHOOK) throw new Error('Add the DISCORD_WEBHOOK secret first');
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  const all = await sounds();

  const res = await fetch(SB_URL + '/rest/v1/site_state?key=eq.featured&select=value', { headers: { apikey: SB_KEY } });
  if (!res.ok) throw new Error('Could not read the featured audio');
  const picked = ((await res.json())[0] || {}).value;
  const featured = all.find(f => f === picked) || '';
  await update(state, 'featured', WEBHOOK, featured,
    FEATURED_TEXT.replace('{name}', () => nameOf(featured)).replace('{link}', SITE));

  const plays = [];
  for (const f of all) {
    plays.push({ f, n: await count('plays-' + soundId(f)) });
    await wait(400);
  }
  const top = plays.filter(p => p.n > 0).sort((a, b) => b.n - a.n).slice(0, 3).map(p => p.f);
  await update(state, 'top', TOP_WEBHOOK, top.join('|'),
    TOP_TEXT.replace('{list}', () => top.map((f, i) => '**' + (i + 1) + '.** ' + nameOf(f)).join('\n')).replace('{link}', SITE));
  await announce(state);
}

main().catch(e => { console.error(e.message); process.exit(1); });
