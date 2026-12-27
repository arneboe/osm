"""Called by the bridge: python run.py <function>, input and result as JSON. Curves are base64 of 32 bit floats."""
import base64
import json
import sys

import numpy as np

import signals
import speaker


def floats(text):
    return np.frombuffer(base64.b64decode(text), "<f4").astype(float)


class Trace:
    def __init__(self, data):
        self.frequency = floats(data["frequency"])
        n = len(self.frequency)
        self.step = self.frequency[-1] / (n - 1)
        if n < 1024 or n & (n - 1) or not np.allclose(self.frequency, np.arange(n) * self.step, atol=self.step / 100, rtol=1e-5):
            raise ValueError(f"{data['name']}: this needs a trace measured with a fixed FFT size (mode 12 to 16), not LTW or an import with other points")
        self.z = speaker.response(floats(data["magnitude"]), floats(data["phase"]))
        self.coherence = np.nan_to_num(floats(data["coherence"]))

    def filter(self, data):
        return speaker.dsp_filter(data["rows"], data["delay"], self.frequency)


def traces(data):
    result = [Trace(x) for x in data]
    if any(len(t.z) != len(result[0].z) or abs(t.step - result[0].step) > 1e-6 for t in result):
        raise ValueError("The traces were measured with different FFT sizes or sample rates")
    return result


def positions(d):
    t = traces(d["traces"])
    return speaker.positions([x.z for x in t], t[0].step, d["fmin"], d["fmax"], d["resolution"], d["reference"])


def change(d):
    a, b = traces([d["before"], d["after"]])
    return speaker.change(a.z, b.z, a.coherence, b.coherence, a.filter(d["filterBefore"]), a.filter(d["filterAfter"]), a.step,
                          d["fmin"], d["fmax"], d["resolution"])


def crossover(d):
    low, high, *rest = traces([d["low"], d["high"], *d["positions"]])
    # the filters of the test are always far below the noise somewhere, so the division is limited
    bare = lambda t, f: speaker.direct_sound(t.z, t.step) / np.where(np.abs(f) < 1e-4, 1e-4, f)
    return speaker.crossover([(t.z, t.filter(p["filterLow"]), t.filter(p["filterHigh"])) for t, p in zip(rest, d["positions"])],
                             bare(low, low.filter(d["low"]["filter"])), bare(high, high.filter(d["high"]["filter"])), low.step,
                             d["crossover"], (low.filter(d["plannedLow"]), low.filter(d["plannedHigh"])))


def sub_top(d):
    """The curves contain the settings of the DSP. For planned ones they are divided by the old filter and multiplied by the new."""
    places = d["places"]
    flat = traces([p[k] for p in places for k in ("sub", "top", "both") if p.get(k)])
    result, i = [], 0
    for p in places:
        given = {}
        for k in ("sub", "top", "both"):
            if p.get(k):
                # the delay which is set in OSM moves the curve, but not the sound
                given[k] = flat[i].z * np.exp(-2j * np.pi * flat[i].frequency * p[k]["osmDelay"] / 1000)
                frequency, i = flat[i].frequency, i + 1
        planned = []
        for k in ("sub", "top"):
            z = given[k]
            if "filter" in p[k]:
                then, now = (speaker.dsp_filter(p[k][x]["rows"], p[k][x]["delay"], frequency) for x in ("filter", "planned"))
                z = z * now / np.where(np.abs(then) < 1e-3, 1e-3, then)
            planned.append(z)
        result.append((given["sub"], given["top"], given.get("both"), *planned))
    return speaker.sub_top(result, flat[0].step, d["fmin"], d["fmax"], d["longest"])


def transfer(d):
    mic, reference = floats(d["mic"]), floats(d["reference"])
    t = signals.transfer(mic, reference, d["rate"], d["nfft"], d.get("sweep"), d["calibration"])
    step = d["rate"] / d["nfft"]
    encode = lambda x: base64.b64encode(np.asarray(x, "<f4").tobytes()).decode()
    z = t["z"]
    return dict(frequency=encode(np.arange(len(z)) * step), magnitude=encode(speaker.db(z)), phase=encode(np.degrees(np.angle(z))),
                coherence=encode(t["coherence"]), impulse=None if t["impulse"] is None else encode(t["impulse"]), quality=t["quality"])


def decay(d):
    return signals.decay(floats(d["impulse"]), d["rate"])


def limiter(d):
    return signals.limiter({name: [(floats(s["mic"]), floats(s["reference"])) for s in steps] for name, steps in d["series"].items()})


def sound_level(d):
    return signals.sound_level(d["log"], d["now"], d["correctionA"], d["correctionC"], d["limit"])


def closed_box(d):
    t = Trace(d["trace"])
    return speaker.closed_box(t.z / t.filter(d["filter"]), t.step, d.get("driver"))


def quality(d):
    t = traces(d["snapshots"])
    return speaker.quality(np.array([x.z for x in t]), np.array([x.coherence for x in t]), t[0].step)


def plain(value):
    if isinstance(value, np.generic):
        return value.item()
    raise TypeError(type(value).__name__)


if __name__ == "__main__":
    functions = dict(positions=positions, change=change, crossover=crossover, closed_box=closed_box, quality=quality, sub_top=sub_top,
                     transfer=transfer, decay=decay, limiter=limiter, sound_level=sound_level)
    try:
        result = functions[sys.argv[1]](json.loads(sys.stdin.buffer.read()))
    except ValueError as error:
        print(json.dumps({"error": str(error)}))
    else:
        print(json.dumps({"result": result}, default=plain, allow_nan=False))
