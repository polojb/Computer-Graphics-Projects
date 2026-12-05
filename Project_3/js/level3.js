/*
Level 3: something unusual, made with fragment shaders
		- Three fragment shaders share one vertex shader and one lighting file. They are all compiled at startup and
			swapped with gl.useProgram:
				phong    plain Blinn-Phong (Levels 1 and 2)
				toon     anime cel shading: light snapped into bands, painted shadow tint, hard highlight, rim light
				crystal  stained glass: a random colour per triangle (hash of the triangle id) + glowing lead lines on
								 the triangle edges (barycentric coordinates)
		- Each shader has its own parameters (sliders below). They are sent to the shader as uniforms every frame.

The shaders are in shaders/*.frag.
*/

window.Levels = window.Levels || {};

(function () {
	const EFFECTS = {
		phong: 'Realistic (Blinn-Phong)',
		toon: 'Anime cel shading',
		crystal: 'Stained-glass edges',
	};

	function buildPanel(k, t, S) {
		k.select(t, 'Shader', EFFECTS, () => S.effect, (v) => { S.effect = v; showEffectGroup(); });
		const eg = {};
		for (const key of Object.keys(EFFECTS)) { eg[key] = k.el('div', { class: 'effgroup' }); t.append(eg[key]); }
		const showEffectGroup = () => { for (const key of Object.keys(eg)) eg[key].hidden = key !== S.effect; };

		k.note(eg.phong, 'Plain Blinn-Phong, the same shader used in Levels 1 and 2.');
		k.note(eg.toon, 'Light is snapped into flat bands, shadows get a painted tint, highlights are hard-edged, and a rim light outlines the silhouettes.');
		k.sl(eg.toon, 'Light bands', 'toonBands', 2, 6, 1); k.co(eg.toon, 'Shadow tint', 'toonShadow');
		k.sl(eg.toon, 'Rim light', 'rimStrength', 0, 2, 0.05); k.co(eg.toon, 'Rim colour', 'rimColor');
		k.note(eg.crystal, 'Every triangle gets its own jewel colour (hash of the triangle id) and glowing lead lines are drawn on triangle edges using barycentric coordinates.');
		k.sl(eg.crystal, 'Line width (px)', 'edgeWidth', 0.3, 4, 0.1); k.co(eg.crystal, 'Line colour', 'edgeColor'); k.sl(eg.crystal, 'Jewel colour mix', 'facet', 0, 1, 0.02);
		showEffectGroup();
	}

	/** Send every effect parameter to the active program. (A uniform the active shader does not have is skipped.) */
	function setUniforms(U, p, S) {
		const lin = window.Levels.level1.hexToLinear;
		U.f(p, 'uToonBands', S.toonBands); U.v3(p, 'uToonShadow', lin(S.toonShadow));
		U.f(p, 'uRimStrength', S.rimStrength); U.v3(p, 'uRimColor', lin(S.rimColor));
		U.f(p, 'uEdgeWidth', S.edgeWidth); U.v3(p, 'uEdgeColor', lin(S.edgeColor)); U.f(p, 'uFacet', S.facet);
	}

	window.Levels.level3 = { EFFECTS, buildPanel, setUniforms };
})();
