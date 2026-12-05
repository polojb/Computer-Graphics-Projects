#version 300 es
// toon.frag — anime-style cel shading.
//
// Same lights as phong.frag, but the total light amount is snapped into a few flat BANDS,
// shadows get a cool tint instead of just getting darker, highlights become hard-edged,
// and a warm rim light outlines surfaces turned away from the camera.
precision highp float;
//#include lighting.glsl

uniform float uToonBands;
uniform vec3 uToonShadow;     // colour the dark band is tinted toward (linear)
uniform float uRimStrength;
uniform vec3 uRimColor;

out vec4 fragColor;

void main() {
	vec3 V = normalize(uCamPos - vWorldPosition);
	vec3 N = surfaceNormal(V);

	vec3 albedo = surfaceAlbedo();
	if (uIsFlower > 0.5) albedo *= 0.8 + 0.4 * vInstRand;

	vec3 diff, spec;
	accumulateLights(N, V, diff, spec);

	// 1) quantise the brightness of the light into bands (smoothstep keeps the band edges anti-aliased)
	float lum = luminance(diff);
	float x = clamp(lum / 1.5, 0.0, 1.0) * uToonBands;
	float band = (floor(x) + smoothstep(0.42, 0.58, fract(x))) / uToonBands;
	vec3 banded = diff * (lum > 1e-4 ? band * 1.5 / lum : 0.0);               // keep the light's colour, flatten its brightness

	// 2) painterly shadow colour: in the dark band blend toward a tinted version of the albedo
	float ao = rootAO();
	vec3 lit = albedo * banded;
	vec3 shade = albedo * uToonShadow * (1.0 - band) * 0.9;
	vec3 color = (lit + shade + albedo * ambientTerm(N) * 0.6) * ao;

	// 3) hard-edged specular dot
	color += step(0.35, luminance(spec)) * uSpecular * 0.5 * (uSunColor + 0.3) * ao;

	// 4) rim light on the side facing the sun, and a dark contour on solid objects
	float facing = max(dot(N, V), 0.0);
	// (not on up-facing ground, grass or flowers: seen edge-on they would all glow white)
	float rim = pow(1.0 - facing, 3.0) * smoothstep(-0.3, 0.5, dot(N, normalize(uSunDir))) * uRimStrength
						* (1.0 - smoothstep(0.55, 0.95, N.y)) * (uBaseAO > 0.01 ? 0.0 : 1.0);
	color += uRimColor * rim * (0.4 + 0.6 * luminance(uSunColor));
	if (uTwoSided < 0.5) color *= mix(0.35, 1.0, smoothstep(0.12, 0.3, facing));

	color += emissiveTerm();
	fragColor = vec4(finishColor(applyFog(color)), 1.0);
}