/*
Level 4: a show
		- A 96-second timeline of six acts: afternoon -> golden hour -> stained-glass sunset -> blue hour ->
			moonlight -> dawn. One keyframe track drives the sun, sky, fog, ambient light, lantern, uplights,
			the fragment shader (each act picks one, and a white "blink" flash hides the swap) and the camera.
		- A generated Web Audio score (no audio files) follows the same timeline.
		- Interaction: click the ground to send a ripple of light through the flowers; move the mouse and a glowing
			wisp (a point light) follows it. Space pauses, the arrow keys scrub, dragging takes over the camera.

The keyframes and sampleShow() live in level1.js (Level 1's time-of-day presets use the same data).
*/

window.Levels = window.Levels || {};

(function () {
	const { sampleShow, finishLights, hexToLinear, srgbToLinear } = window.Levels.level1;

	const SHOW_DURATION = 96; // seconds

	/** Each act can switch the fragment shader (a bright "blink" flash hides the swap). */
	const ACTS = [
		{ u0: 0.00, u1: 0.23, name: 'Act I · Afternoon',       effect: 'phong' },
		{ u0: 0.23, u1: 0.375, name: 'Act II · Golden hour',   effect: 'toon' },
		{ u0: 0.375, u1: 0.46, name: 'Act III · Sunset shatters', effect: 'crystal' },
		{ u0: 0.46, u1: 0.625, name: 'Act IV · Blue hour',     effect: 'phong' },
		{ u0: 0.625, u1: 0.83, name: 'Act V · Moonlit',  effect: 'toon' },
		{ u0: 0.83, u1: 1.0,  name: 'Act VI · Dawn',           effect: 'toon' },
	];

	class Show {
		constructor() {
			this.t = 0; this.playing = true; this.actIndex = 0;
			this.onActChange = null; this.onBeat = null;
			this._beat = 0;
		}
		get u() { return (this.t / SHOW_DURATION) % 1; }
		get act() { return ACTS[this.actIndex]; }
		restart() { this.t = 0; this._beat = 0; this._syncAct(false); }
		seek(seconds) { this.t = ((seconds % SHOW_DURATION) + SHOW_DURATION) % SHOW_DURATION; this._syncAct(true); }
		_syncAct(fire) {
			const u = this.u;
			const idx = ACTS.findIndex((a) => u >= a.u0 && u < a.u1);
			if (idx !== this.actIndex) { this.actIndex = idx < 0 ? 0 : idx; if (fire && this.onActChange) this.onActChange(this.act); }
		}
		update(dt) {
			if (!this.playing) return;
			this.t += dt;
			if (this.t >= SHOW_DURATION) this.t -= SHOW_DURATION;
			this._syncAct(true);
			// a ripple "beat" every ~2.4 s, a bit faster at night
			this._beat -= dt;
			if (this._beat <= 0) { this._beat = 2.2 + Math.random() * 0.8; if (this.onBeat) this.onBeat(); }
		}
		/** Lights for the current moment. `tSec` is wall-clock time for the little spotlight sweep. */
		lights(state, tSec) {
			const u = this.u;
			const P = sampleShow(u);
			const L = finishLights(P, {
				dir: P.dir, sunOn: true, sunI: P.si, sunColorLin: srgbToLinear(P.sc),
				lantern: P.lan, lanternLin: hexToLinear('#ffb35c'),
				wisp: P.wisp, wispLin: hexToLinear('#7dffd0'), wispOn: P.wisp > 0.05,
				spot: P.spot, spot0Lin: hexToLinear('#ffd9a0'), spot1Lin: hexToLinear('#8fd0ff'),
				ambient: 1, exposure: 1, fog: 1, flowerGlow: 0,
				spotInnerDeg: 12, spotOuterDeg: 30, pointRange: 9,
			});
			return L;
		}
		/** Camera path used when "cinematic camera" is on. */
		camera() {
			const u = this.u, tau = Math.PI * 2;
			return {
				azimuth: 0.5 * Math.sin(tau * u) + 0.12 * Math.sin(tau * u * 3),
				elevation: 0.10 + 0.07 * (0.5 - 0.5 * Math.cos(tau * u * 2)),
				distance: 14 + 2.0 * Math.sin(tau * u * 1.5 + 0.6),
				targetY: 2.2 + 0.4 * Math.sin(tau * u * 2),
			};
		}
	}


	// ===========================================================================
	// Music: a small generative score made with the Web Audio API
	// ===========================================================================
	const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

	// chord = MIDI notes
	const DAY   = [[50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 54, 59], [45, 52, 57, 61]]; // D  Bm7  Gmaj7  A
	const GLASS = [[47, 54, 59, 62], [43, 50, 55, 59], [52, 55, 59, 62], [45, 52, 57, 61]]; // Bm  G  Em7  A
	const NIGHT = [[47, 54, 57, 61, 64], [43, 50, 54, 59, 62], [50, 57, 62, 66], [45, 52, 57, 62]]; // Bm9 Gmaj7 D A(sus)
	const PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86]; // D major pentatonic

	class ShowAudio {
		constructor() {
			this.ctx = null; this.active = false; this.u = 0;
			this.timer = null; this.nextT = 0; this.step = 0;
			this.stepLen = 60 / 75 / 2;        // 75 bpm, eighth notes
		}

		async enable() {
			if (!this.ctx) {
				const AC = window.AudioContext || window.webkitAudioContext;
				if (!AC) return false;
				this.ctx = new AC();
				const c = this.ctx;
				this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(c.destination);
				this.bus = c.createGain(); this.bus.connect(this.master);
				// reverb: convolve with a generated, decaying noise burst
				const len = Math.floor(c.sampleRate * 3.0), ir = c.createBuffer(2, len, c.sampleRate);
				for (let ch = 0; ch < 2; ch++) {
					const d = ir.getChannelData(ch);
					for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
				}
				const verb = c.createConvolver(); verb.buffer = ir;
				const wet = c.createGain(); wet.gain.value = 0.45;
				this.bus.connect(verb); verb.connect(wet); wet.connect(this.master);
				// echo for the plucks
				this.echo = c.createDelay(1.0); this.echo.delayTime.value = 0.6;
				const fb = c.createGain(); fb.gain.value = 0.32;
				this.echo.connect(fb); fb.connect(this.echo); this.echo.connect(this.bus);
			}
			await this.ctx.resume();
			this.active = true;
			this.nextT = this.ctx.currentTime + 0.15;
			if (!this.timer) this.timer = setInterval(() => this._tick(), 90);
			return true;
		}
		disable() { this.active = false; if (this.ctx) this.ctx.suspend(); }
		setPaused(p) { if (!this.ctx || !this.active) return; p ? this.ctx.suspend() : this.ctx.resume(); }

		_progression() {
			const u = this.u;
			if (u < 0.375 || u >= 0.83) return DAY;
			if (u < 0.46) return GLASS;
			return NIGHT;
		}

		_tick() {
			if (!this.active || this.ctx.state !== 'running') return;
			while (this.nextT < this.ctx.currentTime + 0.35) {
				this._step(this.step++, this.nextT);
				this.nextT += this.stepLen;
			}
		}

		_step(n, t) {
			const prog = this._progression();
			const bar = Math.floor(n / 8), s = n % 8;
			const chord = prog[bar % prog.length];
			const u = this.u, night = u > 0.46 && u < 0.83, glass = u >= 0.375 && u < 0.46;
			if (s === 0) {
				chord.forEach((m, i) => this._pad(midi(m), t + i * 0.04, 3.6));
				this._bass(midi(chord[0] - 12), t, 3.0);
			}
			const pattern = glass ? [0, 1, 2, 3, 4, 5, 6, 7] : night ? [0, 3, 6] : [0, 2, 3, 5, 6];
			if (pattern.includes(s)) {
				const tones = PENTA.filter((m) => chord.some((c) => (m - c) % 12 === 0) || Math.random() < 0.35);
				const pool = tones.length ? tones : PENTA;
				const m = pool[Math.floor(Math.random() * pool.length)] + (glass ? 12 : 0);
				this._pluck(midi(m), t, glass ? 0.07 : 0.1, glass);
			}
		}

		_pad(f, t, dur) {
			const c = this.ctx;
			const g = c.createGain(), lp = c.createBiquadFilter();
			lp.type = 'lowpass'; lp.frequency.value = 900 + (this.u > 0.46 && this.u < 0.83 ? 500 : 900);
			g.gain.setValueAtTime(0, t);
			g.gain.linearRampToValueAtTime(0.05, t + 1.2);
			g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.5);
			for (const det of [-7, 6]) {
				const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
				o.connect(lp); o.start(t); o.stop(t + dur + 1.6);
			}
			lp.connect(g); g.connect(this.bus);
		}

		_bass(f, t, dur) {
			const c = this.ctx, o = c.createOscillator(), g = c.createGain();
			o.type = 'sine'; o.frequency.value = f;
			g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.3);
			g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
			o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.1);
		}

		_pluck(f, t, vol, bright) {
			const c = this.ctx, o = c.createOscillator(), g = c.createGain();
			o.type = bright ? 'sine' : 'triangle'; o.frequency.value = f;
			g.gain.setValueAtTime(0, t);
			g.gain.linearRampToValueAtTime(vol, t + 0.01);
			g.gain.exponentialRampToValueAtTime(0.0001, t + (bright ? 1.4 : 0.9));
			o.connect(g); g.connect(this.bus); g.connect(this.echo);
			o.start(t); o.stop(t + 1.6);
		}

		/** Bell sound for a ripple (pitch from the pentatonic scale). */
		chime() {
			if (!this.active || !this.ctx || this.ctx.state !== 'running') return;
			const c = this.ctx, t = c.currentTime + 0.01, f = midi(PENTA[3 + Math.floor(Math.random() * 7)] + 12);
			for (const [mult, vol] of [[1, 0.09], [2.01, 0.04], [3.99, 0.015]]) {
				const o = c.createOscillator(), g = c.createGain();
				o.type = 'sine'; o.frequency.value = f * mult;
				g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
				o.connect(g); g.connect(this.bus); g.connect(this.echo); o.start(t); o.stop(t + 2.3);
			}
		}
	}


	// ===========================================================================
	// Control panel for this level
	// ===========================================================================
	/** Returns { update() }: main.js calls it every frame to move the slider and show the act name. */
	function buildPanel(k, t, S, hooks) {
		const { show, audio } = hooks;
		const row = k.group(t);
		const playBtn = k.button(row, 'Pause', () => { show.playing = !show.playing; audio.setPaused(!show.playing); update(); }, 'primary');
		k.button(row, 'Restart', () => { show.restart(); });
		k.slider(t, 'Timeline (s)', 0, SHOW_DURATION, 0.5, () => show.t, (v) => show.seek(v));
		k.check(t, 'Music ♪ (click to start audio)', () => S.music, async (v) => {
			S.music = v;
			if (v) { const ok = await audio.enable(); if (!ok) { S.music = false; k.sync(); } else audio.setPaused(!show.playing); }
			else audio.disable();
		});
		k.ck(t, 'Cinematic camera (drag to take over)', 'cinematic');
		k.heading(t, 'Interact during the show');
		const ul = k.el('ul', { class: 'help' });
		['Click the ground: a ripple of light runs through the flowers (and rings a bell).',
		 'Move the mouse: a glowing wisp follows it and lights the flowers.',
		 'Space: pause / play · ← → : scrub ±4 s · 1-4: switch level · H: hide this panel.',
		].forEach((text) => ul.append(k.el('li', {}, text)));
		t.append(ul);

		const slider = t.querySelector('input[type=range]');
		const actLabel = document.getElementById('act');
		function update() {
			playBtn.textContent = show.playing ? 'Pause' : 'Play';
			if (document.activeElement !== slider) slider.value = show.t;
			const out = slider.parentElement.querySelector('output'); if (out) out.textContent = Math.round(show.t);
			actLabel.textContent = S.level === 4 ? show.act.name : '';
		}

		window.addEventListener('keydown', (e) => {
			if (S.level !== 4 || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
			if (e.key === ' ') { e.preventDefault(); playBtn.click(); }
			else if (e.key === 'ArrowRight') { e.preventDefault(); show.seek(show.t + 4); }
			else if (e.key === 'ArrowLeft') { e.preventDefault(); show.seek(show.t - 4); }
		});
		return { update };
	}

	window.Levels.level4 = { SHOW_DURATION, ACTS, Show, ShowAudio, buildPanel };
})();
