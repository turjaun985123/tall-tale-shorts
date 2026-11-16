"""audio_dsp.py — the DSP substrate for Tall Tale audio (v7 Slice 1).

Imported by template/tools/mix.py ALONE. The neighbouring tools
audio_recipes.py / music_plan.py / cues_native.py are stdlib-only by stated
contract and must never import this file (this module needs numpy/scipy,
which the sanctioned setup already installs for mix.py — no new dependency).

Contents (Slice 1):
  modal(dur, modes)          decaying-sine mode sums; an FX body as DATA —
                             modes = [(freq, amp, tau), ...] with an optional
                             4th element (freq_end) for an exponential glide.
  resbank(x, modes)          parallel two-pole resonator bank excited by x
                             (the physical-sound engine; creak's future home).
  coloured_noise(d, alpha)   rFFT power-slope noise: alpha 0 = white,
                             1 = pink, 2 = brown. Seeded via the caller's RNG.
  smooth_noise(d, rng)       control-rate smooth random curve in [-1, 1].
  pan_gains(p) / pan(x, p)   constant-power stereo pan, centre-normalised:
                             L^2 + R^2 is constant across p, and the gains at
                             p = 0 are EXACTLY (1.0, 1.0) so centre cues are
                             bit-identical to the pre-v7 linear law at pan 0.

Determinism: every function is a pure function of its arguments; noise
functions take the caller's seeded numpy Generator (mix.py's rng, seed 11)
and draw exactly int(d * SR) standard normals, matching mix.py's noise()
draw count, so inserting a coloured-noise draw never shifts the RNG state
seen by later cues.
"""
import numpy as np
from scipy import signal

SR = 48000


def _tt(d, sr):
    return np.arange(int(d * sr)) / sr


def modal(dur, modes, sr=SR, attack=0.002):
    """Sum of exponentially decaying sinusoids.

    modes: iterable of (freq_hz, amp, tau_s) or (freq_hz, amp, tau_s,
    freq_end_hz). tau is the e-folding decay time (amplitude exp(-t/tau)).
    A gliding mode's phase is the true integral of its exponential glide
    f(t) = f_end + (f0 - f_end) * exp(-3 t / dur) (reaches ~95% of the glide
    by the end of the note). A short linear attack (default 2 ms) keeps the
    onset click-free, matching the house env() shape in mix.py.
    """
    t = _tt(dur, sr)
    x = np.zeros(len(t))
    for m in modes:
        f0, amp, tau = float(m[0]), float(m[1]), float(m[2])
        decay = np.exp(-t / tau) if tau > 0 else np.ones(len(t))
        if len(m) > 3 and float(m[3]) != f0:
            f1 = float(m[3]); k = 3.0 / dur
            phase = 2 * np.pi * (f1 * t + (f0 - f1) * (1 - np.exp(-k * t)) / k)
            x += amp * np.sin(phase) * decay
        else:
            x += amp * np.sin(2 * np.pi * f0 * t) * decay
    if attack > 0 and len(t):
        na = max(1, int(attack * sr))
        x[:na] *= np.linspace(0, 1, na)
    return x


def resbank(x, modes, sr=SR):
    """Parallel bank of two-pole resonators excited by the signal x.

    modes: iterable of (freq_hz, amp, tau_s). Each resonator has transfer
    H(z) = amp * (1 - R) / (1 - 2R cos(theta) z^-1 + R^2 z^-2) with
    R = exp(-1 / (tau * sr)) and theta = 2 pi f / sr, so an impulse excites
    a decaying sinusoid at f with e-folding time tau (unity DC-normalised
    peak gain per mode at resonance is approximately amp for tau >> 1/f).
    Returns the summed bank output, same length as x.
    """
    x = np.asarray(x, dtype=np.float64)
    y = np.zeros(len(x))
    for f, amp, tau in modes:
        R = np.exp(-1.0 / (float(tau) * sr))
        theta = 2 * np.pi * float(f) / sr
        b = [float(amp) * (1 - R)]
        a = [1.0, -2 * R * np.cos(theta), R * R]
        y += signal.lfilter(b, a, x)
    return y


def coloured_noise(d, alpha=1.0, rng=None, sr=SR):
    """Power-slope noise of duration d seconds via rFFT shaping.

    Spectral amplitude scales as f^(-alpha/2): alpha 0 = white, 1 = pink,
    2 = brown. Draws exactly int(d * sr) standard normals from rng (the
    caller's seeded Generator — required), shapes them, and normalises to
    unit RMS so the level is comparable across alpha values.
    """
    if rng is None:
        raise ValueError('coloured_noise needs the caller\'s seeded rng (determinism law)')
    n = int(d * sr)
    w = rng.standard_normal(n)
    if alpha == 0 or n < 4:
        return w
    spec = np.fft.rfft(w)
    freqs = np.fft.rfftfreq(n, 1 / sr)
    scale = np.ones(len(freqs))
    scale[1:] = freqs[1:] ** (-alpha / 2)
    y = np.fft.irfft(spec * scale, n)
    rms = np.sqrt(np.mean(y ** 2) + 1e-12)
    return y / rms


def smooth_noise(d, rng=None, sr=SR, rate=8.0):
    """Smooth control-rate random curve in [-1, 1]: random knots at `rate`
    per second, linearly interpolated to sample rate, scaled so the peak
    is <= 1. For slow parameter wobble, not audio-rate use."""
    if rng is None:
        raise ValueError('smooth_noise needs the caller\'s seeded rng (determinism law)')
    n = int(d * sr)
    nk = max(2, int(d * rate) + 1)
    knots = rng.standard_normal(nk)
    xp = np.linspace(0, n - 1, nk)
    y = np.interp(np.arange(n), xp, knots)
    peak = np.abs(y).max()
    return y / peak if peak > 0 else y


def pan_gains(p):
    """Constant-power pan gains (L, R) for p in [-1, 1] (clamped).

    theta = (p + 1) * pi / 4 sweeps 0..pi/2; gains are cos/sin(theta)
    normalised by their own centre values, so L^2 + R^2 = 2 * (1 +/- 1e-15)
    across the range (constant power) while p = 0 returns exactly
    (1.0, 1.0) — each centre gain is a float divided by itself.
    """
    p = max(-1.0, min(1.0, float(p)))
    theta = (p + 1) * np.pi / 4
    return (float(np.cos(theta) / np.cos(np.pi / 4)),
            float(np.sin(theta) / np.sin(np.pi / 4)))


def pan(x, p):
    """Apply pan_gains(p) to a mono signal -> stereo array (n, 2)."""
    gl, gr = pan_gains(p)
    return np.stack([np.asarray(x) * gl, np.asarray(x) * gr], 1)
