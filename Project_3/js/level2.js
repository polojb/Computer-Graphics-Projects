/*
Level 2: a user interface for the lights, material and textures
		- Sliders, colour pickers and checkboxes for every light: colour, intensity, direction, cone angles, range.
		- Material controls (specular strength and shininess) for each group of objects.
		- Pick two textures per surface and blend between them.

Every control just reads and writes one field of the shared `state` object (made in main.js).
Each frame the renderer reads `state`, so a slider needs no other wiring.
*/

window.Levels = window.Levels || {};

(function () {
	/** Small toolkit that builds a labelled control and keeps it in step with `state`. Used by all four levels. */
	function createKit(S) {
		const controls = []; // every control registers a sync() here
		const sync = () => controls.forEach((c) => c.sync()); // push `state` values back into the controls

		function el(tag, attrs = {}, text) {
			const e = document.createElement(tag);
			for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
			if (text !== undefined) e.textContent = text;
			return e;
		}
		const fmt = (v, step) => (step >= 1 ? String(Math.round(v)) : v.toFixed(step >= 0.1 ? 1 : 2));

		function slider(tab, label, min, max, step, get, set) {
			const row = el('label', { class: 'row' });
			const name = el('span', {}, label), out = el('output'), input = el('input', { type: 'range', min, max, step });
			input.addEventListener('input', () => { set(parseFloat(input.value)); out.textContent = fmt(get(), step); });
			controls.push({ sync() { input.value = get(); out.textContent = fmt(get(), step); } });
			row.append(name, input, out); tab.append(row);
		}
		function color(tab, label, get, set) {
			const row = el('label', { class: 'row color' });
			const input = el('input', { type: 'color' });
			input.addEventListener('input', () => set(input.value));
			controls.push({ sync() { input.value = get(); } });
			row.append(el('span', {}, label), input); tab.append(row);
		}
		function check(tab, label, get, set) {
			const row = el('label', { class: 'row check' });
			const input = el('input', { type: 'checkbox' });
			input.addEventListener('change', () => set(input.checked));
			controls.push({ sync() { input.checked = !!get(); } });
			row.append(input, el('span', {}, label)); tab.append(row);
		}
		function select(tab, label, options, get, set) {
			const row = el('label', { class: 'row select' });
			const input = el('select');
			for (const [v, name] of Object.entries(options)) input.append(el('option', { value: v }, name));
			input.addEventListener('change', () => set(input.value));
			controls.push({ sync() { input.value = get(); } });
			row.append(el('span', {}, label), input); tab.append(row);
		}
		function button(tab, label, fn, cls = '') {
			const b = el('button', { type: 'button', class: cls }, label);
			b.addEventListener('click', fn);
			tab.append(b);
			return b;
		}
		const heading = (tab, text) => tab.append(el('h3', {}, text));
		const note = (tab, text) => tab.append(el('p', { class: 'note' }, text));
		const group = (tab) => { const g = el('div', { class: 'btnrow' }); tab.append(g); return g; };

		// shortcuts for "control bound to state[key]"
		const S_ = (key) => [() => S[key], (v) => { S[key] = v; }];
		const sl = (tab, label, key, min, max, step) => slider(tab, label, min, max, step, ...S_(key));
		const co = (tab, label, key) => color(tab, label, ...S_(key));
		const ck = (tab, label, key) => check(tab, label, ...S_(key));

		return { el, slider, color, check, select, button, heading, note, group, sl, co, ck, controls, sync };
	}

	function buildPanel(k, t, S) {
		const TEXTURES = window.Levels.level1.TEXTURES;

		k.heading(t, 'Sun / moon (directional)');
		k.ck(t, 'On', 'sunOn'); k.co(t, 'Colour', 'sunColor');
		k.sl(t, 'Intensity', 'sunIntensity', 0, 3, 0.05);
		k.sl(t, 'Direction (azimuth °)', 'sunAzimuth', -180, 180, 1);
		k.sl(t, 'Height (elevation °)', 'sunElevation', 3, 85, 1);
		k.heading(t, 'Point lights');
		k.ck(t, 'Lantern on', 'lanternOn'); k.co(t, 'Lantern colour', 'lanternColor'); k.sl(t, 'Lantern intensity', 'lanternIntensity', 0, 4, 0.05);
		k.ck(t, 'Mouse wisp on (move the mouse!)', 'wispOn'); k.co(t, 'Wisp colour', 'wispColor'); k.sl(t, 'Wisp intensity', 'wispIntensity', 0, 5, 0.05);
		k.sl(t, 'Light range (m)', 'pointRange', 2, 20, 0.5);
		k.heading(t, 'Spotlights');
		k.ck(t, 'Uplights on', 'spotsOn'); k.co(t, 'Left colour', 'spotColorL'); k.co(t, 'Right colour', 'spotColorR');
		k.sl(t, 'Intensity', 'spotIntensity', 0, 4, 0.05);
		k.sl(t, 'Inner cone (°)', 'spotInner', 2, 40, 1); k.sl(t, 'Outer cone (°)', 'spotOuter', 5, 60, 1);
		k.heading(t, 'Ambient + camera');
		k.sl(t, 'Ambient light', 'ambient', 0, 2.5, 0.05); k.sl(t, 'Exposure', 'exposure', 0.4, 2.5, 0.05);
		k.slider(t, 'Time of day (sky)', 0, 1, 0.005, () => S.timeOfDay, (v) => { S.timeOfDay = v; });

		k.heading(t, 'Material (Blinn-Phong)');
		k.select(t, 'Edit material of', { statue: 'Statue + pedestal', ground: 'Ground, grass, flowers', trees: 'Trees', adventurer: 'Adventurer' },
			() => S.matTarget, (v) => { S.matTarget = v; k.sync(); });
		k.slider(t, 'Specular strength (matte ↔ shiny)', 0, 3, 0.02, () => S.materials[S.matTarget].spec, (v) => { S.materials[S.matTarget].spec = v; });
		k.slider(t, 'Shininess (broad ↔ tight highlight)', 2, 200, 1, () => S.materials[S.matTarget].shin, (v) => { S.materials[S.matTarget].shin = v; });

		k.heading(t, 'Textures');
		k.select(t, 'Statue texture A', TEXTURES, () => S.statueTexA, (v) => { S.statueTexA = v; });
		k.select(t, 'Statue texture B', TEXTURES, () => S.statueTexB, (v) => { S.statueTexB = v; });
		k.sl(t, 'Blend A → B', 'statueBlend', 0, 1, 0.01);
		k.select(t, 'Ground texture A', TEXTURES, () => S.groundTexA, (v) => { S.groundTexA = v; });
		k.select(t, 'Ground texture B', TEXTURES, () => S.groundTexB, (v) => { S.groundTexB = v; });
		k.sl(t, 'Blend A → B', 'groundBlend', 0, 1, 0.01);
		k.sl(t, 'Texture tiling', 'tile', 0.25, 4, 0.05);

		k.heading(t, 'Atmosphere');
		k.sl(t, 'Fog', 'fog', 0, 3, 0.05); k.sl(t, 'Wind', 'wind', 0, 3, 0.05); k.sl(t, 'Flower glow', 'flowerGlow', 0, 1, 0.02);
	}

	window.Levels.level2 = { createKit, buildPanel };
})();
