
import json, os, subprocess, sys, tempfile, urllib.parse, urllib.request

AUDIO = ('.wav', '.mp3', '.ogg')
SB_URL = 'https://neyjvqxdvddptvdjscxc.supabase.co'
SB_KEY = 'sb_publishable_8ZYGkj2Xi-nQIf_P6pF1ng_2c8lctds'  # public key, safe to share

def cloud_songs():
    # sounds uploaded from the GY2 panel live in Supabase, not in the audio folder
    try:
        req = urllib.request.Request(SB_URL + '/storage/v1/object/list/audio',
            data=json.dumps({'prefix': '', 'limit': 1000}).encode(),
            headers={'apikey': SB_KEY, 'Content-Type': 'application/json'})
        return [o['name'] for o in json.load(urllib.request.urlopen(req, timeout=30))]
    except Exception as e:
        print('Could not read Supabase: ' + str(e), file=sys.stderr)
        return []

def needs_lyrics(txt):
    if not os.path.exists(txt):
        return True
    with open(txt, encoding='utf-8', errors='ignore') as f:
        if f.read(1) == '[':
            return False  # already has times
    # redo old robot lyrics so they get times, but never touch ones you typed
    who = subprocess.run(['git', 'log', '-1', '--format=%an', '--', txt], capture_output=True, text=True).stdout.strip()
    return who == 'lyrics robot'

# songs that still need lyrics: (name, is it in Supabase, lyrics file)
os.makedirs('audio', exist_ok=True)
missing, seen = [], set()
for name, cloud in [(n, False) for n in sorted(os.listdir('audio'))] + [(n, True) for n in cloud_songs()]:
    base, ext = os.path.splitext(name)
    if ext.lower() not in AUDIO or base in seen:
        continue
    seen.add(base)
    txt = os.path.join('audio', base + '.txt')
    if needs_lyrics(txt):
        missing.append((name, cloud, txt))

if '--check' in sys.argv:
    print('missing=' + ('true' if missing else 'false'))
    sys.exit(0)

from faster_whisper import WhisperModel

model = WhisperModel('small', device='cpu', compute_type='int8')

def stamp(t):
    return '[%d:%05.2f] ' % (int(t // 60), t % 60)

# short lines that each start at the right time
def timed_lines(segments):
    out = []
    for s in segments:
        line = []
        def flush():
            if line:
                out.append(stamp(line[0].start) + ''.join(w.word for w in line).strip())
                line.clear()
        for w in s.words or []:
            if line and (w.start - line[-1].end > 0.6 or len(line) >= 7):
                flush()
            line.append(w)
            if w.word.strip().endswith(('.', '?', '!')):
                flush()
        flush()
    return out

for name, cloud, txt in missing:
    print('Listening to ' + name)
    try:
        audio = os.path.join('audio', name)
        if cloud:
            audio = os.path.join(tempfile.mkdtemp(), 'song' + os.path.splitext(name)[1])
            urllib.request.urlretrieve(SB_URL + '/storage/v1/object/public/audio/' + urllib.parse.quote(name), audio)
        segments, info = model.transcribe(audio, condition_on_previous_text=False, word_timestamps=True)
        lines = timed_lines(segments) or [stamp(0) + '(no words)']
        with open(txt, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines))
    except Exception as e:
        print('Skipped ' + name + ': ' + str(e))
