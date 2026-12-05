// scene.js — the world: the statue, the adventurer, the forest, the flowers and the grass.
//
// Nothing here is loaded from a model file. Every object is built from a few primitive
// shapes (box, cylinder, sphere, icosphere), each placed with a model matrix and merged into one
// mesh by MeshBuilder (the same idea as Project 2, where everything was a cube).
//
//   Part 1  geometry   the primitive shapes and MeshBuilder
//   Part 2  scene      builds each object, scatters the flowers and grass, uploads everything to the GPU
//
// main.js calls World.buildScene(gl, models) once at startup.

(function () {
	const { mat3, mat4, vec3, quat } = glMatrix;

	function mulberry32(a) { // small seeded random number generator: same forest every load
		return function () {
			a |= 0; a = (a + 0x6D2B79F5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}
	const clamp01 = (x) => Math.min(1, Math.max(0, x));
	const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

	// =============================================================================
	// PART 1 — GEOMETRY
	// =============================================================================

	/** Build a model matrix: translate * rotateY * rotateX * rotateZ * scale. Angles in radians. */
	function xf(t = [0, 0, 0], r = [0, 0, 0], s = 1) {
		const m = mat4.create();
		mat4.translate(m, m, t);
		mat4.rotateY(m, m, r[1]);
		mat4.rotateX(m, m, r[0]);
		mat4.rotateZ(m, m, r[2]);
		mat4.scale(m, m, typeof s === 'number' ? [s, s, s] : s);
		return m;
	}

	/** Matrix that stands a +Y cylinder of length `len` between points a and b. */
	function limb(a, b) {
		const d = vec3.sub(vec3.create(), b, a);
		const len = vec3.length(d);
		vec3.scale(d, d, 1 / len);
		const q = quat.rotationTo(quat.create(), [0, 1, 0], d);
		return { m: mat4.fromRotationTranslation(mat4.create(), q, a), len };
	}

	// -----------------------------------------------------------------------------
	// Chunks
	// -----------------------------------------------------------------------------

	/** Axis-aligned box centred on the origin. UVs are in "texture units" (size / texM). */
	function boxChunk(w, h, d, texM = 1) {
		const x = w / 2, y = h / 2, z = d / 2;
		const faces = [
			{ n: [0, 0, 1],  v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]], su: w, sv: h },
			{ n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]], su: w, sv: h },
			{ n: [1, 0, 0],  v: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]], su: d, sv: h },
			{ n: [-1, 0, 0], v: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]], su: d, sv: h },
			{ n: [0, 1, 0],  v: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]], su: w, sv: d },
			{ n: [0, -1, 0], v: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]], su: w, sv: d },
		];
		const c = { pos: [], nrm: [], uv: [], idx: [] };
		for (const f of faces) {
			const b = c.pos.length / 3;
			const uvs = [[0, 0], [f.su / texM, 0], [f.su / texM, f.sv / texM], [0, f.sv / texM]];
			f.v.forEach((p, i) => { c.pos.push(...p); c.nrm.push(...f.n); c.uv.push(...uvs[i]); });
			c.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
		}
		return c;
	}

	/**
	 * Cylinder / cone frustum standing on y = 0 and growing up to y = h.
	 * rb = bottom radius, rt = top radius. radial(angle, t) can wobble the radius (cloth folds, bark).
	 */
	function cylChunk(rb, rt, h, seg = 12, o = {}) {
		const { capTop = false, capBot = false, radial = null, rings = 1, texM = 1 } = o;
		const c = { pos: [], nrm: [], uv: [], idx: [] };
		const slope = (rb - rt) / h;
		for (let j = 0; j <= rings; j++) {
			const t = j / rings;
			const r0 = rb + (rt - rb) * t;
			for (let i = 0; i <= seg; i++) {
				const a = (i / seg) * Math.PI * 2;
				const r = radial ? r0 * radial(a, t) : r0;
				const cs = Math.cos(a), sn = Math.sin(a);
				c.pos.push(r * cs, t * h, r * sn);
				const l = Math.hypot(cs, slope, sn);
				c.nrm.push(cs / l, slope / l, sn / l);
				c.uv.push((i / seg) * (2 * Math.PI * Math.max(rb, 0.05)) / texM, (t * h) / texM);
			}
		}
		for (let j = 0; j < rings; j++) {
			for (let i = 0; i < seg; i++) {
				const a = j * (seg + 1) + i, b = a + 1, cc = a + seg + 1, d = cc + 1;
				c.idx.push(a, cc, b, b, cc, d);
			}
		}
		const cap = (y, r, ny) => {
			const b = c.pos.length / 3;
			c.pos.push(0, y, 0); c.nrm.push(0, ny, 0); c.uv.push(0.5, 0.5);
			for (let i = 0; i <= seg; i++) {
				const a = (i / seg) * Math.PI * 2;
				c.pos.push(r * Math.cos(a), y, r * Math.sin(a)); c.nrm.push(0, ny, 0);
				c.uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
			}
			for (let i = 0; i < seg; i++) c.idx.push(b, b + 1 + i, b + 2 + i);
		};
		if (capTop) cap(h, rt, 1);
		if (capBot) cap(0, rb, -1);
		return c;
	}

	/** UV sphere with smooth normals. */
	function sphereChunk(r = 1, rings = 10, seg = 16) {
		const c = { pos: [], nrm: [], uv: [], idx: [] };
		for (let i = 0; i <= rings; i++) {
			const phi = (i / rings) * Math.PI;
			for (let j = 0; j <= seg; j++) {
				const th = (j / seg) * Math.PI * 2;
				const x = Math.sin(phi) * Math.cos(th), y = Math.cos(phi), z = Math.sin(phi) * Math.sin(th);
				c.pos.push(x * r, y * r, z * r); c.nrm.push(x, y, z); c.uv.push(j / seg, i / rings);
			}
		}
		for (let i = 0; i < rings; i++) {
			for (let j = 0; j < seg; j++) {
				const a = i * (seg + 1) + j, b = a + 1, cc = a + seg + 1, d = cc + 1;
				c.idx.push(a, cc, b, b, cc, d);
			}
		}
		return c;
	}

	/** Icosphere (radius ~1). disp(dir) can bump the surface; normals stay radial = soft look. */
	function icoChunk(subdiv = 2, disp = null, texM = 3) {
		const t = (1 + Math.sqrt(5)) / 2;
		const norm = (v) => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
		const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
							 [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
		let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4],
						 [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8],
						 [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
		const cache = new Map();
		const mid = (a, b) => {
			const k = a < b ? `${a}_${b}` : `${b}_${a}`;
			if (cache.has(k)) return cache.get(k);
			V.push(norm([V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]]));
			cache.set(k, V.length - 1);
			return V.length - 1;
		};
		for (let s = 0; s < subdiv; s++) {
			const nf = [];
			for (const [a, b, c] of F) {
				const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
				nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
			}
			F = nf;
		}
		const c = { pos: [], nrm: [], uv: [], idx: [] };
		for (const d of V) {
			const k = disp ? disp(d) : 1;
			c.pos.push(d[0] * k, d[1] * k, d[2] * k);
			c.nrm.push(d[0], d[1], d[2]);
			c.uv.push((d[0] * k + d[1] * 0.5) * 1.5 / texM * 3, (d[2] * k + d[1] * 0.5) * 1.5 / texM * 3);
		}
		for (const f of F) c.idx.push(f[0], f[1], f[2]);
		return c;
	}

	/** Flat horizontal grid centred on the origin, facing up. UVs in "texture units" (metres / texM). */
	function gridChunk(sx, sz, nx, nz, texM = 4) {
		const c = { pos: [], nrm: [], uv: [], idx: [] };
		for (let j = 0; j <= nz; j++) {
			for (let i = 0; i <= nx; i++) {
				const x = (i / nx - 0.5) * sx, z = (j / nz - 0.5) * sz;
				c.pos.push(x, 0, z); c.nrm.push(0, 1, 0); c.uv.push(x / texM, z / texM);
			}
		}
		for (let j = 0; j < nz; j++) {
			for (let i = 0; i < nx; i++) {
				const a = j * (nx + 1) + i, b = a + 1, cc = a + nx + 1, d = cc + 1;
				c.idx.push(a, cc, b, b, cc, d);
			}
		}
		return c;
	}

	// -----------------------------------------------------------------------------
	// MeshBuilder
	// -----------------------------------------------------------------------------

	class MeshBuilder {
		constructor() { this.pos = []; this.nrm = []; this.uv = []; this.flag = []; this.col = []; this.idx = []; }

		/**
		 * Add a chunk transformed by matrix m.
		 * o.color: [r,g,b] or fn(worldPos, worldNormal, localPos) -> [r,g,b]   (per-vertex colour)
		 * o.flag:  number   or fn(worldPos, worldNormal, localPos) -> number   (per-vertex "flag" attribute)
		 */
		add(chunk, m = mat4.create(), o = {}) {
			const nm = mat3.normalFromMat4(mat3.create(), m) || mat3.create();
			const base = this.pos.length / 3;
			const lp = vec3.create(), wp = vec3.create(), ln = vec3.create(), wn = vec3.create();
			for (let i = 0; i < chunk.pos.length / 3; i++) {
				vec3.set(lp, chunk.pos[3 * i], chunk.pos[3 * i + 1], chunk.pos[3 * i + 2]);
				vec3.transformMat4(wp, lp, m);
				vec3.set(ln, chunk.nrm[3 * i], chunk.nrm[3 * i + 1], chunk.nrm[3 * i + 2]);
				vec3.transformMat3(wn, ln, nm);
				vec3.normalize(wn, wn);
				this.pos.push(wp[0], wp[1], wp[2]);
				this.nrm.push(wn[0], wn[1], wn[2]);
				this.uv.push(chunk.uv[2 * i], chunk.uv[2 * i + 1]);
				const c = typeof o.color === 'function' ? o.color(wp, wn, lp) : (o.color || [1, 1, 1]);
				const f = typeof o.flag === 'function' ? o.flag(wp, wn, lp) : (o.flag ?? 0);
				this.col.push(c[0], c[1], c[2]);
				this.flag.push(f);
			}
			for (const k of chunk.idx) this.idx.push(base + k);
			return this;
		}

		/** Add one triangle with per-corner colours / flags (used for grass blades and petals). */
		tri(p, c, f, n = null) {
			if (!n) {
				const e1 = vec3.sub(vec3.create(), p[1], p[0]), e2 = vec3.sub(vec3.create(), p[2], p[0]);
				n = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), e1, e2));
			}
			const b = this.pos.length / 3;
			for (let i = 0; i < 3; i++) {
				this.pos.push(...p[i]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(0, 0);
				this.col.push(...c[i]); this.flag.push(f[i]);
			}
			this.idx.push(b, b + 1, b + 2);
			return this;
		}

		/** De-index into flat typed arrays ready for gl.drawArrays. */
		build() {
			const n = this.idx.length;
			const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
			const uvs = new Float32Array(n * 2), flags = new Float32Array(n), colors = new Float32Array(n * 3);
			for (let i = 0; i < n; i++) {
				const s = this.idx[i];
				for (let k = 0; k < 3; k++) {
					positions[i * 3 + k] = this.pos[s * 3 + k];
					normals[i * 3 + k] = this.nrm[s * 3 + k];
					colors[i * 3 + k] = this.col[s * 3 + k];
				}
				uvs[i * 2] = this.uv[s * 2]; uvs[i * 2 + 1] = this.uv[s * 2 + 1];
				flags[i] = this.flag[s];
			}
			return { positions, normals, uvs, flags, colors, vertexCount: n };
		}
	}

	/** Turn a parsed OBJ (from obj-loader.js) into the same de-indexed layout, scaled so its lowest point rests at y = baseY. */
	function meshFromOBJ(obj, scale, baseY, flagHeight = 4.3) {
		const n = obj.indices.length;
		let minY = Infinity;
		for (let i = 1; i < obj.positions.length; i += 3) minY = Math.min(minY, obj.positions[i]);
		const lift = baseY - minY * scale;
		const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
		const uvs = new Float32Array(n * 2), flags = new Float32Array(n), colors = new Float32Array(n * 3).fill(1);
		for (let i = 0; i < n; i++) {
			const s = obj.indices[i];
			positions[i * 3] = obj.positions[s * 3] * scale;
			positions[i * 3 + 1] = obj.positions[s * 3 + 1] * scale + lift;
			positions[i * 3 + 2] = obj.positions[s * 3 + 2] * scale;
			normals.set(obj.normals.subarray(s * 3, s * 3 + 3), i * 3);
			uvs.set(obj.uvs.subarray(s * 2, s * 2 + 2), i * 2);
			flags[i] = Math.min(1, Math.max(0, positions[i * 3 + 1] / flagHeight));
		}
		return { positions, normals, uvs, flags, colors, vertexCount: n };
	}


	// =============================================================================
	// PART 2 — THE SCENE
	// =============================================================================
	// Assembles "The Hero's Hollow": a forest clearing with a hero statue
	// standing in a bed of blue flowers, and an adventurer gazing up at it.
	//
	// Everything is procedural: shapes are built from boxes, cylinders and spheres (Part 1 above),
	// merged into a few big meshes, and uploaded to the GPU. The grass and the 6,500 flowers use
	// INSTANCING: one tiny mesh is stored once, and a per-instance buffer says where to put each copy.
	//
	// Vertex attribute layout (must match shaders/basic.vert):
	//   0 position  1 normal  2 uv  3 flag (float)  4 colour  5 instance0 (x,y,z,scale)  6 instance1 (yaw,phase,rand,-)



	const SCENE = {
		statueTop: 1.54, // y of the pedestal's top face
		adventurerPos: [0.45, 0, 6.4],
		adventurerYaw: 0.12,
		lanternLocal: [0.27, 2.02, -0.29], // lantern position in the adventurer's space
		spotPos: [[-3.1, 0.25, 3.3], [3.1, 0.25, 3.3]], // two ground uplights aimed at the statue
		spotTarget: [0, 2.6, 0],
		bed: { rx: 7.2, rz: 4.7 }, // the oval flower bed
		sunAzimuthDeg: 50, moonAzimuthDeg: -35, // used to keep gaps in the tree line
	};

	const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
	const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

	// -----------------------------------------------------------------------------
	// GPU upload
	// -----------------------------------------------------------------------------

	/** Upload a built mesh (and optionally a per-instance buffer) into a VAO. */
	function uploadMesh(gl, m, instances = null) {
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		createAttributeBuffer(gl, 0, m.positions, 3);
		createAttributeBuffer(gl, 1, m.normals, 3);
		createAttributeBuffer(gl, 2, m.uvs, 2);
		createAttributeBuffer(gl, 3, m.flags, 1);
		createAttributeBuffer(gl, 4, m.colors, 3);
		let instanceCount = 0;
		if (instances) {
			const buf = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, buf);
			gl.bufferData(gl.ARRAY_BUFFER, instances, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(5);
			gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 0);
			gl.vertexAttribDivisor(5, 1); // advance once per INSTANCE, not per vertex
			gl.enableVertexAttribArray(6);
			gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, 16);
			gl.vertexAttribDivisor(6, 1);
			instanceCount = instances.length / 8;
		}
		gl.bindVertexArray(null);
		return { vao, count: m.vertexCount, instanceCount };
	}

	function makeObject(name, gpu, o = {}) {
		const obj = Object.assign({
			name, ...gpu,
			model: mat4.create(), normalMat: mat3.create(),
			role: 'prop', // 'statue' | 'ground' | 'prop' — decides which UI texture settings apply
			texA: 'white', texB: 'moss', blend: 0, tile: 1, tint: [1, 1, 1],
			matGroup: 'trees', cast: true, visible: true,
			sway: 0, wrap: 0, twoSided: 0, baseAO: 0, isFlower: 0, emissive: [0, 0, 0],
		}, o);
		mat3.normalFromMat4(obj.normalMat, obj.model);
		return obj;
	}
	function setModel(obj, m) { obj.model = m; mat3.normalFromMat4(obj.normalMat, m); }

	// -----------------------------------------------------------------------------
	// The pieces
	// -----------------------------------------------------------------------------

	function buildGround() {
		const mb = new MeshBuilder();
		mb.add(gridChunk(220, 220, 88, 88, 4), mat4.create(), {
			color: (p) => {
				const r = Math.hypot(p[0] * 0.85, p[2]);
				return mix3([1.0, 1.0, 0.80], [0.50, 0.68, 0.52], sstep(3, 26, r)); // sunlit centre, shaded rim
			},
		});
		return mb.build();
	}

	function buildPedestal() {
		const mb = new MeshBuilder();
		const flag = (p) => clamp01(p[1] / 4.3);
		mb.add(boxChunk(2.1, 0.28, 2.1, 1.5), xf([0, 0.14, 0]), { flag });
		mb.add(boxChunk(1.5, 1.0, 1.5, 1.5), xf([0, 0.78, 0]), { flag });
		mb.add(boxChunk(1.74, 0.2, 1.74, 1.5), xf([0, 1.38, 0]), { flag });
		mb.add(boxChunk(1.56, 0.06, 1.56, 1.5), xf([0, 1.51, 0]), { flag });
		mb.add(boxChunk(0.9, 0.45, 0.03, 1.5), xf([0, 0.85, 0.765]), { color: [0.5, 0.5, 0.47], flag }); // plaque
		return mb.build();
	}

	/** The hero: a caped, hooded figure resting both hands on a planted sword. */
	function buildFigure() {
		const mb = new MeshBuilder();
		const Y = SCENE.statueTop;
		const T = (x, y, z) => [x, Y + y, z];
		const flag = (p) => clamp01(p[1] / 4.3);
		const o = { flag };
		for (const sx of [-1, 1]) mb.add(boxChunk(0.22, 0.12, 0.40), xf(T(sx * 0.16, 0.06, 0.05)), o);               // boots
		const folds = (a, t) => 1 + 0.10 * Math.sin(a * 7 + t * 2.0) * (1 - 0.5 * t) + 0.04 * Math.sin(a * 13);
		mb.add(cylChunk(0.40, 0.23, 1.55, 20, { radial: folds, rings: 4 }), xf(T(0, 0.08, 0)), o);                       // long cloak
		mb.add(cylChunk(0.36, 0.20, 0.42, 20, { radial: folds, rings: 2, capTop: true }), xf(T(0, 1.40, 0)), o);        // mantle over shoulders
		mb.add(cylChunk(0.08, 0.08, 0.14, 8), xf(T(0, 1.8, 0)), o);                                                      // neck
		mb.add(sphereChunk(0.23, 12, 18), xf(T(0, 2.04, 0.01), [0, 0, 0], [0.92, 1.1, 1.0]), o);                         // head
		mb.add(sphereChunk(0.26, 12, 18), xf(T(0, 2.1, -0.04), [0, 0, 0], [1.0, 0.85, 1.05]), o);                     // hood / hair
		for (const sx of [-1, 1]) {                                                                                       // arms + hands
			const shoulder = T(sx * 0.30, 1.76, 0), hand = T(sx * 0.045, 1.5, 0.42);
			const { m, len } = limb(shoulder, hand);
			mb.add(cylChunk(0.07, 0.055, len, 8, { capTop: true }), m, o);
			mb.add(sphereChunk(0.065, 8, 10), xf(hand), o);
		}
		mb.add(boxChunk(0.07, 1.34, 0.018), xf(T(0, 0.69, 0.42)), o);                                                    // blade
		mb.add(boxChunk(0.46, 0.05, 0.07), xf(T(0, 1.37, 0.42)), o);                                                     // crossguard
		mb.add(cylChunk(0.022, 0.022, 0.14, 8, { capTop: true, capBot: true }), xf(T(0, 1.4, 0.42)), o);                 // grip
		mb.add(sphereChunk(0.045, 8, 10), xf(T(0, 1.57, 0.42)), o);                                                      // pommel
		// make the figure 1.3x bigger, growing up from the pedestal top
		const FS = 1.3;
		for (let i = 0; i < mb.pos.length; i += 3) { mb.pos[i] *= FS; mb.pos[i + 1] = (mb.pos[i + 1] - Y) * FS + Y; mb.pos[i + 2] *= FS; }
		for (let i = 0; i < mb.flag.length; i++) mb.flag[i] = clamp01(mb.pos[i * 3 + 1] / 4.9);
		return mb.build();
	}

	/** The adventurer, seen from behind, head tipped back to look up. Origin at the feet, facing -z. */
	function buildAdventurer() {
		const mb = new MeshBuilder();
		const CLOAK = [0.80, 0.36, 0.16], CLOAK2 = [0.62, 0.26, 0.12], TUNIC = [0.88, 0.82, 0.65];
		const LEATHER = [0.45, 0.30, 0.18], HAIR = [0.30, 0.17, 0.12], BOOT = [0.26, 0.18, 0.13];
		const PANTS = [0.30, 0.26, 0.23], WOOD = [0.42, 0.28, 0.15], ROLL = [0.62, 0.56, 0.42];
		const c = (col) => ({ color: col });
		for (const sx of [-1, 1]) {
			mb.add(boxChunk(0.13, 0.16, 0.26), xf([sx * 0.09, 0.08, -0.03]), c(BOOT));                                    // boots
			mb.add(cylChunk(0.062, 0.054, 0.62, 8), xf([sx * 0.09, 0.14, 0]), c(PANTS));                                  // legs
		}
		mb.add(cylChunk(0.20, 0.16, 0.55, 10, { capTop: true }), xf([0, 0.72, 0]), c(TUNIC));                           // tunic
		mb.add(cylChunk(0.205, 0.205, 0.07, 10), xf([0, 0.78, 0]), c(LEATHER));                                          // belt
		// long cloak: flag = how far down the hem is (0 at shoulders, 1 at hem) -> it sways in the wind
		mb.add(cylChunk(0.37, 0.19, 1.02, 14, { rings: 4, radial: (a, t) => 1 + 0.07 * Math.sin(a * 7) * (1 - t) },),
					 xf([0, 0.34, 0.035]), { color: CLOAK, flag: (p) => clamp01((1.36 - p[1]) / 1.0) });
		mb.add(cylChunk(0.27, 0.14, 0.24, 14, { capTop: true }), xf([0, 1.17, 0.01]), { color: CLOAK2, flag: 0.1 });       // shoulder cape
		// arms (right arm bent forward, holding the staff)
		{ const { m, len } = limb([-0.24, 1.3, 0], [-0.28, 0.82, -0.02]); mb.add(cylChunk(0.05, 0.04, len, 8), m, c(CLOAK)); }
		{ const { m, len } = limb([0.24, 1.3, 0], [0.27, 0.86, -0.29]); mb.add(cylChunk(0.05, 0.04, len, 8), m, c(CLOAK)); }
		// head group, tilted back to look up at the statue
		const head = (t, s = [1, 1, 1]) => { const m = xf([0, 1.4, 0], [0.38, 0, 0]); mat4.translate(m, m, t); mat4.scale(m, m, s); return m; };
		mb.add(sphereChunk(0.115, 10, 14), head([0, 0.12, 0]), c([0.95, 0.78, 0.65]));                                    // head
		mb.add(sphereChunk(0.128, 10, 14), head([0, 0.14, 0.03], [1.0, 1.0, 1.0]), { color: HAIR });                       // hair
		mb.add(sphereChunk(0.145, 10, 14), head([0, 0.115, 0.03], [1.0, 1.02, 1.06]), { color: CLOAK, flag: 0.1 });       // hood
		mb.add(cylChunk(0.045, 0.012, 0.3, 6), xf([0, 1.46, 0.13], [Math.PI - 0.25, 0, 0]), { color: HAIR, flag: (p) => clamp01((1.5 - p[1]) / 0.3) }); // ponytail
		// pack and bedroll
		mb.add(boxChunk(0.34, 0.40, 0.16), xf([0, 0.98, 0.27]), c(LEATHER));
		mb.add(cylChunk(0.065, 0.065, 0.38, 10, { capTop: true, capBot: true }), xf([0.19, 1.25, 0.27], [0, 0, Math.PI / 2]), c(ROLL));
		// staff
		mb.add(cylChunk(0.024, 0.02, 1.98, 6), xf([0.27, 0, -0.29]), c(WOOD));
		mb.add(sphereChunk(0.05, 8, 10), xf([0.27, 0.86, -0.29]), c(TUNIC));                                               // gripping hand
		return mb.build();
	}

	function buildLanternMesh() { const mb = new MeshBuilder(); mb.add(sphereChunk(0.075, 10, 12), xf(SCENE.lanternLocal)); return mb.build(); }
	function buildOrbMesh() { const mb = new MeshBuilder(); mb.add(sphereChunk(0.11, 10, 12)); return mb.build(); }
	function buildUplightMesh() {
		const mb = new MeshBuilder();
		mb.add(cylChunk(0.12, 0.12, 0.22, 10, { capTop: true }), xf([0, 0, 0]), { color: [0.2, 0.2, 0.22] });
		mb.add(sphereChunk(0.075, 8, 10), xf([0, 0.23, 0]), { color: [0.3, 0.3, 0.3] });
		return mb.build();
	}

	/**
	 * Trees and bushes. Near trees (inside the shadow map) leave gaps where the sun and moon shine in;
	 * far trees (beyond the shadow map, so they cast no shadows) fill the backdrop all the way round.
	 */
	function buildForest(rng) {
		const mk = () => ({ trunks: new MeshBuilder(), canopy: new MeshBuilder() });
		const near = mk(), far = mk();
		const palette = [
			{ c: [0.26, 0.56, 0.17], w: 38 }, { c: [0.52, 0.70, 0.20], w: 26 }, { c: [0.93, 0.74, 0.22], w: 14 },
			{ c: [0.93, 0.48, 0.15], w: 12 }, { c: [0.80, 0.24, 0.12], w: 10 },
		];
		const pick = () => { let r = rng() * 100; for (const p of palette) { if ((r -= p.w) < 0) return p.c; } return palette[0].c; };
		const gapAngles = [SCENE.sunAzimuthDeg, SCENE.moonAzimuthDeg].map((az) => Math.atan2(-Math.cos(az * Math.PI / 180), Math.sin(az * Math.PI / 180)));
		const inGap = (a) => gapAngles.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < 0.45);
		const behindCamera = (a) => Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.5;

		const trees = [];
		const place = (count, rMin, rSpan, ok) => {
			for (let attempt = 0, n = 0; attempt < 4000 && n < count; attempt++) {
				const r = rMin + Math.pow(rng(), 1.15) * rSpan, a = rng() * Math.PI * 2;
				if (!ok(r, a)) continue;
				const x = r * Math.cos(a), z = r * Math.sin(a);
				if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.6)) continue;
				trees.push({ x, z, r, far: r >= 30 }); n++;
			}
		};
		place(80, 16, 14, (r, a) => !inGap(a) && !behindCamera(a)); // near ring
		place(200, 30, 45, (r, a) => !(behindCamera(a) && r < 40)); // far backdrop

		for (const t of trees) {
			const dst = t.far ? far : near, detail = t.far ? 1 : 2;
			const h = 9 + rng() * 6 + t.r * 0.06;
			const rb = 0.45 + rng() * 0.25, lean = (rng() - 0.5) * 0.06, seed = rng() * 10;
			dst.trunks.add(cylChunk(rb, rb * 0.55, h, t.far ? 6 : 9, { texM: 2, rings: t.far ? 1 : 3, radial: (a) => 1 + 0.07 * Math.sin(a * 5 + seed) }),
										 xf([t.x, 0, t.z], [lean, 0, lean]), { color: (p, n, lp) => scale3([1, 1, 1], 0.7 + 0.3 * clamp01(lp[1] / h)) });
			const base = pick(), nb = 5 + Math.floor(rng() * 3);
			for (let b = 0; b < nb; b++) {
				const ang = rng() * Math.PI * 2, rad = rng() * 2.3, y = h * (0.6 + rng() * 0.45), R = 2.0 + rng() * 1.9;
				const s = rng() * 20;
				const jitter = [1 + (rng() - 0.5) * 0.18, 1 + (rng() - 0.5) * 0.18, 1 + (rng() - 0.5) * 0.18];
				const col = [base[0] * jitter[0], base[1] * jitter[1], base[2] * jitter[2]];
				const disp = (d) => 1 + 0.17 * (Math.sin(d[0] * 3 + s) + Math.sin(d[1] * 4 + s * 1.7) + Math.sin(d[2] * 3.5 + s * 2.3)) / 3;
				dst.canopy.add(icoChunk(detail, disp, 3), xf([t.x + Math.cos(ang) * rad, y, t.z + Math.sin(ang) * rad], [0, rng() * 6, 0], [R, R * 0.82, R]), {
					color: (p, n, lp) => scale3(col, 0.72 + 0.38 * clamp01(lp[1] * 0.5 + 0.5)),
					flag: (p, n, lp) => clamp01(lp[1] * 0.5 + 0.5),
				});
			}
		}
		// bushes ring the clearing (not too near the default camera)
		for (let i = 0, n = 0; i < 200 && n < 26; i++) {
			const a = rng() * Math.PI * 2, r = 9.4 + rng() * 3.5, R = 0.65 + rng() * 0.6, c0 = pick(), s = rng() * 9;
			const x = r * Math.cos(a), z = r * Math.sin(a);
			if (Math.hypot(x, z - 14.5) < 9) continue;
			n++;
			const disp = (d) => 1 + 0.16 * (Math.sin(d[0] * 4 + s) + Math.sin(d[2] * 4 + s * 2)) / 2;
			near.canopy.add(icoChunk(2, disp, 2), xf([x, R * 0.55, z], [0, rng() * 6, 0], [R * 1.3, R, R * 1.3]), {
				color: (p, nn, lp) => scale3(c0, 0.75 + 0.35 * clamp01(lp[1] * 0.5 + 0.5)), flag: (p, nn, lp) => clamp01(lp[1] * 0.5 + 0.5) * 0.6,
			});
		}
		return { nearTrunks: near.trunks.build(), nearCanopy: near.canopy.build(), farTrunks: far.trunks.build(), farCanopy: far.canopy.build() };
	}

	/** Five-petal flower (a few triangles) with a couple of leaves. Instanced thousands of times. */
	function buildFlowerMesh() {
		const mb = new MeshBuilder();
		const R = 0.17, lift = 0.15, up = [0, 1, 0];
		const cBase = [0.50, 0.66, 1.0], cTip = [0.22, 0.40, 1.0], cMid = [1.0, 0.93, 0.55], cLeaf = [0.17, 0.44, 0.13];
		for (let i = 0; i < 3; i++) {
			const a = i * 2.1 + 0.4, w = 0.5;
			const b = [0, 0.02, 0], l = [Math.cos(a - w) * 0.1, 0.08, Math.sin(a - w) * 0.1];
			const r = [Math.cos(a + w) * 0.1, 0.08, Math.sin(a + w) * 0.1], tip = [Math.cos(a) * 0.23, 0.13, Math.sin(a) * 0.23];
			mb.tri([b, l, tip], [scale3(cLeaf, 0.55), cLeaf, cLeaf], [0.1, 0.2, 0.3], up);
			mb.tri([b, tip, r], [scale3(cLeaf, 0.55), cLeaf, cLeaf], [0.1, 0.3, 0.2], up);
		}
		for (let p = 0; p < 5; p++) {
			const a = (p / 5) * Math.PI * 2, w = 0.62;
			const c0 = [0, lift, 0];
			const l = [Math.cos(a - w) * R * 0.55, lift + 0.02, Math.sin(a - w) * R * 0.55];
			const r = [Math.cos(a + w) * R * 0.55, lift + 0.02, Math.sin(a + w) * R * 0.55];
			const tip = [Math.cos(a) * R, lift + 0.045, Math.sin(a) * R];
			mb.tri([c0, tip, l], [cBase, cTip, cBase], [0.95, 1.0, 0.95], up);
			mb.tri([c0, r, tip], [cBase, cBase, cTip], [0.95, 0.95, 1.0], up);
		}
		for (let k = 0; k < 6; k++) {
			const a0 = (k / 6) * Math.PI * 2, a1 = ((k + 1) / 6) * Math.PI * 2;
			mb.tri([[0, lift + 0.012, 0], [Math.cos(a1) * 0.032, lift + 0.012, Math.sin(a1) * 0.032], [Math.cos(a0) * 0.032, lift + 0.012, Math.sin(a0) * 0.032]],
						 [cMid, cMid, cMid], [0.3, 0.3, 0.3], up);
		}
		return mb.build();
	}

	/** A tuft = three crossed grass blades. Each blade is 3 triangles that bend a little. */
	function buildGrassMesh() {
		const mb = new MeshBuilder();
		const n = [0, 0.95, 0.3];
		const base = [0.14, 0.30, 0.08], mid = [0.34, 0.56, 0.14], tip = [0.66, 0.80, 0.26];
		for (let b = 0; b < 3; b++) {
			const a = (b / 3) * Math.PI, c = Math.cos(a), s = Math.sin(a);
			const P = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
			const v = [P(-0.045, 0, 0), P(0.045, 0, 0), P(-0.032, 0.26, 0.03), P(0.032, 0.26, 0.03), P(0, 0.52, 0.11)];
			mb.tri([v[0], v[1], v[2]], [base, base, mid], [0, 0, 0.5], n);
			mb.tri([v[1], v[3], v[2]], [base, mid, mid], [0, 0.5, 0.5], n);
			mb.tri([v[2], v[3], v[4]], [mid, mid, tip], [0.5, 0.5, 1], n);
		}
		return mb.build();
	}

	function scatterFlowers(rng) {
		const { rx, rz } = SCENE.bed, N = 6500, data = new Float32Array(N * 8);
		let k = 0;
		while (k < N) {
			const x = (rng() * 2 - 1) * rx * 1.1, z = (rng() * 2 - 1) * rz * 1.1;
			const ang = Math.atan2(z / rz, x / rx), rr = Math.hypot(x / rx, z / rz);
			if (rr > 1 + 0.07 * Math.sin(3 * ang + 1) + 0.04 * Math.sin(7 * ang)) continue;
			if (Math.abs(x) < 1.5 && Math.abs(z) < 1.5) continue; // pedestal
			data.set([x, 0, z, 0.8 + rng() * 0.65, rng() * 6.283, rng(), rng(), 0], k * 8);
			k++;
		}
		return data;
	}

	function scatterGrass(rng) {
		const { rx, rz } = SCENE.bed, N = 15000, data = new Float32Array(N * 8);
		let k = 0;
		while (k < N) {
			const x = (rng() * 2 - 1) * 40, z = (rng() * 2 - 1) * 40, r = Math.hypot(x, z);
			if (r > 40 || rng() > Math.max(0.12, 1 - r / 46)) continue;
			if (Math.hypot(x / (rx * 1.03), z / (rz * 1.03)) < 1) continue; // keep the flower bed clear
			data.set([x, 0, z, 0.5 + rng() * 0.75, rng() * 6.283, rng(), rng(), 0], k * 8);
			k++;
		}
		return data;
	}

	// -----------------------------------------------------------------------------
	// Public: build every object
	// -----------------------------------------------------------------------------

	/**
	 * @param objModels  { spot: parsedOBJ, teapot: parsedOBJ } from obj-loader.js
	 * @returns { objects, shaftMesh, lanternWorld }
	 */
	function buildScene(gl, objModels) {
		const rng = mulberry32(2026);
		const objects = [];
		const add = (name, mesh, o, inst = null) => { const ob = makeObject(name, uploadMesh(gl, mesh, inst), o); objects.push(ob); return ob; };

		add('ground', buildGround(), { role: 'ground', texA: 'grass', texB: 'moss', matGroup: 'ground', cast: false, wrap: 0.1 });
		add('pedestal', buildPedestal(), { texA: 'stone', matGroup: 'statue', tile: 1 });
		add('hero', buildFigure(), { role: 'statue', texA: 'patina', matGroup: 'statue', sculpture: 'hero' });

		// optional sculptures from the starter's OBJ files (Spot the cow, Utah teapot)
		add('spot', meshFromOBJ(objModels.spot, 1.25, SCENE.statueTop), { role: 'statue', texA: 'spot', matGroup: 'statue', sculpture: 'spot', visible: false });
		add('teapot', meshFromOBJ(objModels.teapot, 1.3, SCENE.statueTop), { role: 'statue', texA: 'bricks', matGroup: 'statue', sculpture: 'teapot', visible: false });

		const adv = add('adventurer', buildAdventurer(), { texA: 'cloth', matGroup: 'adventurer', sway: 0.55, wrap: 0.25 });
		const advModel = xf(SCENE.adventurerPos, [0, SCENE.adventurerYaw, 0]);
		setModel(adv, advModel);
		const lanternWorld = vec3.transformMat4(vec3.create(), SCENE.lanternLocal, advModel);
		const lantern = add('lantern', buildLanternMesh(), { matGroup: 'adventurer', cast: false, emissiveFrom: 'lantern' });
		setModel(lantern, advModel);

		SCENE.spotPos.forEach((p, i) => {
			const up = add(`uplight${i}`, buildUplightMesh(), { matGroup: 'statue', cast: false, emissiveFrom: `spot${i}` });
			setModel(up, xf(p));
		});
		add('wisp', buildOrbMesh(), { matGroup: 'adventurer', cast: false, emissiveFrom: 'wisp', visible: false });

		const forest = buildForest(rng);
		add('trunks', forest.nearTrunks, { texA: 'bark', matGroup: 'trees', tile: 1 });
		add('canopy', forest.nearCanopy, { texA: 'leaves', matGroup: 'trees', sway: 0.45, wrap: 0.6 });
		// far trees lie outside the shadow map, so they are not drawn into it (cast: false) - saves a lot of work
		add('trunksFar', forest.farTrunks, { texA: 'bark', matGroup: 'trees', cast: false });
		add('canopyFar', forest.farCanopy, { texA: 'leaves', matGroup: 'trees', sway: 0.45, wrap: 0.6, cast: false });

		add('grass', buildGrassMesh(), { texA: 'white', matGroup: 'ground', cast: false, sway: 1.0, wrap: 0.55, twoSided: 1, baseAO: 0.8 }, scatterGrass(rng));
		add('flowers', buildFlowerMesh(), { texA: 'white', matGroup: 'ground', cast: false, sway: 0.55, wrap: 0.5, twoSided: 1, baseAO: 0.85, isFlower: 1 }, scatterFlowers(rng));

		// light shafts: open cylinders, drawn additively (see shaft.frag)
		const sm = new MeshBuilder();
		sm.add(cylChunk(1, 1, 1, 12));
		const shaftMesh = uploadMesh(gl, sm.build());
		const shafts = [];
		for (let i = 0; i < 8; i++) {
			const a = rng() * Math.PI * 2, r = 1 + rng() * 6;
			shafts.push({ base: [Math.cos(a) * r, 0, Math.sin(a) * r * 0.7], width: 0.7 + rng() * 1.5, phase: rng() * 6.28, strength: 0.5 + rng() * 0.5 });
		}
		return { objects, shaftMesh, shafts, lanternWorld, setModel };
	}

	window.World = { SCENE, buildScene, uploadMesh };
})();
