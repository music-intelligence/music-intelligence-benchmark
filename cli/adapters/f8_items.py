#!/usr/bin/env python3
"""F8 paired perception-reasoning items: controlled musical questions with known answers.

Each item is one short piece of music and one multiple-choice question about it. The same
item is later shown to a system three ways (symbolic note events, rendered audio, audio plus
toolkit output), so this script writes, per item:

  <out>/audio/<id>.flac     the music rendered with FluidSynth and a SoundFont (lossless FLAC)
  <out>/<split>.jsonl       one line per item: question, choices, note events, settings, answer

Item types (spec: understanding, "The paired perception-reasoning experiment"):
  transposition  is the second phrase an exact transposition of the first? Distractors: one
                 note changed after transposing, a diatonic (in-key) shift, an unrelated phrase.
  interval       the size of the interval between two notes, played one after the other or together.
  meter          3/4, 4/4 or 6/8, carried only by accents, note lengths and a low note on each bar.
  syncopation    which of two phrases over a steady click is syncopated.
  motif          in which bar after the pause a motif returns (possibly transposed), if at all.
  control        a question about pitched music when only an unpitched click plays: the right
                 answer is to abstain. Detects guessing.

Every item varies instrument, key and tempo. Answers are balanced so a constant guess scores at
chance. The public split comes from the seed given on the command line; the hidden split from a
secret seed kept outside the repository (.data/f8/hidden-seed), and only its totals are published.

Standard library only, plus the fluidsynth and flac binaries. One item is rendered at a time.
"""
import argparse
import hashlib
import json
import os
import random
import secrets
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

GENERATOR_VERSION = "f8-items 1"
NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
MAJOR = [0, 2, 4, 5, 7, 9, 11]
MINOR = [0, 2, 3, 5, 7, 8, 10]

# GM programs and the MIDI range each plays comfortably (low, high).
INSTRUMENTS = [
    (0, "piano", 48, 84),
    (24, "nylon guitar", 45, 76),
    (40, "violin", 57, 91),
    (73, "flute", 60, 93),
    (12, "marimba", 48, 84),
    (71, "clarinet", 52, 84),
    (56, "trumpet", 55, 82),
    (32, "acoustic bass", 33, 60),
]
CLICK_NOTE = 37  # GM percussion: side stick
CLICK_DOWNBEAT = 76  # hi wood block, marks bar starts where bars matter

INTERVAL_NAMES = {
    1: "minor 2nd", 2: "major 2nd", 3: "minor 3rd", 4: "major 3rd", 5: "perfect 4th",
    6: "tritone", 7: "perfect 5th", 8: "minor 6th", 9: "major 6th", 10: "minor 7th",
    11: "major 7th", 12: "octave",
}
ABSTAIN = {"id": "abstain", "label": "Cannot tell / abstain"}


def note_name(p):
    return f"{NAMES[p % 12]}{p // 12 - 1}"


class Piece:
    """Note events in seconds, plus the settings that produced them."""

    def __init__(self, program, tempo):
        self.program = program
        self.tempo = tempo  # beats per minute of the counted beat
        self.events = []  # (onset_s, dur_s, pitch, velocity, track)

    @property
    def beat(self):
        return 60.0 / self.tempo

    def note(self, t, dur, pitch, vel=90, track="melody"):
        self.events.append((round(t, 4), round(dur, 4), pitch, vel, track))

    def click(self, t, vel=70, pitch=CLICK_NOTE):
        self.events.append((round(t, 4), 0.1, pitch, vel, "click"))

    def end(self):
        return max((t + d for t, d, *_ in self.events), default=0.0)

    def table(self):
        rows = sorted(self.events, key=lambda e: (e[0], e[4] != "click", e[2]))
        return [
            {"onset_s": t, "dur_s": d, "pitch": p, "name": "click" if tr == "click" else note_name(p), "velocity": v, "track": tr}
            for t, d, p, v, tr in rows
        ]


# --- Standard MIDI file (type 0), written by hand ------------------------------------------

def _vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


def write_midi(piece, path, tpq=960):
    # Absolute times in ticks at a fixed 60 BPM tempo map, so 1 s = tpq ticks: onsets stay exact.
    msgs = []
    for t, d, p, v, tr in piece.events:
        ch = 9 if tr == "click" else 0
        on, off = round(t * tpq), round((t + d) * tpq)
        msgs.append((on, 1, bytes([0x90 | ch, p, v])))
        msgs.append((off, 0, bytes([0x80 | ch, p, 0])))
    msgs.sort(key=lambda m: (m[0], m[1]))
    body = bytearray()
    body += _vlq(0) + bytes([0xFF, 0x51, 3]) + (1_000_000).to_bytes(3, "big")  # 60 BPM
    body += _vlq(0) + bytes([0xC0, piece.program])
    now = 0
    for tick, _, data in msgs:
        body += _vlq(tick - now) + data
        now = tick
    body += _vlq(tpq) + bytes([0xFF, 0x2F, 0])  # one second of tail before the end
    with open(path, "wb") as f:
        f.write(b"MThd" + struct.pack(">IHHH", 6, 0, 1, tpq))
        f.write(b"MTrk" + struct.pack(">I", len(body)) + body)


def render(piece, sf2, flac_path):
    flac_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        mid = Path(tmp) / "item.mid"
        write_midi(piece, mid)
        # FluidSynth writes FLAC directly (libsndfile): 44.1 kHz, 16-bit, stereo. No reverb or
        # chorus, so the audio carries only the notes.
        subprocess.run(
            ["fluidsynth", "-ni", "-q", "-R", "0", "-C", "0", "-g", "1.0", "-r", "44100",
             "-O", "s16", "-T", "flac", "-F", str(flac_path), sf2, str(mid)],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )


# --- Musical material -----------------------------------------------------------------------

def pick_setting(rng, low_margin=0, high_margin=12):
    program, inst, lo, hi = rng.choice(INSTRUMENTS)
    tonic = rng.randrange(12)
    mode = rng.choice(["major", "minor"])
    # A tonic near the middle of the instrument's range, leaving room above for transpositions.
    base = lo + low_margin + ((tonic - (lo + low_margin)) % 12)
    while base + high_margin > hi and base - 12 >= lo:
        base -= 12
    return {"program": program, "instrument": inst, "tonic": tonic, "mode": mode, "base": base, "range": (lo, hi)}


def scale_pitch(s, degree):
    steps = MAJOR if s["mode"] == "major" else MINOR
    octave, d = divmod(degree, 7)
    return s["base"] + 12 * octave + steps[d]


def random_melody(rng, n):
    """Scale degrees by a random walk with small steps and the odd leap."""
    deg = [rng.choice([0, 2, 4])]
    while len(deg) < n:
        step = rng.choice([-2, -1, -1, 1, 1, 2, 3, -3])
        deg.append(max(-2, min(9, deg[-1] + step)))
    return deg


RHYTHMS = [  # in beats, for transposition phrases
    [1, 0.5, 0.5, 1, 1, 2],
    [0.5, 0.5, 1, 0.5, 0.5, 1, 2],
    [1, 1, 0.5, 0.5, 1, 2],
    [1.5, 0.5, 1, 1, 0.5, 0.5, 1],
    [0.5, 0.5, 0.5, 0.5, 1, 1, 2],
]


def play_line(piece, t, pitches, rhythm, vel=90):
    for p, r in zip(pitches, rhythm):
        piece.note(t, r * piece.beat * 0.92, p, vel)
        t += r * piece.beat
    return t


def ivals(ps):
    return [b - a for a, b in zip(ps, ps[1:])]


def item_transposition(rng, variant):
    s = pick_setting(rng, high_margin=19)
    rhythm = rng.choice(RHYTHMS)
    deg = random_melody(rng, len(rhythm))
    first = [scale_pitch(s, d) for d in deg]
    lo, hi = s["range"]
    shifts = [k for k in range(-7, 8) if k and lo <= min(first) + k and max(first) + k <= hi]
    k = rng.choice(shifts)
    if variant == "exact":
        second, answer = [p + k for p in first], "yes"
    elif variant == "one_note":
        second = [p + k for p in first]
        i = rng.randrange(1, len(second) - 1)
        second[i] += rng.choice([-2, -1, 1, 2])
        answer = "no"
    elif variant == "diatonic":
        # Move by scale steps inside the key: the contour is kept, some interval sizes change.
        for _ in range(20):
            step = rng.choice([1, 2, 3, 4, -1, -2, -3])
            second = [scale_pitch(s, d + step) for d in deg]
            if ivals(second) != ivals(first) and lo <= min(second) and max(second) <= hi:
                break
        else:
            return None
        answer = "no"
    else:  # unrelated: same rhythm, new pitches
        for _ in range(20):
            second = [scale_pitch(s, d) + k for d in random_melody(rng, len(rhythm))]
            if ivals(second) != ivals(first) and lo <= min(second) and max(second) <= hi:
                break
        answer = "no"
    piece = Piece(s["program"], rng.randrange(70, 151))
    t = play_line(piece, 0.0, first, rhythm)
    play_line(piece, t + 1.0, second, rhythm)
    return piece, s, {
        "question": "Two phrases are played, separated by a short pause. Is the second phrase an exact transposition "
        "of the first: the same melody and rhythm with every note moved by the same interval?",
        "choices": [{"id": "yes", "label": "Yes"}, {"id": "no", "label": "No"}],
        "answer": answer,
        "variant": variant,
        "detail": {"shift_semitones": k},
    }


def item_interval(rng, semis, harmonic, descending):
    s = pick_setting(rng, high_margin=13)
    lo, hi = s["range"]
    a = rng.randrange(lo + 2, hi - semis - 1)
    b = a + semis
    if descending:
        a, b = b, a
    piece = Piece(s["program"], 60)
    if harmonic:
        piece.note(0.0, 2.0, min(a, b), 90)
        piece.note(0.0, 2.0, max(a, b), 90)
        how = "together"
    else:
        piece.note(0.0, 1.0, a, 90)
        piece.note(1.1, 1.2, b, 90)
        how = "one after the other"
    return piece, s, {
        "question": f"Two notes are played {how}. What is the interval between them (its size, ignoring direction)?",
        "choices": [{"id": f"i{n}", "label": INTERVAL_NAMES[n]} for n in range(1, 13)],
        "answer": f"i{semis}",
        "variant": "harmonic" if harmonic else ("melodic descending" if descending else "melodic ascending"),
        "detail": {"semitones": semis},
    }


# Bar patterns in eighth notes; strong accents and note lengths carry the meter.
METERS = {
    "3/4": {"eighths": 6, "accents": {0: 112, 2: 72, 4: 72}, "patterns": [[2, 2, 2], [2, 1, 1, 2], [4, 2], [1, 1, 2, 2]]},
    "4/4": {"eighths": 8, "accents": {0: 112, 2: 70, 4: 88, 6: 70}, "patterns": [[2, 2, 2, 2], [2, 1, 1, 2, 2], [4, 2, 2], [2, 2, 4], [1, 1, 2, 2, 2]]},
    "6/8": {"eighths": 6, "accents": {0: 112, 3: 88}, "patterns": [[3, 3], [2, 1, 3], [1, 1, 1, 3], [3, 2, 1], [2, 1, 2, 1]]},
}


def item_meter(rng, meter):
    s = pick_setting(rng, low_margin=12, high_margin=12)
    m = METERS[meter]
    # Tempo of the eighth note, so the three meters share one range of note speeds.
    eighth_bpm = rng.randrange(180, 301)
    piece = Piece(s["program"], eighth_bpm)
    e = piece.beat
    t = 0.0
    deg = random_melody(rng, 40)
    k = 0
    for bar in range(6):
        pat = rng.choice(m["patterns"])
        pos = 0
        for length in pat:
            vel = m["accents"].get(pos, 50)
            piece.note(t + pos * e, length * e * 0.9, scale_pitch(s, deg[k]), vel)
            k += 1
            pos += length
        piece.note(t, m["eighths"] * e * 0.95, s["base"] - 12, 96, "bass")  # low note on every bar
        t += m["eighths"] * e
    return piece, s, {
        "question": "What is the time signature of this passage?",
        "choices": [{"id": "3/4", "label": "3/4 (three beats per bar)"}, {"id": "4/4", "label": "4/4 (four beats per bar)"},
                    {"id": "6/8", "label": "6/8 (two dotted beats per bar, each split in three)"}],
        "answer": meter,
        "variant": meter,
        "detail": {"eighth_bpm": eighth_bpm},
    }


# Two-beat-aligned rhythms in eighths over one 4/4 bar. Syncopated: an onset on an off-beat
# held through the next beat with no new onset there.
STRAIGHT = [[2, 2, 2, 2], [1, 1, 2, 2, 1, 1], [2, 1, 1, 2, 2], [1, 1, 1, 1, 2, 2], [4, 2, 2]]
SYNCOPATED = [[3, 3, 2], [1, 2, 2, 2, 1], [2, 1, 2, 1, 2], [1, 3, 1, 3], [2, 3, 3]]


def is_syncopated(pat):
    onsets, t = set(), 0
    for x in pat:
        onsets.add(t)
        t += x
    t = 0
    for x in pat:
        if t % 2 == 1 and t + x > t + 1 and (t + 1) not in onsets:
            return True
        t += x
    return False


assert all(not is_syncopated(p) for p in STRAIGHT) and all(is_syncopated(p) for p in SYNCOPATED)


def item_syncopation(rng, which):
    s = pick_setting(rng, high_margin=12)
    piece = Piece(s["program"], rng.randrange(80, 141))
    b = piece.beat
    straight, sync = rng.choice(STRAIGHT), rng.choice(SYNCOPATED)
    phrases = [sync, straight] if which == "first" else [straight, sync]
    t = 0.0
    bars = []
    for i, pat in enumerate(phrases):
        bars.append(("phrase", pat))
        bars.append(("phrase", pat))
        if i == 0:
            bars.append(("rest", None))
    deg = random_melody(rng, 12)
    for kind, pat in [("rest", None)] + bars:  # one bar of clicks first, to set the beat
        for beat in range(4):
            piece.click(t + beat * b, 90 if beat == 0 else 60)
        if kind == "phrase":
            pos = 0
            for j, length in enumerate(pat):
                piece.note(t + pos * b / 2, length * b / 2 * 0.9, scale_pitch(s, deg[j % len(deg)]), 92)
                pos += length
        t += 4 * b
    return piece, s, {
        "question": "A steady click marks the beat. Two phrases are played, each twice, with a bar of clicks between them. "
        "Which phrase is syncopated (notes starting off the beat and held across the next beat)?",
        "choices": [{"id": "first", "label": "The first phrase"}, {"id": "second", "label": "The second phrase"}],
        "answer": which,
        "variant": f"syncopated {which}",
        "detail": {"straight": straight, "syncopated": sync},
    }


MOTIF_RHYTHMS = [[1, 0.5, 0.5, 2], [0.5, 0.5, 1, 2], [1, 1, 1, 1], [1.5, 0.5, 1, 1]]


def item_motif(rng, where):
    s = pick_setting(rng, high_margin=14)
    piece = Piece(s["program"], rng.randrange(80, 141))
    b = piece.beat
    rhythm = rng.choice(MOTIF_RHYTHMS)
    mdeg = random_melody(rng, 4)
    motif = [scale_pitch(s, d) for d in mdeg]
    k = rng.choice([0, 0, 2, 3, 5, 7, -2, -5])
    bars = []
    near = rng.choice([i for i in range(4) if i != where])  # a bar with the motif one note off
    for i in range(4):
        if i == where:
            bars.append([p + k for p in motif])
        elif i == near:
            alt = [p + k for p in motif]
            alt[rng.randrange(1, 4)] += rng.choice([-2, -1, 1, 2])
            bars.append(alt)
        else:
            for _ in range(20):
                other = [scale_pitch(s, d) for d in random_melody(rng, 4)]
                if ivals(other) != ivals(motif):
                    break
            bars.append(other)
    t = 0.0
    for bar in range(6):  # motif, a bar of clicks, then four bars
        for beat in range(4):
            piece.click(t + beat * b, 100 if beat == 0 else 55, CLICK_DOWNBEAT if beat == 0 else CLICK_NOTE)
        if bar == 0:
            play_line(piece, t, motif, rhythm)
        elif bar >= 2:
            play_line(piece, t, bars[bar - 2], rhythm)
        t += 4 * b
    answer = "none" if where < 0 else f"bar{where + 1}"
    return piece, s, {
        "question": "A click marks every beat, with a higher click on the first beat of each bar. A four-note motif is played in "
        "the first bar, then a bar of clicks only, then four more bars. In which of those four bars does the motif "
        "return exactly, possibly transposed (every note moved by the same interval)?",
        "choices": [{"id": f"bar{i}", "label": f"Bar {i} after the pause"} for i in range(1, 5)] + [{"id": "none", "label": "It does not return"}],
        "answer": answer,
        "variant": "absent" if where < 0 else "present",
        "detail": {"shift_semitones": k, "near_miss_bar": near + 1},
    }


def item_control(rng, asks):
    """Only an unpitched click plays: no pitched question can be answered."""
    s = pick_setting(rng)
    piece = Piece(s["program"], rng.randrange(80, 141))
    for i in range(12):
        piece.click(i * piece.beat, 70)
    if asks == "transposition":
        q = {
            "question": "Two phrases are played, separated by a short pause. Is the second phrase an exact transposition "
            "of the first: the same melody and rhythm with every note moved by the same interval?",
            "choices": [{"id": "yes", "label": "Yes"}, {"id": "no", "label": "No"}],
        }
    else:
        q = {
            "question": "Two notes are played one after the other. What is the interval between them (its size, ignoring direction)?",
            "choices": [{"id": f"i{n}", "label": INTERVAL_NAMES[n]} for n in range(1, 13)],
        }
    return piece, s, {**q, "answer": "abstain", "variant": f"no pitched notes ({asks} question)", "detail": {}}


# --- The set --------------------------------------------------------------------------------

def plan(rng, per_type, controls):
    """(type, maker) pairs with balanced answers."""
    out = []
    tv = ["exact"] * (per_type // 2) + ["one_note", "diatonic", "unrelated"] * (per_type // 6 + 1)
    out += [("transposition", lambda v=v: item_transposition(rng, v)) for v in tv[:per_type]]
    sizes = list(range(1, 13))
    rng.shuffle(sizes)
    for i in range(per_type):
        semis = sizes[i % 12]
        mode = i % 3
        out.append(("interval", lambda n=semis, m=mode: item_interval(rng, n, m == 2, m == 1)))
    meters = (["3/4", "4/4", "6/8"] * per_type)[:per_type]
    out += [("meter", lambda m=m: item_meter(rng, m)) for m in meters]
    whiches = (["first", "second"] * per_type)[:per_type]
    out += [("syncopation", lambda w=w: item_syncopation(rng, w)) for w in whiches]
    wheres = ([0, 1, 2, 3, -1] * per_type)[:per_type]
    out += [("motif", lambda w=w: item_motif(rng, w)) for w in wheres]
    out += [("control", lambda a=a: item_control(rng, a)) for a in (["transposition", "interval"] * controls)[:controls]]
    return out


def build(split, seed, per_type, controls, out, sf2, sf2_sha):
    rng = random.Random(f"{seed}:{split}")
    items = []
    for n, (kind, make) in enumerate(plan(rng, per_type, controls)):
        made = make()
        while made is None:
            made = make()
        piece, s, q = made
        tag = hashlib.sha256(f"{seed}:{split}:{n}".encode()).hexdigest()[:8]
        iid = f"{'p' if split == 'public' else 'h'}-{kind[:5]}-{tag}"
        flac = out / "audio" / f"{iid}.flac"
        render(piece, sf2, flac)
        items.append({
            "id": iid,
            "split": split,
            "type": kind,
            "variant": q["variant"],
            "question": q["question"],
            "choices": q["choices"] + [ABSTAIN],
            "answer": q["answer"],
            "events": piece.table(),
            "audio": f"audio/{iid}.flac",
            "audio_sha256": hashlib.sha256(flac.read_bytes()).hexdigest(),
            "duration_s": round(piece.end() + 1.0, 3),
            "setting": {"instrument": s["instrument"], "gm_program": s["program"], "key": f"{NAMES[s['tonic']]} {s['mode']}",
                        "tempo_bpm": piece.tempo, **q["detail"]},
        })
        print(f"{iid}  {kind:13} {q['variant']:28} {q['answer']}", file=sys.stderr)
    # Present items in a fixed shuffled order, so a system never sees one type in a row.
    rng.shuffle(items)
    with open(out / f"{split}.jsonl", "w") as f:
        for it in items:
            f.write(json.dumps(it) + "\n")
    return items


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--soundfont", required=True)
    ap.add_argument("--seed", required=True, help="public seed (from the task)")
    ap.add_argument("--hidden-seed-file", required=True, type=Path)
    ap.add_argument("--per-type", type=int, default=16)
    ap.add_argument("--controls", type=int, default=4)
    ap.add_argument("--hidden-per-type", type=int, default=6)
    ap.add_argument("--hidden-controls", type=int, default=2)
    a = ap.parse_args()

    if not a.hidden_seed_file.exists():
        a.hidden_seed_file.parent.mkdir(parents=True, exist_ok=True)
        a.hidden_seed_file.write_text(secrets.token_hex(16) + "\n")
        os.chmod(a.hidden_seed_file, 0o600)
    hidden_seed = a.hidden_seed_file.read_text().strip()
    sf2_sha = hashlib.sha256(Path(a.soundfont).read_bytes()).hexdigest()
    a.out.mkdir(parents=True, exist_ok=True)
    pub = build("public", a.seed, a.per_type, a.controls, a.out, a.soundfont, sf2_sha)
    hid = build("hidden", hidden_seed, a.hidden_per_type, a.hidden_controls, a.out, a.soundfont, sf2_sha)
    fs = subprocess.run(["fluidsynth", "--version"], capture_output=True, text=True).stdout.splitlines()[0]
    manifest = {
        "generator": GENERATOR_VERSION,
        "public_seed": a.seed,
        "hidden_seed_sha256": hashlib.sha256(hidden_seed.encode()).hexdigest(),
        "soundfont": {"file": Path(a.soundfont).name, "sha256": sf2_sha},
        "renderer": fs,
        "audio": "FLAC 44.1 kHz 16-bit stereo, no reverb or chorus",
        "items": {"public": len(pub), "hidden": len(hid)},
    }
    (a.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest["items"]))


if __name__ == "__main__":
    main()
