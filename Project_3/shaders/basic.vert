#version 300 es
// basic.vert — the starter's basic.vert, grown to carry what the scene needs.
// Same job as the starter: transform each vertex and pass data on to the fragment shader.
// Everything below the "ADDED" comments is new.

// Attribute locations are fixed so main.js can use the same numbers (see ATTRIB in scene.js).
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;
// ADDED: extra per-vertex data from MeshBuilder
layout(location = 3) in float aFlag;     // sway weight / height fraction / glow mask (depends on the mesh)
layout(location = 4) in vec3 aColor;     // per-vertex colour
// ADDED: per-instance data for the grass and flowers (identity values for everything else)
layout(location = 5) in vec4 aInst0;     // xyz offset, uniform scale
layout(location = 6) in vec4 aInst1;     // yaw, phase, random, unused

uniform mat4 uModel;         // object space -> world space
uniform mat4 uView;          // world space  -> camera (view) space
uniform mat4 uProjection;    // view space   -> clip space
uniform mat3 uNormalMatrix;  // transforms normals into world space (inverse transpose of uModel)

// ADDED: animation
uniform float uTime;
uniform float uSway;         // how much this object moves in the wind
uniform float uWind;         // global wind strength (UI)
uniform float uRippleOn;     // 1 for the flowers
uniform vec4 uRipples[4];    // click ripples: centre.xz, age (s), strength (0 = unused)

out vec2 vTexCoord;
out vec3 vWorldNormal;
out vec3 vWorldPosition;
// ADDED: passed to the fragment shaders
out vec3 vColor;
out float vFlag;
out float vRipple;
out float vInstRand;
out vec3 vBary;              // barycentric coordinates: (1,0,0) (0,1,0) (0,0,1) at the 3 corners (crystal.frag)
flat out float vTriId;       // same value for all 3 corners of a triangle (crystal.frag)

void main() {
	// ADDED: click ripples. How strongly a ring is passing through this flower right now.
	float ripple = 0.0;
	if (uRippleOn > 0.5) {
		for (int i = 0; i < 4; i++) {
			vec4 r = uRipples[i];
			if (r.w > 0.0) {
				float x = (distance(aInst0.xz, r.xy) - r.z * 6.0) / 1.2;   // distance from the expanding ring
				ripple += exp(-x * x) * exp(-r.z * 0.45) * r.w;
			}
		}
		ripple = min(ripple, 1.5);
	}

	// ADDED: instance transform: scale, spin about Y, move into place
	vec3 p = aPosition * (aInst0.w * (1.0 + 0.9 * ripple));
	vec3 n = aNormal;
	float c = cos(aInst1.x), s = sin(aInst1.x);
	p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
	n.xz = vec2(c * n.x + s * n.z, -s * n.x + c * n.z);
	p += aInst0.xyz;

	// the starter's line, now fed the instanced position
	vec4 worldPosition = uModel * vec4(p, 1.0);

	// ADDED: wind. A slow gust plus a fast flutter, scaled by the per-vertex flag so roots stay put and tips move.
	float weight = aFlag * uSway * uWind;
	float gust = sin(uTime * 1.6 + worldPosition.x * 0.35 + worldPosition.z * 0.27 + aInst1.y * 6.2831);
	float flut = sin(uTime * 4.1 + worldPosition.x * 1.3 + worldPosition.z * 0.9 + aInst1.y * 12.0);
	worldPosition.x += weight * (0.12 * gust + 0.03 * flut);
	worldPosition.z += weight * (0.07 * gust + 0.02 * flut);

	vTexCoord = aTexCoord;
	vWorldNormal = uNormalMatrix * n;
	vWorldPosition = worldPosition.xyz;

	vColor = aColor;
	vFlag = aFlag;
	vRipple = ripple;
	vInstRand = aInst1.z;

	// The meshes are de-indexed, so gl_VertexID counts 0,1,2,3,4,5,... and
	// gl_VertexID % 3 is which corner of its triangle this vertex is.
	int corner = gl_VertexID % 3;
	vBary = vec3(float(corner == 0), float(corner == 1), float(corner == 2));
	vTriId = float(gl_VertexID / 3);

	gl_Position = uProjection * uView * worldPosition;
}