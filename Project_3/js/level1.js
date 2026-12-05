/*
Level 1: light, material and texture
		- Every surface is lit with the Blinn-Phong model: diffuse + specular from a directional light (sun/moon),
			point lights (lantern, mouse wisp), spotlights (two uplights) and ambient light.
		- Surfaces are textured. All textures are painted into <canvas> elements at startup (plus the starter's
			Spot and brick images), so nothing has to be downloaded.
		- The "time of day" presets copy a moment of the Level 4 timeline into the light settings.

The lighting maths itself is in shaders/lighting.glsl; this file decides the light numbers and paints the textures.
*/

window.Levels = window.Levels || {};

(function () {
	// Textures the dropdowns can pick (the keys are the names used by paintAllTextures)
	const TEXTURES = {
		patina: 'Green bronze (patina)',
		marble: 'Marble',
		stone: 'Stone blocks',
		bricks: 'Bricks (starter file)',
		moss: 'Moss',
		grass: 'Grass',
		dirt: 'Dirt',
		cloth: 'Cloth weave',
		checker: 'UV checker',
		spot: 'Spot the cow (starter file)',
	};
	const SCULPTURE_TEXTURE = { hero: 'patina', spot: 'spot', teapot: 'bricks' };

	// ===========================================================================
	// Lights: colours, keyframes and the numbers the renderer needs
	// ===========================================================================

	// ---- colour helpers (the UI uses #rrggbb; shaders want linear RGB)
	function hexToSrgb(hex) {
		const n = parseInt(hex.slice(1), 16);
		return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
	}
	const srgbToLinear = (c) => c.map((v) => Math.pow(v, 2.2));
	const hexToLinear = (hex) => srgbToLinear(hexToSrgb(hex));

	// ---- keyframes for the day/night cycle (Level 4 plays them; Level 1's presets copy one moment)
	// Colours here are sRGB 0..1 (easier to author); they are converted to linear when sampled.
	// el/az = direction of the directional light (sun, or moon at night), in degrees.
	const K = [
		{ u: 0.00, el: 36, az: 50,  sc: [1.0, 0.94, 0.80], si: 1.2, lan: 0.0, spot: 0.0, wisp: 0.0,
			ambS: [0.62, 0.78, 1.0], ambSI: 0.55, ambG: [0.55, 0.66, 0.28], ambGI: 0.35, fog: [0.86, 0.90, 0.74], fogD: 0.012,
			skyT: [0.30, 0.58, 0.95], skyH: [0.84, 0.91, 0.82], night: 0.0, glow: 0.0, shaft: 0.9, exp: 1.0 },
		{ u: 0.22, el: 18, az: 54,  sc: [1.0, 0.80, 0.52], si: 1.4, lan: 0.2, spot: 0.0, wisp: 0.0,
			ambS: [0.70, 0.72, 0.95], ambSI: 0.5, ambG: [0.60, 0.55, 0.25], ambGI: 0.35, fog: [0.97, 0.80, 0.56], fogD: 0.013,
			skyT: [0.36, 0.50, 0.86], skyH: [1.0, 0.78, 0.50], night: 0.0, glow: 0.0, shaft: 0.8, exp: 1.0 },
		{ u: 0.38, el: 5,  az: 58,  sc: [1.0, 0.50, 0.26], si: 1.05, lan: 0.8, spot: 0.5, wisp: 0.4,
			ambS: [0.78, 0.58, 0.88], ambSI: 0.45, ambG: [0.55, 0.35, 0.25], ambGI: 0.3, fog: [0.92, 0.52, 0.40], fogD: 0.02,
			skyT: [0.30, 0.22, 0.52], skyH: [1.0, 0.44, 0.24], night: 0.05, glow: 0.2, shaft: 0.9, exp: 1.0 },
		{ u: 0.49, el: 40, az: -35, sc: [0.52, 0.64, 1.0], si: 0.22, lan: 1.2, spot: 1.1, wisp: 1.0,
			ambS: [0.35, 0.42, 0.85], ambSI: 0.45, ambG: [0.18, 0.2, 0.3], ambGI: 0.3, fog: [0.20, 0.17, 0.34], fogD: 0.02,
			skyT: [0.06, 0.08, 0.26], skyH: [0.34, 0.24, 0.45], night: 0.45, glow: 0.6, shaft: 0.15, exp: 1.0 },
		{ u: 0.60, el: 42, az: -35, sc: [0.55, 0.68, 1.0], si: 0.5, lan: 1.3, spot: 1.4, wisp: 1.4,
			ambS: [0.28, 0.38, 0.80], ambSI: 0.5, ambG: [0.12, 0.16, 0.24], ambGI: 0.3, fog: [0.08, 0.10, 0.22], fogD: 0.02,
			skyT: [0.02, 0.03, 0.10], skyH: [0.08, 0.11, 0.24], night: 1.0, glow: 1.0, shaft: 0.3, exp: 1.2 },
		{ u: 0.82, el: 40, az: -35, sc: [0.55, 0.68, 1.0], si: 0.45, lan: 1.3, spot: 1.4, wisp: 1.4,
			ambS: [0.28, 0.38, 0.80], ambSI: 0.5, ambG: [0.12, 0.16, 0.24], ambGI: 0.3, fog: [0.09, 0.11, 0.24], fogD: 0.02,
			skyT: [0.03, 0.04, 0.13], skyH: [0.14, 0.16, 0.34], night: 0.9, glow: 0.9, shaft: 0.25, exp: 1.2 },
		{ u: 0.90, el: 6,  az: 50,  sc: [1.0, 0.62, 0.55], si: 0.8, lan: 0.9, spot: 0.4, wisp: 0.5,
			ambS: [0.66, 0.60, 0.90], ambSI: 0.45, ambG: [0.45, 0.35, 0.30], ambGI: 0.3, fog: [0.90, 0.60, 0.55], fogD: 0.019,
			skyT: [0.35, 0.40, 0.72], skyH: [1.0, 0.62, 0.55], night: 0.25, glow: 0.35, shaft: 0.8, exp: 1.05 },
		{ u: 0.96, el: 22, az: 50,  sc: [1.0, 0.86, 0.66], si: 1.3, lan: 0.1, spot: 0.0, wisp: 0.0,
			ambS: [0.62, 0.76, 1.0], ambSI: 0.52, ambG: [0.55, 0.65, 0.28], ambGI: 0.35, fog: [0.90, 0.86, 0.70], fogD: 0.016,
			skyT: [0.32, 0.58, 0.95], skyH: [0.90, 0.88, 0.78], night: 0.0, glow: 0.0, shaft: 1.0, exp: 1.0 },
	];
	K.push({ ...K[0], u: 1.0 });

	const smooth = (t) => t * t * (3 - 2 * t);
	const lerp = (a, b, t) => a + (b - a) * t;
	const lerpV = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

	/** Interpolate the keyframes at u in [0,1). Returns values in "UI units" (sRGB colours, degrees). */
	function sampleShow(u) {
		u = ((u % 1) + 1) % 1;
		let i = 0;
		while (i < K.length - 2 && u >= K[i + 1].u) i++;
		const a = K[i], b = K[i + 1], t = smooth((u - a.u) / (b.u - a.u));
		const out = {};
		for (const key of Object.keys(a)) {
			if (key === 'u') continue;
			out[key] = Array.isArray(a[key]) ? lerpV(a[key], b[key], t) : lerp(a[key], b[key], t);
		}
		// blend the light direction as a vector so az wraps nicely
		const dirOf = (k) => { const e = k.el * Math.PI / 180, z = k.az * Math.PI / 180; return [Math.cos(e) * Math.sin(z), Math.sin(e), -Math.cos(e) * Math.cos(z)]; };
		const d = lerpV(dirOf(a), dirOf(b), t);
		const len = Math.hypot(...d);
		out.dir = d.map((v) => v / len);
		out.el = Math.asin(out.dir[1]) * 180 / Math.PI;
		out.az = Math.atan2(out.dir[0], -out.dir[2]) * 180 / Math.PI;
		return out;
	}

	/** The numbers the renderer needs, all in linear colour. */
	function finishLights(P, o) {
		const dir = o.dir;
		const sunLin = o.sunColorLin;
		const sunK = o.sunOn ? o.sunI : 0;
		const sunColor = sunLin.map((v) => v * sunK);
		const night = P.night;
		return {
			sunDir: dir,
			sunColor,
			lantern: o.lanternLin.map((v) => v * o.lantern),
			wisp: o.wispLin.map((v) => v * o.wisp),
			spot0: o.spot0Lin.map((v) => v * o.spot),
			spot1: o.spot1Lin.map((v) => v * o.spot),
			ambSky: srgbToLinear(P.ambS).map((v) => v * P.ambSI * o.ambient),
			ambGround: srgbToLinear(P.ambG).map((v) => v * P.ambGI * o.ambient),
			fogColor: srgbToLinear(P.fog),
			fogDensity: P.fogD * o.fog,
			skyTop: srgbToLinear(P.skyT),
			skyHorizon: srgbToLinear(P.skyH),
			sunGlow: sunLin.map((v) => v * (1 - night) * Math.min(1, sunK)),
			night,
			glow: Math.max(P.glow, o.flowerGlow),
			exposure: P.exp * o.exposure,
			spotInner: Math.cos(o.spotInnerDeg * Math.PI / 180),
			spotOuter: Math.cos(o.spotOuterDeg * Math.PI / 180),
			pointRange: o.pointRange,
			wispOn: o.wispOn,
		};
	}

	/** Levels 1-3: sky/fog/ambient come from the timeline at state.timeOfDay; the lights come from the sliders. */
	function manualLights(s) {
		const P = sampleShow(s.timeOfDay);
		const el = s.sunElevation * Math.PI / 180, az = s.sunAzimuth * Math.PI / 180;
		const dir = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
		return finishLights(P, {
			dir, sunOn: s.sunOn, sunI: s.sunIntensity, sunColorLin: hexToLinear(s.sunColor),
			lantern: s.lanternOn ? s.lanternIntensity : 0, lanternLin: hexToLinear(s.lanternColor),
			wisp: s.wispOn ? s.wispIntensity : 0, wispLin: hexToLinear(s.wispColor), wispOn: s.wispOn,
			spot: s.spotsOn ? s.spotIntensity : 0, spot0Lin: hexToLinear(s.spotColorL), spot1Lin: hexToLinear(s.spotColorR),
			ambient: s.ambient, exposure: s.exposure, fog: s.fog, flowerGlow: s.flowerGlow,
			spotInnerDeg: s.spotInner, spotOuterDeg: s.spotOuter, pointRange: s.pointRange,
		});
	}

	/** Copy a timeline moment into the sliders (used by the preset buttons). */
	function applyPreset(s, u) {
		const P = sampleShow(u);
		s.timeOfDay = u;
		s.sunAzimuth = Math.round(P.az);
		s.sunElevation = Math.round(P.el);
		s.sunColor = '#' + P.sc.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
		s.sunIntensity = +P.si.toFixed(2);
		s.lanternIntensity = +Math.max(P.lan, 0.3).toFixed(2);
		s.spotIntensity = +Math.max(P.spot, 0.3).toFixed(2);
		s.wispOn = P.wisp > 0.3;
		s.flowerGlow = 0;
		s.ambient = 1; s.exposure = 1;
		s.sunOn = true; s.lanternOn = true; s.spotsOn = true;
	}


	// ===========================================================================
	// Textures painted in code
	// ===========================================================================
	// procedural textures, painted into <canvas> elements at startup.
	//
	// Every texture tiles seamlessly (the noise wraps around), so they can REPEAT across big
	// surfaces. Painting them in code means the project needs no image downloads, and the
	// Level 2 UI can still swap and blend between them.


	function mulberry32(a) {
		return function () {
			a |= 0; a = (a + 0x6D2B79F5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	/** Tileable value noise. Lattice is 64x64; `px`,`py` = cells before the pattern repeats. */
	class Noise {
		constructor(seed) {
			const r = mulberry32(seed);
			this.t = new Float32Array(64 * 64);
			for (let i = 0; i < this.t.length; i++) this.t[i] = r();
		}
		at(x, y, px, py = px) {
			const xi = Math.floor(x), yi = Math.floor(y);
			const fx = x - xi, fy = y - yi;
			const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
			const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
			const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
			const t = this.t;
			const a = t[x0 + y0 * 64], b = t[x1 + y0 * 64], c = t[x0 + y1 * 64], d = t[x1 + y1 * 64];
			return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
		}
		/** Fractal noise over texture coords u,v in [0,1): `base` cells at the first octave. */
		fbm(u, v, base, oct = 4) {
			let s = 0, amp = 0.5, f = 1, norm = 0;
			for (let o = 0; o < oct; o++) {
				const c = Math.min(64, base * f);
				s += amp * this.at(u * c, v * c, c);
				norm += amp; amp *= 0.5; f *= 2;
			}
			return s / norm;
		}
	}

	const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
	const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
	const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

	function paint(size, fn) {
		const c = document.createElement('canvas');
		c.width = c.height = size;
		const g = c.getContext('2d');
		const img = g.createImageData(size, size);
		const d = img.data;
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const [r, gg, b] = fn(x / size, y / size);
				const i = (y * size + x) * 4;
				d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
			}
		}
		g.putImageData(img, 0, 0);
		return c;
	}

	/** Returns { name: canvas } for every procedural texture. */
	function paintAllTextures() {
		const n = new Noise(7), n2 = new Noise(19);
		return {
			grass: paint(512, (u, v) => {
				const f = n.fbm(u, v, 4), s = n2.at(u * 48, v * 6, 48, 6), fleck = n2.at(u * 64, v * 64, 64);
				let c = mul(mix([36, 84, 24], [118, 168, 46], f), 0.8 + 0.4 * s);
				if (fleck > 0.86) c = mix(c, [190, 190, 70], 0.5);
				return c;
			}),
			moss: paint(256, (u, v) => {
				const f = n.fbm(u, v, 6, 5), s = n2.at(u * 40, v * 40, 40);
				return mul(mix([26, 58, 22], [88, 132, 44], f), 0.85 + 0.3 * s);
			}),
			dirt: paint(256, (u, v) => {
				const f = n.fbm(u, v, 5), s = n2.at(u * 50, v * 50, 50);
				let c = mix([88, 64, 42], [150, 116, 76], f);
				if (s > 0.8) c = mul(c, 0.6);
				return c;
			}),
			bark: paint(256, (u, v) => {
				const a = n.at(u * 12, v * 3, 12, 3), b = n2.at(u * 24, v * 6, 24, 6);
				return mul(mix([58, 38, 26], [120, 88, 60], 0.25 + 0.75 * b), 0.65 + 0.55 * a);
			}),
			leaves: paint(256, (u, v) => {
				const g = n.fbm(u, v, 10, 3), h = n2.at(u * 40, v * 40, 40);
				let val = 0.64 + 0.36 * g;
				if (h < 0.24) val *= 0.55;
				return [val * 255, val * 255, val * 240];
			}),
			patina: paint(512, (u, v) => {
				const f = n.fbm(u, v, 8), streak = n2.at(u * 20, v * 3, 20, 3), sp = n2.at(u * 64, v * 64, 64);
				const m = sstep(0.14, 0.46, f + 0.3 * (streak - 0.5));
				let c = mix([120, 82, 54], [92, 170, 142], m); // copper -> verdigris
				c = mul(c, 0.82 + 0.3 * sp);
				return c;
			}),
			marble: paint(512, (u, v) => {
				const w = n.fbm(u, v, 3, 4);
				const line = Math.abs(Math.sin((u * 2 + v * 3 + w * 2.5) * Math.PI * 2));
				const vein = Math.pow(1 - line, 14);
				const base = mix([240, 238, 232], [205, 206, 212], n2.fbm(u, v, 6));
				return mix(base, [105, 112, 130], vein * 0.8);
			}),
			stone: paint(512, (u, v) => {
				const rows = 4, r = Math.floor(v * rows), off = (r % 2) * 0.5;
				const mortarV = (v * rows) % 1 < 0.035, mortarU = ((u * 3 + off) % 1) < 0.025;
				const f = n.fbm(u, v, 10), s = n2.at(u * 64, v * 64, 64);
				const blockId = (Math.floor(u * 3 + off) * 7 + r * 13) % 5;
				let c = mul(mix([132, 130, 122], [176, 172, 160], f), 0.88 + 0.22 * s + blockId * 0.015);
				c = mix(c, [92, 120, 70], sstep(0.55, 0.9, n2.fbm(u, v, 5)) * 0.35); // faint moss
				return (mortarV || mortarU) ? mul(c, 0.45) : c;
			}),
			cloth: paint(256, (u, v) => {
				const a = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 48), b = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 48);
				const k = (Math.floor(u * 48) + Math.floor(v * 48)) % 2 ? a : b;
				const val = 205 + 50 * k * (0.6 + 0.4 * n.fbm(u, v, 8));
				return [val, val, val];
			}),
			checker: paint(256, (u, v) => (Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? [236, 236, 230] : [64, 96, 170]),
			white: paint(4, () => [255, 255, 255]),
		};
	}

	/** Upload canvases / images as WebGL textures (mipmaps + anisotropic filtering). */
	function uploadTextures(gl, sources) {
		const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
		const out = {};
		for (const [name, img] of Object.entries(sources)) {
			out[name] = createTexture(gl, img); // helpers.js: mipmaps + REPEAT wrapping
			if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
		}
		return out;
	}


	// ===========================================================================
	// Control panel for this level
	// ===========================================================================
	function buildPanel(k, tab, S) {
		k.heading(tab, 'Time of day');
		const presets = k.group(tab);
		[['Afternoon', 0.0], ['Golden hour', 0.22], ['Sunset', 0.38], ['Night', 0.6]].forEach(([name, u]) =>
			k.button(presets, name, () => { applyPreset(S, u); k.sync(); }));
		k.heading(tab, 'Lights');
		k.ck(tab, 'Sun / moon (directional)', 'sunOn');
		k.ck(tab, 'Lantern (point light)', 'lanternOn');
		k.ck(tab, 'Uplights (spotlights)', 'spotsOn');
		k.note(tab, 'Want more? Level 2 has sliders for everything.');

		// The Model dropdown at the top of the panel: what stands on the pedestal
		const modelSelect = document.getElementById('model-select');
		modelSelect.addEventListener('change', () => {
			S.sculpture = modelSelect.value; S.statueTexA = SCULPTURE_TEXTURE[modelSelect.value]; S.statueBlend = 0; k.sync();
		});
		k.controls.push({ sync() { modelSelect.value = S.sculpture; } });
	}

	window.Levels.level1 = {
		TEXTURES, paintAllTextures, uploadTextures,
		hexToLinear, srgbToLinear, sampleShow, finishLights, manualLights, applyPreset,
		buildPanel,
	};
})();
