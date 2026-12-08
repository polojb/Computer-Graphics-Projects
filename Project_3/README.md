# Project 3: The Hero's Hollow - Design and Documentation

## Design

In a quiet forest clearing an adventurer has stopped to look at the statue of a forgotten hero who stands on a pedestal
in a bed of blue flowers. 

**Inspiration**

The scene is inspired by a scene in *Frieren: Beyond Journey's End*, where the party of travelers admire their work 
after cleaning and planting flowers around the hero's statue. The scene created does not use any art from the show itself, 
instead they are my own designs built from simple shapes.

![Frieren reference image](images/Frieren-ref.jpg)

**Experience**

- The viewer can orbit, pan, and zoom around the clearing with the focus being placed on the statue.
- Four tabs (Levels 1 - 4) change what the scene shows and what the controls can do.
- The same scene is lit by a sun or moon, two point lights (a lantern and glowing wisp that follows the cursor), and two colored
  spotlights that light the statue from below.
- Clicking the ground sends a ring of light through the flowers and moving the curser steers the wisp.
- The viewer can change any light, material or texture, swap in different fragment shaders, or watch the show.

## Project Overview

The Hero's Hollow is a WebGL2 application written in plain JavaScript, HTML and CSS with no graphics frameworks. 
Only gl-matrix (from the starter) is used for matrix math. It is hosted publicly on Vercel and deploys from the `main` branch.

| Item | Link |
| --- | --- |
| Live application | [Project 3 website link](https://computer-graphics-project3.vercel.app/) |
| Source code | [Project 3 GitHub link](https://github.com/polojb/Computer-Graphics-Projects/tree/main/Project_3) |
| Live Demo | Project 3 Demo Video link]() |

The project is built from the course starter (`blink-p3-sample`), and the code is split into one file per 
level, like Projects 1 and 2: 
 
- **`scene.js`:** the world: a statue, adventurer, forest, flowers and grass, all built from primitive shapes. 
- **Level 1:** `level1.js`: Blinn-Phong inputs (directional, point, spot and ambient lights), textures painted in code, 
  time-of-day presets. 
- **Level 2:** `level2.js`: sliders, color pickers and drop-downs for every light, material and texture, with texture blending. 
- **Level 3:** `level3.js`: three swappable fragment shaders (realistic, toon, stained glass) with their own parameters. 
- **Level 4:** `level4.js`: a timed 96-second show with a camera path, shader changes, interaction and generated music. 
- **`main.js`:** startup, the render loop, mouse input and the level tabs. 
- **`shaders/`:** `basic.vert` and `basic.frag` grow out of the starter's shaders, `lighting.glsl` holds the shared light math, 
  and `toon.frag` and `crystal.frag` are the Level 3 effects. 
- **`helpers.js`, `obj-loader.js`:** from the course starter, unchanged. `main.js` imports them as modules. 

## Features and Controls
 
The viewer picks a level with the buttons in the header. The control panel on the left changes with the level.
 
| Feature | What the viewer sees | Control |
| --- | --- | --- | 
| Level buttons | Switch between the levels | Level 1 to Level 4 buttons, or keys 1 to 4 | 
| Orbit camera | Look around the clearing | Left-drag orbits, right-drag or shift-drag pans, wheel zooms, R or Reset view resets | 
| Time of day | The sun, sky colors, fog and lights change | Afternoon, Golden hour, Sunset and Night buttons (Level 1), time slider (Level 2) | 
| Light toggles | Sun, lantern and uplights switch on and off | Checkboxes (Level 1) | 
| Model dropdown | The statue is swapped for Spot the cow or the Utah teapot, each with its own texture | Model dropdown | 
| Light controls | color, intensity, direction, cone angle and range of every light | Sliders and color pickers (Level 2) | 
| Material controls | Matte or shiny surfaces, tight or broad highlights | Specular and shininess sliders per object group (Level 2) | 
| Texture blending | Two textures per surface mixed together | Texture A and B drop-downs, blend and tiling sliders (Level 2) | 
| Atmosphere | Fog, wind and glowing flowers | Fog, wind and flower glow sliders (Level 2) | 
| Fragment shaders | Three different looks for the same scene | Shader drop-down and its sliders (Level 3) | 
| The show | Six acts of changing light, shaders, camera and music | Pause, Restart, timeline slider, music checkbox, Space and arrow keys (Level 4) | 
| Ripples | A ring of light runs through the flowers | Click the ground | 
| Wisp | A glowing point light follows the cursor | Move the mouse (turn it on in Level 2 when not in the show) | 
| Hide panel | Clear view of the scene | Hide button or H | 


**Level 1: lighting and texture**
 
![Level 1: golden hour with Blinn-Phong lighting](images/Level1.png)
 
**Level 2: controls for lights, material and textures**
 
![Level 2: sliders for every light, a marble and patina blend on the statue](images/Level2.png)
 
**Level 3: fragment shaders**
 
![Level 3: stained glass shader](images/Level3a.png)
 
![Level 3: anime cel shading shader](images/Level3b.png)
 
**Level 4: the show**
 
![Level 4: the timed show](images/Level4.png)

## How it Works

### Shapes from primitives

Nothing in the scene is a model file (except the optional Spot and teapot). `scene.js` has box, cylinder, 
sphere and icosphere generators that each return positions, normals, texture coordinates and indices. A 
`MeshBuilder` takes one of those shapes and a model matrix, transforms every vertex (and its normal) by that 
matrix, and appends it to a single mesh. The model matrix is built the same way as in Project 2: 
 
```
M = T * Ry * Rx * Rz * S
```
 
For example the statue's cloak is a tall cone-shaped cylinder whose radius is wobbled with sine waves to make 
folds, the head is a stretched sphere and each arm is a cylinder rotated by `limb(a, b)` to connect a shoulder 
to a hand. The whole statue is one mesh and one draw call. `MeshBuilder` can also give each vertex a color and a 
"flag" number which the vertex shader uses for wind and the fragment shaders use for glow. 

### Shader pipeline

The vertex shader, `basic.vert`, started as the starter's `basic.vert`. It still multiplies each vertex by 
`uModel`, then `uView`, then `uProjection`, and passes the texture coordinates, world normal and world position to 
the fragment shader. The normal is transformed with `uNormalMatrix` (the inverse transpose of the model matrix) so it 
stays perpendicular to the surface even when the object is scaled unevenly. The additions are marked `ADDED` in the 
file: the extra per-vertex attributes, instancing, wind and the click ripples. 
 
The fragment shader, `basic.frag`, started as the starter's `basic.frag`, which returned only the texture color. The 
`TODO` from the example file is now filled in with the texture blend, the lights and fog. The values the vertex shader writes are 
interpolated across each triangle, which is why the fragment shader has to `normalize()` the normal again. 

### Blinn-Phong lighting (Level 1) 

`shaders/lighting.glsl` is shared by all three fragment shaders. For each light it adds a diffuse and a specular term: 
 
```
diffuse  = max(dot(N, L), 0)
specular = max(dot(N, H), 0) ^ s
H        = normalize(L + V)
```
 
`N` is the surface normal, `L` points toward the light, `V` points toward the camera and `s` is the shininess. 
Using the half vector `H` (Blinn) instead of a reflected vector (Phong) is cheaper and looks the same here. 
The four kinds of light differ in how `L` and the strength are found: 
 
| Light | `L` | Falloff | 
| --- | --- | --- |
| Directional (sun, moon) | One fixed direction, set by azimuth and elevation | None | 
| Point (lantern, wisp) | From the fragment toward the light position | `(1 - d / range)^2`, which reaches 0 at the range | 
| Spot (two uplights) | Same as a point light | Point falloff times `smoothstep(cos outer, cos inner, dot(-L, spotDir))`, so it only shines inside a cone | 
| Ambient | None | Mix of a ground color and a sky color by `N.y` | 
 
Leaves and grass also use "wrap" lighting, where `(N·L + w) / (1 + w)` lets light bend around the surface so thin 
things glow when the sun is behind them. Fog blends the color toward the fog color with `1 - exp(-distance * density)`. 
All lighting is done in linear color: textures are converted from sRGB with `pow(c, 2.2)`, and at the end of 
every shader `finishColor` applies an ACES tone map and converts back with `pow(c, 1/2.2)`. 

### Textures made in code 

`paintAllTextures()` in `level1.js` paints grass, moss, dirt, bark, leaves, patina, marble, stone, cloth and a 
UV checker into `<canvas>` elements, using value noise and fractal noise, and uploads each one as a texture. They 
tile, so they can repeat. The shader mixes two textures with `mix(texA, texB, blend)`, multiplies by the per-vertex 
color and a tint, and uses a tiling factor, which are the controls in Level 2. The texture coordinates of each box and 
cylinder are scaled by its size, so the texture is not stretched on big or small shapes. The Spot model uses the 
starter's `spot_texture.png` and the teapot uses the starter's `bricks.png`. 

### Instancing 

There are about 6,500 flowers and 15,000 grass blades. Each is one small mesh drawn with 
`drawArraysInstanced`, and a per-instance buffer (position, scale, rotation, random value) is read with 
`vertexAttribDivisor`. This is why 21,500 flowers and blades cost two draw calls instead of 21,500, and why the scene 
can have over 500,000 triangles. The wind is a sum of a slow gust and a fast flutter in the vertex shader, scaled by the 
per-vertex flag so the roots stay still and the tips move. The click ripple also works in the vertex shader: each 
flower measures its distance to an expanding ring and scales up and glows when the ring passes. 

### Fragment Shader (Level 3) 

All three share `basic.vert` and `lighting.glsl`. They are all compiled at startup and `main.js` picks the program 
with `gl.useProgram`. Only the last step of coloring differs. 
 
| Shader | Idea | Parameters (uniforms) | 
| --- | --- | --- |
| `basic.frag` | The plain Blinn-Phong result | None of its own | 
| `toon.frag` | The light value is snapped into 2 to 6 flat bands, shadows are tinted instead of darkened, the highlight is hard-edged and a rim light is added where the surface turns away from the camera | `uToonBands`, `uToonShadow`, `uRimStrength`, `uRimColor` | 
| `crystal.frag` | A `flat` varying carries the triangle id which is hashed into a random jewel color for each triangle. The smallest barycentric coordinate is close to 0 along a triangle edge, and `fwidth` keeps the line a constant number of pixels wide | `uEdgeWidth`, `uEdgeColor`, `uFacet` | 
 
The meshes are de-indexed (3 vertices per triangle, no shared vertices) so that every triangle has its own id and 
barycentric coordinates, which `crystal.frag` needs. The vertex shader works out the corner from `gl_VertexID % 3` and 
the triangle id from `gl_VertexID / 3`. The per-vertex attributes (`aFlag` and `aColor`) give different parts of the 
model different behavior: the flag makes only the tips of grass and leaves sway and it picks out the petals that glow.

### The Show (Level 4)

`K` in `level1.js` is a list of keyframes, each with a time `u` from 0 to 1 and values for the sun direction and
color, sky colors, fog, ambient light, lantern, uplights and exposure. `sampleShow(u)` finds the two keyframes around `u`
and blends them with a smoothstep. The sun direction is blended as a vector so it does not spin the wrong way
around. The show clock runs 0 to 96 seconds, `u = t / 96`, and six acts are defined by ranges of `u`:
 
| Act | Shader |
| --- | --- |
| I · Afternoon | Realistic |
| II · Golden hour | Toon |
| III · Sunset shatters | Stained glass |
| IV · Blue hour | Realistic |
| V · Moonlit | Toon |
| VI · Dawn | Toon |
 
Each act names a fragment shader, and changing act fires a white flash so the swap looks like a blink. The camera
path is a few sine waves in `Show.camera()`. Dragging the mouse turns the cinematic camera off.
 
The music is made with the Web Audio API: oscillator pads, a bass, plucks, a simple reverb and a bell for
ripples. The chords change with the acts, and the music is paused and resumed with the show.

### Camera

The orbit camera comes from the starter (`OrbitCamera` in `helpers.js`). `main.js` sets the start view and stops
the camera from going below the ground. For a click, the mouse position is un-projected into two points on the near and
far planes using the inverse of the view-projection matrix, and the line between them is intersected with the plane
`y = 0`. That point is where the ripple starts, and the same point steers the wisp.

## Future Work

- **Shadows** I wanted a shadow map from the sun but removed it to keep the project smaller and easier to build in the time frame.
  Adding it would ground the trees, the statue and the adventurer.
- **More shaders** A shader that colors fragments by the nearest vertex, or lights the two halves of the model from different
  directions with different colors, were ideas for Level 3 that I did not include.
- **More characters** The adventurer could get an idle animation, and a second companion could stand beside them.
- **Post-processing** A bloom pass would make the lantern and flowers glow properly at night.
- **Normal maps** The statue and bark use only the diffuse texture, so adding normal maps would give them more detail.
- **Mobile** The scene has over 500,000 triangles, so a lower detail option would help weaker devices.

## AI Use

I used Claude (Anthropic) on this project.

- **Models and design.** I provided the models and the design of the scene: Spot and the teapot from the starter as well as basic
  implementation of the scene, and the reference image.
- **Building the scene.** I used Claude to help build out the scene from that design: the forest, the flowers and grass,
  the lighting set-up and the textures painted in code.
- **Controls.** I used Claude to help make the controls. I built the UI and had AI help debug the connections to make sure
  everything worked
- **Shaders.** I used Claude to help build the shaders, starting from the starter's `basic.vert` and `basic.frag`,
  having it explain how to build it out so that I understood the concepts being used and relating them to previous work.
- **Credits for code ideas.** The "hash without sine" random function is by Dave Hoskins, the tone-map curve is the ACES filmic
  fit and the color palette in the crystal shader is a standard cosine palette.

## Credits

- **Spot** (`spot.obj`, `spot_texture.png`): Keenan Crane, public domain, from
  [Keenan's 3D Model Repository](https://www.cs.cmu.edu/~kmcrane/Projects/ModelRepository/).
- **Utah teapot** (`teapot.obj`) and **brick texture** (`bricks.png`): University of Utah CS 4600 project materials (Cem Yuksel).
  The teapot is Martin Newell's 1975 Utah teapot.
- **gl-matrix**: Brandon Jones and Colin MacKenzie IV, MIT license.
- **Starter code** (`helpers.js`, `obj-loader.js`, the base shaders and the viewer): the course starter `blink-p3-sample`.
- **Inspiration:** *Frieren: Beyond Journey's End*. No characters, art or assets from the show are used.
