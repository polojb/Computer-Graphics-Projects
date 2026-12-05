#version 300 es
// crystal.frag — stained glass.
//
// Two tricks on top of the Blinn-Phong lighting:
//  * every triangle gets its own random jewel colour, from a hash of the triangle id (flat varying vTriId)
//  * glowing "lead lines" are drawn along triangle edges using barycentric coordinates:
//    a fragment is near an edge when its smallest barycentric coordinate is close to 0.
precision highp float;
//#include lighting.glsl

// "Hash without sine" pseudo-random numbers (Dave Hoskins): a triangle id in, a random colour out.
vec3 hash31(float p) {
	vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.xxy + p3.yzz) * p3.zyx);
}

uniform float uEdgeWidth;     // line thickness in pixels
uniform vec3 uEdgeColor;      // linear
uniform float uFacet;         // 0 = natural colours, 1 = fully jewel-coloured

out vec4 fragColor;

void main() {
	vec3 V = normalize(uCamPos - vWorldPosition);
	vec3 N = surfaceNormal(V);

	vec3 albedo = surfaceAlbedo();
	vec3 g = hash31(vTriId * 0.731 + 5.0);
	vec3 jewel = 0.5 + 0.5 * cos(6.2831 * (g.x + vec3(0.0, 0.33, 0.67)));    // cosine palette: a random hue
	vec3 glass = toLinear(jewel) * (0.5 + 0.9 * luminance(albedo));          // keep some of the original light/dark pattern
	albedo = mix(albedo, glass, uFacet);

	vec3 diff, spec;
	accumulateLights(N, V, diff, spec);
	float ao = rootAO();
	vec3 color = albedo * (ambientTerm(N) * 1.3 + diff) * ao + spec * uSpecular * 1.5 * ao + emissiveTerm();

	// lead lines: fwidth() is how fast the barycentric value changes per pixel, so the line stays ~uEdgeWidth pixels wide
	vec3 fw = fwidth(vBary);
	vec3 a = smoothstep(vec3(0.0), fw * uEdgeWidth, vBary);
	float edge = (1.0 - min(min(a.x, a.y), a.z)) * (uBaseAO > 0.01 ? 0.0 : 1.0);   // no lead lines on tiny grass / petal triangles
	float shimmer = 1.2 + 0.5 * sin(uTime * 2.5 + vTriId * 0.013);
	color = mix(color, uEdgeColor * shimmer, edge * 0.9);

	fragColor = vec4(finishColor(applyFog(color)), 1.0);
}