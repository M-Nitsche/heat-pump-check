#!/usr/bin/env python3
"""Builds the chat mascot as a Lottie animation: src/components/chat/mascot.json.

A small outdoor heat-pump unit with a face, flat, in the app's colours. One file, one looping
segment per agent state; the app plays the segment that matches the conversation:

  idle       0- 90  gentle bob, a blink, slow fan
  listening 90-150  wide eyes, pulsing status light, sound arcs
  thinking 150-210  eyes look up and around, thought dots, fan pauses
  speaking 210-246  talking mouth, fast fan, small bounce

Every animated value ends its segment where it started (fan turns are multiples of 120°
for three blades), so each segment loops without a jump. Run: python3 scripts/make-mascot.py
"""

import json
from pathlib import Path

FPS = 30
W, H = 220, 170
SEGMENTS = {"idle": (0, 90), "listening": (90, 150), "thinking": (150, 210), "speaking": (210, 246)}
END = 246

# The app's palette (ink, accent, white) plus a soft grey for the idle status light and slate feet.
INK = [0.063, 0.153, 0.173, 1]
ACCENT = [0.271, 0.722, 0.776, 1]
WHITE = [1, 1, 1, 1]
GREY = [0.79, 0.83, 0.86, 1]
SLATE = [0.23, 0.29, 0.35, 1]  # feet: visible on light and dark backgrounds

EASE = {"o": {"x": 0.42, "y": 0}, "i": {"x": 0.58, "y": 1}}
LINEAR = {"o": {"x": 0, "y": 0}, "i": {"x": 1, "y": 1}}


def static(v):
    return {"a": 0, "k": v}


def animated(per_state, ease=EASE):
    """per_state: {state: [(t relative to the segment, value), ...]}; states without keys hold `rest`.

    The last key of a segment sits just before the next segment starts, so the player
    never interpolates across a state boundary.
    """
    keys = []
    for state, (start, end) in SEGMENTS.items():
        for n, (t, v) in enumerate(per_state[state]):
            at = start + t if t < end - start else end - 0.01
            keys.append((at, v if isinstance(v, list) else [v]))
    out = []
    for n, (t, v) in enumerate(keys):
        k = {"t": round(t, 3), "s": v}
        if n < len(keys) - 1:
            k.update(ease)
        out.append(k)
    return {"a": 1, "k": out}


def same(v, states=SEGMENTS):
    """The same value at the start and end of every segment."""
    return {s: [(0, v), (b - a, v)] for s, (a, b) in states.items()}


def tr(p=(0, 0), a=(0, 0), s=None, r=None, o=None):
    return {
        "ty": "tr",
        "p": p if isinstance(p, dict) else static(list(p)),
        "a": static(list(a)),
        "s": s or static([100, 100]),
        "r": r or static(0),
        "o": o or static(100),
        "sk": static(0),
        "sa": static(0),
    }


def group(name, items, transform):
    return {"ty": "gr", "nm": name, "it": items + [transform]}


def fill(c, o=None):
    return {"ty": "fl", "c": c if isinstance(c, dict) else static(c), "o": o or static(100), "r": 1, "bm": 0}


def stroke(c, w, o=None):
    return {"ty": "st", "c": static(c), "o": o or static(100), "w": static(w), "lc": 2, "lj": 2, "bm": 0}


def rect(size, pos=(0, 0), r=0):
    return {"ty": "rc", "d": 1, "s": static(list(size)), "p": static(list(pos)), "r": static(r)}


def ellipse(size, pos=(0, 0)):
    return {"ty": "el", "d": 1, "s": size if isinstance(size, dict) else static(list(size)), "p": static(list(pos))}


def path(vertices, ins, outs, closed=False):
    return {"ty": "sh", "d": 1, "ks": static({"i": ins, "o": outs, "v": vertices, "c": closed})}


def layer(ind, name, shapes, parent=None, ks=None):
    out = {
        "ddd": 0,
        "ind": ind,
        "ty": 4,
        "nm": name,
        "sr": 1,
        "ks": ks or {"o": static(100), "r": static(0), "p": static([0, 0, 0]), "a": static([0, 0, 0]), "s": static([100, 100, 100])},
        "ao": 0,
        "shapes": shapes,
        "ip": 0,
        "op": END,
        "st": 0,
        "bm": 0,
    }
    if parent:
        out["parent"] = parent
    return out


# --- geometry -----------------------------------------------------------------------
FOOT_Y = 138
PIVOT = [110, FOOT_Y]
EYES = [(66, 80), (92, 80)]
MOUTH = (79, 99)
FAN = (146, 84)
LED = (46, 50)

# --- the whole unit bobs, tilts and bounces around its feet ----------------------------
rig_pos = animated(
    {
        "idle": [(0, PIVOT + [0]), (45, [110, FOOT_Y - 2, 0]), (90, PIVOT + [0])],
        "listening": [(0, PIVOT + [0]), (30, [110, FOOT_Y - 1.5, 0]), (60, PIVOT + [0])],
        "thinking": [(0, PIVOT + [0]), (60, PIVOT + [0])],
        "speaking": [(0, PIVOT + [0]), (9, [110, FOOT_Y - 2.5, 0]), (18, PIVOT + [0]), (27, [110, FOOT_Y - 2, 0]), (36, PIVOT + [0])],
    }
)
rig_rot = animated(
    {
        "idle": [(0, 0), (90, 0)],
        "listening": [(0, -2), (30, -1), (60, -2)],
        "thinking": [(0, 0), (12, -4), (48, -4), (60, 0)],
        "speaking": [(0, 0), (36, 0)],
    }
)
rig = {
    "ddd": 0,
    "ind": 1,
    "ty": 3,
    "nm": "rig",
    "sr": 1,
    "ks": {"o": static(0), "r": rig_rot, "p": rig_pos, "a": static(PIVOT + [0]), "s": static([100, 100, 100])},
    "ao": 0,
    "ip": 0,
    "op": END,
    "st": 0,
    "bm": 0,
}

# --- eyes: blink, widen when listening, look around when thinking ----------------------
eye_scale = animated(
    {
        "idle": [(0, [100, 100]), (62, [100, 100]), (65, [100, 10]), (68, [100, 100]), (90, [100, 100])],
        "listening": [(0, [112, 112]), (40, [112, 112]), (43, [112, 12]), (46, [112, 112]), (60, [112, 112])],
        "thinking": [(0, [100, 100]), (60, [100, 100])],
        "speaking": [(0, [100, 100]), (24, [100, 100]), (26, [100, 10]), (28, [100, 100]), (36, [100, 100])],
    }
)


def eye(center):
    look = animated(
        {
            "idle": [(0, list(center)), (90, list(center))],
            "listening": [(0, list(center)), (60, list(center))],
            "thinking": [
                (0, [center[0] + 3, center[1] - 4]),
                (26, [center[0] + 3, center[1] - 4]),
                (32, [center[0] - 3, center[1] - 4]),
                (50, [center[0] - 3, center[1] - 4]),
                (56, [center[0] + 3, center[1] - 4]),
                (60, [center[0] + 3, center[1] - 4]),
            ],
            "speaking": [(0, list(center)), (36, list(center))],
        }
    )
    return group(
        "eye",
        [
            group("shine", [ellipse([3.4, 3.4], (2.2, -3)), fill(WHITE)], tr()),
            group("iris", [ellipse([10, 13]), fill(INK)], tr()),
        ],
        tr(p=look, s=eye_scale),
    )


# --- mouth: a smile most of the time, a talking mouth when speaking ---------------------
def visible_in(*states):
    return animated({s: [(0, 100 if s in states else 0), (b - a, 100 if s in states else 0)] for s, (a, b) in SEGMENTS.items()}, ease={"h": 1})


smile_scale = animated(
    {
        "idle": [(0, [100, 100]), (90, [100, 100])],
        "listening": [(0, [110, 110]), (60, [110, 110])],
        "thinking": [(0, [70, 35]), (60, [70, 35])],
        "speaking": [(0, [100, 100]), (36, [100, 100])],
    }
)
smile = group(
    "smile",
    [path([[-8, 0], [8, 0]], [[0, 0], [-3.5, 5]], [[3.5, 5], [0, 0]]), stroke(INK, 3)],
    tr(p=MOUTH, s=smile_scale, o=visible_in("idle", "listening", "thinking")),
)
talk_size = animated(
    {
        "idle": [(0, [14, 4]), (90, [14, 4])],
        "listening": [(0, [14, 4]), (60, [14, 4])],
        "thinking": [(0, [14, 4]), (60, [14, 4])],
        "speaking": [(0, [14, 5]), (5, [12, 11]), (10, [14, 6]), (16, [11, 12]), (22, [15, 5]), (28, [12, 9]), (36, [14, 5])],
    }
)
talk = group("talk", [ellipse(talk_size), fill(INK)], tr(p=(MOUTH[0], MOUTH[1] + 1), o=visible_in("speaking")))

# --- status light: grey when idle, sky when the assistant is with you -------------------
led_color = animated(same(GREY, {"idle": SEGMENTS["idle"]}) | same(ACCENT, {k: v for k, v in SEGMENTS.items() if k != "idle"}), ease={"h": 1})
led_opacity = animated(
    {
        "idle": [(0, 100), (90, 100)],
        "listening": [(0, 100), (30, 35), (60, 100)],
        "thinking": [(0, 100), (10, 30), (20, 100), (30, 30), (40, 100), (60, 100)],
        "speaking": [(0, 100), (36, 100)],
    }
)
led = group("led", [ellipse([7, 7]), fill(led_color, led_opacity)], tr(p=LED))

# --- fan: three blades turning; whole turns of 120° per segment keep the loops seamless --
fan_turn = animated(
    {
        "idle": [(0, 0), (90, 120)],
        "listening": [(0, 120), (60, 240)],
        "thinking": [(0, 240), (25, 300), (40, 300), (60, 360)],
        "speaking": [(0, 360), (36, 600)],
    },
    ease=LINEAR,
)
blades = group(
    "blades",
    [group(f"blade{n}", [ellipse([11, 24], (0, -13)), fill(ACCENT)], tr(r=static(n * 120))) for n in range(3)],
    tr(p=FAN, r=fan_turn),
)
fan_ring = group("ring", [ellipse([64, 64]), stroke(INK, 3)], tr(p=FAN))
hub = group("hub", [ellipse([10, 10]), fill(INK)], tr(p=FAN))

# --- body and feet ----------------------------------------------------------------------
body = group("body", [rect([160, 104], r=14), fill(WHITE), stroke(INK, 3)], tr(p=(110, 86)))
divider = group("panel line", [path([[106, 50], [106, 122]], [[0, 0], [0, 0]], [[0, 0], [0, 0]]), stroke(INK, 1.5)], tr())
feet = [group(f"foot{n}", [rect([22, 9], r=3), fill(SLATE)], tr(p=(x, FOOT_Y + 4))) for n, x in enumerate((62, 158))]


# --- extras: sound arcs when listening, thought dots when thinking ----------------------
def arc(r):
    k = 1.333 * r
    return path([[0, -r], [0, r]], [[0, 0], [-k, 0]], [[-k, 0], [0, 0]])


def pulse(delay, state="listening", period=30):
    a, b = SEGMENTS[state]
    keys = [(0, 0)]
    t = delay
    while t + period <= b - a:
        keys += [(t, 0), (t + period / 2, 100), (t + period, 0)]
        t += period
    keys.append((b - a, 0))
    per = {s: [(0, 0), (e - st, 0)] for s, (st, e) in SEGMENTS.items()}
    per[state] = keys
    return animated(per)


arcs = [group(f"arc{n}", [arc(r), stroke(ACCENT, 2.5)], tr(p=(24, 86), o=pulse(d))) for n, (r, d) in enumerate([(7, 0), (13, 8)])]


def appear(on):
    a, b = SEGMENTS["thinking"]
    per = {s: [(0, 0), (e - st, 0)] for s, (st, e) in SEGMENTS.items()}
    per["thinking"] = [(0, 0), (on, 0), (on + 4, 100), (48, 100), (54, 0), (b - a, 0)]
    return animated(per)


dots = [group(f"dot{n}", [ellipse([d, d]), fill(ACCENT)], tr(p=pos, o=appear(on))) for n, (pos, d, on) in enumerate([((150, 24), 5, 6), ((162, 16), 7, 16), ((176, 8), 9, 26)])]

layers = [
    layer(10, "thought dots", dots),
    layer(9, "sound arcs", arcs, parent=1),
    layer(8, "eyes", [eye(c) for c in EYES], parent=1),
    layer(7, "mouth", [talk, smile], parent=1),
    layer(6, "status light", [led], parent=1),
    layer(5, "fan", [hub, blades, fan_ring], parent=1),
    layer(4, "body", [divider, body], parent=1),
    layer(3, "feet", feet, parent=1),
    rig,
]

anim = {
    "v": "5.12.0",
    "fr": FPS,
    "ip": 0,
    "op": END,
    "w": W,
    "h": H,
    "nm": "Heat pump buddy",
    "ddd": 0,
    "assets": [],
    "markers": [{"tm": a, "cm": s, "dr": b - a} for s, (a, b) in SEGMENTS.items()],
    "layers": layers,
}

out = Path(__file__).resolve().parent.parent / "src" / "components" / "chat" / "mascot.json"
out.write_text(json.dumps(anim, separators=(",", ":")) + "\n")
print(f"wrote {out} ({out.stat().st_size / 1024:.1f} KB)")
