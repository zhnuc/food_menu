"""Find the tempo, the beats and the loudness curve of the song, to place cuts on beats."""
import json
import subprocess
import sys
import numpy as np


SONG = 'music/cozy-kitchen-morning.mp3'
ffmpeg = sys.argv[1]
raw = subprocess.run([ffmpeg, '-v', 'error', '-i', SONG, '-f', 'f32le', '-ac', '1', '-ar', '22050', '-'], capture_output=True).stdout
y = np.frombuffer(raw, dtype=np.float32)
sr = 22050
print(f'{len(y) / sr:.1f}s of audio')

# Loudness per second.
sec = len(y) // sr
rms = np.array([np.sqrt(np.mean(y[i * sr:(i + 1) * sr] ** 2)) for i in range(sec)])
db = 20 * np.log10(rms + 1e-6)
print('loudness (dB) every 4 s:', ' '.join(f'{int(i)}:{db[i]:.0f}' for i in range(0, sec, 4)))

# Onset strength: positive change of the spectral energy per frame.
hop = 512
frames = np.lib.stride_tricks.sliding_window_view(y, 2048)[::hop]
spec = np.abs(np.fft.rfft(frames * np.hanning(2048), axis=1))
flux = np.maximum(0, np.diff(np.log1p(spec), axis=0)).sum(axis=1)
flux = (flux - flux.mean()) / (flux.std() + 1e-9)
fps = sr / hop

# Tempo: strongest periodicity of the onset curve between 70 and 140 BPM.
ac = np.correlate(flux, flux, 'full')[len(flux) - 1:]
lags = np.arange(len(ac)) / fps
best = max(((ac[i], 60 / lags[i]) for i in range(1, len(ac)) if 70 <= 60 / lags[i] <= 140), key=lambda t: t[0])
bpm = best[1]
print(f'tempo about {bpm:.1f} BPM')

# Beat grid: choose the phase that lines up with the most onset energy.
period = 60 / bpm
times = np.arange(len(flux)) / fps
phases = np.linspace(0, period, 60, endpoint=False)
score = [sum(flux[np.argmin(np.abs(times - t))] for t in np.arange(p, times[-1], period)) for p in phases]
phase = phases[int(np.argmax(score))]
beats = np.arange(phase, len(y) / sr, period)
print(f'first beat at {phase:.2f}s, beat length {period:.3f}s')
json.dump({'bpm': float(bpm), 'phase': float(phase), 'period': float(period), 'loudness': [float(v) for v in db]}, open('music/analysis.json', 'w'))
