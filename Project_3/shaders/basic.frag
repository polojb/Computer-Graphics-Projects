#version 300 es
// basic.frag — the starter's basic.frag, with the TODO filled in: textures, material and lighting.
// This is the "realistic" look (Level 1 and 2).
precision highp float;
//#include lighting.glsl

// (lighting.glsl declares the varyings, the texture uniforms uTexA / uTexB, the lights and uTime.)

out vec4 fragColor;

void main() {
	vec3 V = normalize(uCamPos - vWorldPosition);       // from the surface toward the camera
	vec3 N = surfaceNormal(V);                          // interpolated normals are no longer unit length

	// base color for the pixel: texture A blended with texture B, times vertex colour and tint
	vec3 albedo = surfaceAlbedo();
	if (uIsFlower > 0.5) albedo *= 0.8 + 0.4 * vInstRand;          // every flower a slightly different blue

	// Blinn-Phong: add up diffuse and specular from every light
	vec3 diff, spec;
	accumulateLights(N, V, diff, spec);

	float ao = rootAO();
	vec3 color = albedo * (ambientTerm(N) + diff) * ao + spec * uSpecular * ao + emissiveTerm();

	fragColor = vec4(finishColor(applyFog(color)), 1.0);
}