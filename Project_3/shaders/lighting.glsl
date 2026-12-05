// lighting.glsl — the lighting + material model shared by all three fragment shaders.
// (Pasted in by main.js. Needs `precision highp float;` before it.)
//
// Lights:  1 directional (sun / moon)   2 point lights (lantern, wisp)
//          2 spotlights (uplights on the statue)       hemisphere ambient (sky colour above, ground below)
// Material: Blinn-Phong — diffuse (Lambert) + specular (half-vector), plus "wrap" lighting so leaves glow.

precision highp sampler2D;

in vec2 vTexCoord;
in vec3 vWorldNormal;
in vec3 vWorldPosition;
in vec3 vColor;
in float vFlag;
in vec3 vBary;
flat in float vTriId;
in float vRipple;
in float vInstRand;

uniform float uTime;
uniform float uExposure;

// material (set per object)
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform float uBlend;        // 0 = texture A only, 1 = texture B only
uniform float uTile;         // texture repeat multiplier
uniform vec3 uTint;
uniform vec3 uEmissive;
uniform float uSpecular;     // specular strength
uniform float uShininess;    // Blinn-Phong exponent: big = tight, glossy highlight
uniform float uWrap;         // 0 = solid surface, ~0.5 = leaf-like (light wraps around / shines through)
uniform float uTwoSided;     // flip the normal for back-facing blades / petals
uniform float uBaseAO;       // fake ambient occlusion near the roots of grass and flowers
uniform float uIsFlower;
uniform float uGlow;         // 0..1 night glow of the flowers

// lights
uniform vec3 uCamPos;
uniform vec3 uSunDir;        // unit vector pointing TOWARD the sun
uniform vec3 uSunColor;      // colour * intensity
uniform vec3 uPointPos[2];
uniform vec3 uPointColor[2];
uniform float uPointRange;
uniform vec3 uSpotPos[2];
uniform vec3 uSpotDir[2];    // unit vector the spotlight points along
uniform vec3 uSpotColor[2];
uniform vec2 uSpotCone;      // (cos inner angle, cos outer angle)
uniform float uSpotRange;
uniform vec3 uAmbSky;
uniform vec3 uAmbGround;
uniform vec3 uFogColor;
uniform float uFogDensity;

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }

/** Base colour: blend texture A and B, multiply by vertex colour and tint, convert to linear. */
vec3 surfaceAlbedo() {
	vec2 uv = vTexCoord * uTile;
	vec3 c = mix(texture(uTexA, uv).rgb, texture(uTexB, uv).rgb, uBlend);
	return toLinear(c) * toLinear(vColor) * uTint;
}

/** Add up the diffuse and specular contribution of every light. */
void accumulateLights(vec3 N, vec3 V, out vec3 diff, out vec3 spec) {
	diff = vec3(0.0);
	spec = vec3(0.0);

	// --- directional: sun or moon ---
	vec3 L = normalize(uSunDir);
	float ndl = dot(N, L);
	float lambert = clamp((ndl + uWrap) / (1.0 + uWrap), 0.0, 1.0);           // wrap lighting (uWrap = 0 -> plain Lambert)
	vec3 H = normalize(L + V);                                                 // Blinn's half vector
	diff += uSunColor * lambert;
	spec += uSunColor * pow(max(dot(N, H), 0.0), uShininess) * step(0.0, ndl);
	diff += uSunColor * (uWrap * 0.9 * pow(clamp(dot(-V, L), 0.0, 1.0), 4.0));   // light shining through leaves toward the eye

	// --- point lights: lantern + wisp ---
	for (int i = 0; i < 2; i++) {
		vec3 d = uPointPos[i] - vWorldPosition;
		float dist = length(d);
		vec3 Lp = d / max(dist, 1e-4);
		float att = pow(clamp(1.0 - dist / uPointRange, 0.0, 1.0), 2.0);       // smooth falloff to zero at uPointRange
		float nd = clamp((dot(N, Lp) + uWrap) / (1.0 + uWrap), 0.0, 1.0);
		diff += uPointColor[i] * nd * att;
		vec3 Hp = normalize(Lp + V);
		spec += uPointColor[i] * pow(max(dot(N, Hp), 0.0), uShininess) * step(0.0, dot(N, Lp)) * att;
	}

	// --- spotlights: a point light that only shines inside a cone ---
	for (int i = 0; i < 2; i++) {
		vec3 d = uSpotPos[i] - vWorldPosition;
		float dist = length(d);
		vec3 Ls = d / max(dist, 1e-4);
		float cone = smoothstep(uSpotCone.y, uSpotCone.x, dot(-Ls, normalize(uSpotDir[i])));
		float att = pow(clamp(1.0 - dist / uSpotRange, 0.0, 1.0), 1.5) * cone;
		float nd = max(dot(N, Ls), 0.0);
		diff += uSpotColor[i] * nd * att;
		vec3 Hs = normalize(Ls + V);
		spec += uSpotColor[i] * pow(max(dot(N, Hs), 0.0), uShininess) * step(0.0, dot(N, Ls)) * att;
	}
}

vec3 ambientTerm(vec3 N) { return mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5); }

/** Fake ambient occlusion: roots of grass / flowers are darker than their tips. */
float rootAO() { return mix(1.0, 0.3 + 0.7 * smoothstep(0.0, 0.85, vFlag), uBaseAO); }

/** Glow of the flower petals: night glow (pulsing per flower) + click ripples. */
vec3 emissiveTerm() {
	vec3 e = uEmissive;
	if (uIsFlower > 0.5) {
		float petal = smoothstep(0.55, 0.9, vFlag);
		float pulse = 0.55 + 0.45 * sin(uTime * 1.3 + vInstRand * 40.0);
		e += vec3(0.12, 0.42, 1.0) * petal * (uGlow * pulse * 1.0 + vRipple * 1.5);
	}
	return e;
}

vec3 applyFog(vec3 c) {
	float f = 1.0 - exp(-length(vWorldPosition - uCamPos) * uFogDensity);
	return mix(c, uFogColor, clamp(f, 0.0, 1.0));
}

/** Common start of every shader: unit normal facing the viewer (for two-sided blades). */
vec3 surfaceNormal(vec3 V) {
	vec3 N = normalize(vWorldNormal);
	if (uTwoSided > 0.5 && dot(N, V) < 0.0) N = -N;
	return N;
}

float luminance(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// Tone mapping: we light the scene in linear colour, which can exceed 1.0.
// ACES squeezes that range into 0..1 with a film-like curve, then we gamma-encode for the screen.
vec3 acesFilm(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 finishColor(vec3 c) { return pow(acesFilm(c * uExposure), vec3(1.0 / 2.2)); }