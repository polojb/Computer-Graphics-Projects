import * as helpers from './helpers.js';
import { parseOBJ } from './obj-loader.js';
Object.assign(window, helpers, { parseOBJ }); // the level files (plain scripts) use createTexture and createAttributeBuffer

const { mat4, vec3 } = glMatrix;

const FIELD_OF_VIEW = 45 * Math.PI / 180;

const INFO = {
	1: 'Level 1: the whole scene is lit with Blinn-Phong: a sun (directional light), a lantern and a wisp (point lights), two uplights (spotlights) and ambient light, on textured surfaces. Pick a time of day, switch lights on and off, or swap the model on the pedestal.',
	2: 'Level 2: sliders, colour pickers and drop-downs for every light, the material of each group of objects, and two textures per surface that you can blend.',
	3: 'Level 3: three fragment shaders swapped with gl.useProgram: realistic, anime cel shading and stained glass (triangle-id colours + edge lines). The toon and stained-glass shaders have their own parameters.',
	4: 'Level 4: a 96-second show. The lights, sky, shaders, camera and a generated score all follow one timeline. Click the ground to send a ripple through the flowers; move the mouse to steer a glowing wisp.',
};

// everything the controls can change. the sliders write to this and frame() reads it
const state = {
	level: 1,
	timeOfDay: 0.0,

	// sun / moon
	sunOn: true, sunColor: '#fff0cc', sunIntensity: 1.2, sunAzimuth: 50, sunElevation: 36,
	// point lights
	lanternOn: true, lanternColor: '#ffb35c', lanternIntensity: 1.0,
	wispOn: false, wispColor: '#7dffd0', wispIntensity: 2.2, pointRange: 9,
	// spotlights
	spotsOn: true, spotColorL: '#ffd9a0', spotColorR: '#8fd0ff', spotIntensity: 1.0, spotInner: 12, spotOuter: 30,
	// ambient and camera
	ambient: 1.0, exposure: 1.0,
	// fog, wind and flowers
	fog: 1.0, wind: 1.0, flowerGlow: 0.0,

	// material of each group of objects
	matTarget: 'statue',
	materials: {
		statue:     { spec: 1.0,  shin: 48 },
		ground:     { spec: 0.06, shin: 10 },
		trees:      { spec: 0.12, shin: 18 },
		adventurer: { spec: 0.2,  shin: 24 },
	},

	// textures
	sculpture: 'hero',        // hero, spot or teapot
	statueTexA: 'patina', statueTexB: 'moss', statueBlend: 0.0,
	groundTexA: 'grass', groundTexB: 'moss', groundBlend: 0.0,
	tile: 1.0,

	// level 3
	effect: 'toon',
	toonBands: 3, toonShadow: '#6a5aa8', rimStrength: 0.9, rimColor: '#ffd9a0',
	edgeWidth: 1.1, edgeColor: '#9ff7ff', facet: 0.8,

	// level 4
	music: false, cinematic: true,
};

let gl, canvas, camera, scene, textures, kit, level4ui;
let programs = {};
let lastNow = 0;
let lastViewProj = mat4.create();

const show = new Levels.level4.Show();
const audio = new Levels.level4.ShowAudio();
const ripples = []; // click ripples: { x, z, t0, s }
const wisp = { pos: vec3.fromValues(-2.5, 1.2, 4.5), target: vec3.fromValues(-2.5, 0, 4.5) };


function showLevel(n) {
	state.level = n;
	for (let i = 1; i <= 4; i++) document.getElementById('tab-L' + i).hidden = i !== n;
	document.querySelectorAll('header button').forEach((b, i) => b.classList.toggle('active', i === n - 1));
	document.getElementById('info').textContent = INFO[n];

	if (n === 4) {
		show.playing = true;
		audio.setPaused(false);
	} else {
		audio.setPaused(true);
		document.getElementById('act').textContent = '';
	}
	if (level4ui) level4ui.update();
}

window.showLevel = showLevel; // the header buttons call this

// the starter's default view is for one small model, so this is a wider view for the whole clearing
function resetCamera() {
	camera.target = vec3.fromValues(0, 2.1, 0);
	camera.azimuth = 0.0;
	camera.elevation = 0.09;
	camera.distance = 14.5;
}

function togglePanel() {
	document.getElementById('panel').classList.toggle('collapsed');
}

function setStatus(text) {
	document.getElementById('status').textContent = text;
}


// shader files can pull in shared code with a line like  //#include lighting.glsl
async function loadSource(file) {
	let text = await loadText('shaders/' + file);
	const names = [...text.matchAll(/\/\/#include\s+(\S+)/g)].map((m) => m[1]);
	const bodies = await Promise.all(names.map((n) => loadText('shaders/' + n)));
	names.forEach((n, i) => {
		text = text.replace(new RegExp('//#include\\s+' + n.replace('.', '\\.')), () => bodies[i]);
	});
	return text;
}

async function loadProgram(vertFile, fragFile) {
	const [vs, fs] = await Promise.all([loadSource(vertFile), loadSource(fragFile)]);
	return { program: createProgram(gl, vs, fs), cache: new Map() };
}

async function main() {
	canvas = document.getElementById('glcanvas');
	gl = getWebGL2Context(canvas);
	setStatus('Loading shaders, models and textures...');

	// compile every program now, so changing the effect later is just gl.useProgram
	const [phong, toon, crystal, spotObj, teapotObj, spotImg, brickImg] = await Promise.all([
		loadProgram('basic.vert', 'basic.frag'),
		loadProgram('basic.vert', 'toon.frag'),
		loadProgram('basic.vert', 'crystal.frag'),
		loadText('models/spot.obj').then(parseOBJ),
		loadText('models/teapot.obj').then(parseOBJ),
		loadImage('models/spot_texture.png'),
		loadImage('models/bricks.png'),
	]);
	programs = { phong, toon, crystal };

	textures = Levels.level1.uploadTextures(gl, { ...Levels.level1.paintAllTextures(), spot: spotImg, bricks: brickImg });
	scene = World.buildScene(gl, { spot: spotObj, teapot: teapotObj });

	gl.enable(gl.DEPTH_TEST);
	gl.depthFunc(gl.LEQUAL);

	camera = new OrbitCamera(canvas);
	camera.reset = resetCamera; // the R key and the Reset view button both call reset()
	camera.reset();
	addMouse();

	// one panel section per level, all built with the toolkit in level2.js
	kit = Levels.level2.createKit(state);
	Levels.level1.buildPanel(kit, document.getElementById('tab-L1'), state);
	Levels.level2.buildPanel(kit, document.getElementById('tab-L2'), state);
	Levels.level3.buildPanel(kit, document.getElementById('tab-L3'), state);
	level4ui = Levels.level4.buildPanel(kit, document.getElementById('tab-L4'), state, { show, audio });

	document.getElementById('reset-view').addEventListener('click', () => camera.reset());
	document.getElementById('hide-panel').addEventListener('click', togglePanel);
	window.addEventListener('keydown', (e) => {
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
		if (e.key >= '1' && e.key <= '4') showLevel(+e.key);
		else if (e.key === 'h' || e.key === 'H') togglePanel();
	});
	kit.sync();
	showLevel(1);

	show.onActChange = flash;
	show.onBeat = () => {
		addRipple((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 5.5, 1);
		audio.chime();
	};

	// handy in the browser console
	window.hollow = { state, show, audio, camera, ripples, kit, ui: { setMode: (m) => showLevel(+String(m).slice(-1)), sync: () => kit.sync() } };

	const tris = scene.objects.reduce((n, o) => n + (o.visible ? (o.count / 3) * Math.max(1, o.instanceCount) : 0), 0);
	setStatus(Math.round(tris).toLocaleString() + ' triangles drawn (grass + flowers are instanced)');

	requestAnimationFrame(render);
}

// uniform helpers. the location is looked up once per program, then remembered
function loc(p, name) {
	let l = p.cache.get(name);
	if (l === undefined) {
		l = gl.getUniformLocation(p.program, name);
		p.cache.set(name, l);
	}
	return l;
}

const U = {
	f(p, n, v)  { const l = loc(p, n); if (l) gl.uniform1f(l, v); },
	i(p, n, v)  { const l = loc(p, n); if (l) gl.uniform1i(l, v); },
	v2(p, n, v) { const l = loc(p, n); if (l) gl.uniform2fv(l, v); },
	v3(p, n, v) { const l = loc(p, n); if (l) gl.uniform3fv(l, v); },
	v4(p, n, v) { const l = loc(p, n); if (l) gl.uniform4fv(l, v); },
	m3(p, n, v) { const l = loc(p, n); if (l) gl.uniformMatrix3fv(l, false, v); },
	m4(p, n, v) { const l = loc(p, n); if (l) gl.uniformMatrix4fv(l, false, v); },
};


// mouse: a click makes a ripple, moving the mouse steers the wisp
function groundPoint(clientX, clientY) {
	// turn the mouse position into a ray, then find where it hits the ground (y = 0)
	const r = canvas.getBoundingClientRect();
	const x = (clientX - r.left) / r.width * 2 - 1;
	const y = 1 - (clientY - r.top) / r.height * 2;

	const inv = mat4.invert(mat4.create(), lastViewProj);
	if (!inv) return null;
	const a = vec3.transformMat4(vec3.create(), [x, y, -1], inv);
	const b = vec3.transformMat4(vec3.create(), [x, y, 1], inv);
	const d = vec3.sub(vec3.create(), b, a);
	if (Math.abs(d[1]) < 1e-5) return null;

	const t = -a[1] / d[1];
	if (t < 0) return null;
	return [a[0] + d[0] * t, 0, a[2] + d[2] * t];
}

function addRipple(x, z, s) {
	ripples.push({ x, z, t0: lastNow, s });
	if (ripples.length > 4) ripples.shift();
}

function addMouse() {
	let down = null;

	canvas.addEventListener('pointerdown', (e) => {
		down = { x: e.clientX, y: e.clientY, t: performance.now() };
		// dragging takes the camera back from the show
		if (state.level === 4 && state.cinematic) {
			state.cinematic = false;
			kit.sync();
		}
	});

	canvas.addEventListener('pointerup', (e) => {
		if (!down) return;
		const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
		const quick = performance.now() - down.t < 450;
		if (moved < 5 && quick && e.button === 0) {
			const g = groundPoint(e.clientX, e.clientY);
			if (g) {
				addRipple(g[0], g[2], 1.2);
				audio.chime();
			}
		}
		down = null;
	});

	canvas.addEventListener('pointermove', (e) => {
		const g = groundPoint(e.clientX, e.clientY);
		if (!g) return;
		// keep the wisp inside the clearing
		const r = Math.hypot(g[0], g[2]);
		const k = r > 11 ? 11 / r : 1;
		wisp.target = vec3.fromValues(g[0] * k, 0, g[2] * k);
	});
}

// white flash when the show changes act
function flash() {
	const f = document.getElementById('flash');
	f.style.transition = 'none';
	f.style.opacity = '0.9';
	void f.offsetWidth;
	f.style.transition = 'opacity 0.7s ease-out';
	f.style.opacity = '0';
}


function bindTex(unit, name) {
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, textures[name] || textures.white);
}

// sets the per-object uniforms and draws it
function drawObject(p, o, L) {
	U.m4(p, 'uModel', o.model);
	U.m3(p, 'uNormalMatrix', o.normalMat);
	U.f(p, 'uSway', o.sway);
	U.f(p, 'uRippleOn', o.isFlower);

	let a = o.texA, b = o.texB, blend = o.blend, tile = o.tile;
	if (o.role === 'statue') {
		a = state.statueTexA; b = state.statueTexB; blend = state.statueBlend; tile = state.tile;
	} else if (o.role === 'ground') {
		a = state.groundTexA; b = state.groundTexB; blend = state.groundBlend; tile = state.tile;
	}
	bindTex(0, a);
	bindTex(1, b);
	U.f(p, 'uBlend', blend);
	U.f(p, 'uTile', tile);
	U.v3(p, 'uTint', o.tint);

	const mat = state.materials[o.matGroup];
	U.f(p, 'uSpecular', mat.spec);
	U.f(p, 'uShininess', mat.shin);
	U.f(p, 'uWrap', o.wrap);
	U.f(p, 'uTwoSided', o.twoSided);
	U.f(p, 'uBaseAO', o.baseAO);
	U.f(p, 'uIsFlower', o.isFlower);

	// lamps and the wisp glow with the colour of their light
	let e = o.emissive;
	if (o.emissiveFrom) {
		const src = { lantern: L.lantern, spot0: L.spot0, spot1: L.spot1, wisp: L.wisp }[o.emissiveFrom];
		e = src.map((v) => v + 0.03);
	}
	U.v3(p, 'uEmissive', e);

	gl.bindVertexArray(o.vao);
	if (!o.instanceCount) {
		// not instanced, so give attributes 5 and 6 constant values
		gl.vertexAttrib4f(5, 0, 0, 0, 1);
		gl.vertexAttrib4f(6, 0, 0, 0, 0);
		gl.drawArrays(gl.TRIANGLES, 0, o.count);
	} else {
		gl.drawArraysInstanced(gl.TRIANGLES, 0, o.count, o.instanceCount);
	}
}

function render(ms) {
	try {
		frame(ms);
	} catch (e) {
		showError(e);
		return;
	}
	requestAnimationFrame(render);
}

function frame(ms) {
	const now = ms / 1000;
	const dt = Math.min(0.05, now - lastNow);
	lastNow = now;
	const time = now % 4096;
	const S = state;

	resizeCanvasToDisplaySize(canvas);
	const W = canvas.width;
	const H = canvas.height;

	// lights: from the sliders, or from the show in level 4
	let L, effect;
	if (S.level === 4) {
		show.update(dt);
		L = show.lights(S, now);
		effect = show.act.effect;
		if (S.cinematic) {
			const c = show.camera();
			camera.azimuth = c.azimuth;
			camera.elevation = c.elevation;
			camera.distance = c.distance;
			camera.target[1] = c.targetY;
		}
	} else {
		L = Levels.level1.manualLights(S);
		effect = S.level === 3 ? S.effect : 'phong';
	}
	if (level4ui) level4ui.update();

	// keep the camera above the ground and its target inside the clearing
	camera.elevation = Math.max(0.02, camera.elevation);
	camera.target[1] = Math.max(0.6, camera.target[1]);
	const rt = Math.hypot(camera.target[0], camera.target[2]);
	if (rt > 8) {
		camera.target[0] *= 8 / rt;
		camera.target[2] *= 8 / rt;
	}

	const view = camera.getViewMatrix();
	const proj = mat4.perspective(mat4.create(), FIELD_OF_VIEW, W / H, 0.2, 160);
	const camPos = camera.getPosition();
	mat4.multiply(lastViewProj, proj, view);

	// the wisp slides toward the mouse
	const k = 1 - Math.exp(-dt * 6);
	wisp.pos[0] += (wisp.target[0] - wisp.pos[0]) * k;
	wisp.pos[2] += (wisp.target[2] - wisp.pos[2]) * k;
	wisp.pos[1] = 1.1 + 0.25 * Math.sin(now * 2.0);

	// the uplights sweep a little during the show
	const aim = S.level === 4 ? [Math.sin(now * 0.45) * 0.7, 2.6 + 0.5 * Math.sin(now * 0.7), 0] : World.SCENE.spotTarget;
	const spotDir = World.SCENE.spotPos.map((p) => vec3.normalize(vec3.create(), vec3.sub(vec3.create(), aim, p)));

	// which sculpture is on the pedestal, and is the wisp showing
	for (const o of scene.objects) {
		if (o.sculpture) o.visible = o.sculpture === S.sculpture;
		if (o.name === 'wisp') o.visible = L.wispOn && L.wisp.some((v) => v > 0.01);
	}

	// 4 ripples, each x, z, age, strength
	const rip = new Float32Array(16);
	ripples.forEach((r, i) => {
		const age = now - r.t0;
		rip.set([r.x, r.z, age, age < 9 ? r.s : 0], i * 4);
	});

	// the background is just the colour of the sky at the horizon
	const bg = L.skyHorizon.map((v) => Math.pow(v * L.exposure, 1 / 2.2));
	gl.viewport(0, 0, W, H);
	gl.clearColor(bg[0], bg[1], bg[2], 1);
	gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

	// everything in the scene, with the fragment shader for this level
	{
		const p = programs[effect];
		gl.useProgram(p.program);
		U.m4(p, 'uView', view);
		U.m4(p, 'uProjection', proj);
		U.v3(p, 'uCamPos', camPos);
		U.f(p, 'uTime', time);
		U.f(p, 'uWind', S.wind);
		U.v4(p, 'uRipples', rip);
		U.f(p, 'uExposure', L.exposure);
		U.f(p, 'uGlow', L.glow);

		// lights
		U.v3(p, 'uSunDir', L.sunDir);
		U.v3(p, 'uSunColor', L.sunColor);
		U.v3(p, 'uPointPos', [...scene.lanternWorld, ...wisp.pos]);
		U.v3(p, 'uPointColor', [...L.lantern, ...L.wisp]);
		U.f(p, 'uPointRange', L.pointRange);
		U.v3(p, 'uSpotPos', World.SCENE.spotPos.flat());
		U.v3(p, 'uSpotDir', [...spotDir[0], ...spotDir[1]]);
		U.v3(p, 'uSpotColor', [...L.spot0, ...L.spot1]);
		U.v2(p, 'uSpotCone', [L.spotInner, L.spotOuter]);
		U.f(p, 'uSpotRange', 14);
		U.v3(p, 'uAmbSky', L.ambSky);
		U.v3(p, 'uAmbGround', L.ambGround);
		U.v3(p, 'uFogColor', L.fogColor);
		U.f(p, 'uFogDensity', L.fogDensity);

		U.i(p, 'uTexA', 0);
		U.i(p, 'uTexB', 1);
		Levels.level3.setUniforms(U, p, S); // the settings of the current effect

		for (const o of scene.objects) if (o.visible) drawObject(p, o, L);
		gl.bindVertexArray(null);
	}
}

main().catch(showError);