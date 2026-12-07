# Muscle Atlas

An atlas of 16 muscle groups and 22 bodyweight movements, built around an interactive 3D anatomical model (a sturdy chair for the biceps variations). Each muscle has a plate and each movement has its own page with a 3D demonstration. The original single-screen explorer remains at `/explore/`.

## Preview and checks

Run `python3 -m http.server 4173 --directory dist`, then open http://localhost:4173.

Run `npm test` for the model, kinematics, contact, transition and coaching checks (`tests/model.test.mjs`) and the page checks (`tests/pages.test.mjs`). The host publishes `dist/` as it is, so generated files are committed:

- `npm run build:pages` writes the pages from `dist/data.js`. Run it after changing the data or `tools/build-pages.mjs`. The page test fails when the committed pages are out of date.
- `npm run build:images` renders the figure posters and share cards in headless Chrome (`tools/capture-images.mjs`). Run it after changing the model, the rig or the poses.

## Site

| Address | Page |
| --- | --- |
| `/` | Home: the model, the index of plates, movements A to Z |
| `/chest/`, `/upper-back/`, … | A plate per muscle: description, its movements, form, related muscles |
| `/movements/knee-push-up/`, … | A page per movement: the 3D player, phases, steps, muscles worked |
| `/about/` | How it works, limits, model credits and downloads |
| `/explore/` | The original single-screen explorer |

Pages are plain HTML with all their text, so they read without JavaScript. `dist/site.js` mounts the 3D viewer into each figure: on plates the body turns, tapping a muscle opens its plate, and leader lines name the highlighted muscles; on movement pages it is the player. Each figure shows a still poster until the model loads, and keeps it if WebGL is unavailable. The look ("Specimen": bone ground, warm ink, muscle red, Big Shoulders Display and Instrument Sans) is in `dist/site.css` and is independent of other sites.

## Anatomy

The app shows the licensed Écorché anatomical model, derived from BodyParts3D and Z-Anatomy. Muscles are grouped into 16 tappable exercise regions; selected and supporting regions receive distinct highlights. An anterior connective-tissue cutaway exposes the rectus abdominis.

The display model, `dist/assets/body.glb` (about 1.09 MB, 132k triangles), is baked offline from the unchanged source `dist/assets/ecorche.glb` (14 MB, 1M triangles) by `tools/build-body.mjs`. The bake simplifies each structure, assigns blended skinning weights, merges structures into 18 draw groups, adds low-poly picking proxies, and compresses the result with meshopt. The skull, face, eyes and teeth, and the bones of the hands and feet, are replaced by smooth shells, with facial contours preserved on the head, and the muscles use muted anatomical red with ivory connective tissue. At runtime `dist/anatomy.js` only binds the baked meshes to the exercise skeleton.

To rebuild the display model after changing the rig rules in `dist/anatomy.js`, run `npm install`, then `npm run build:body`. The build tools are development dependencies only; the site stays static.

The original GLB, full source credits, license and modification notice are included in `dist/assets`. The model and rig adaptation are CC BY-SA 4.0. Credits and downloads are accessible from How it works.

This is an adult male anatomy teaching model. The added animation rig is illustrative, not motion capture, clinical validation, or personalized form assessment.

## Movement study

- The whole app is one screen with no page scrolling: muscle keys on top, the 3D body in the middle, controls below.
- Select a muscle with the keys, by tapping the body, or by searching muscles and movements from the console (press / to focus it).
- Info opens the muscle's entry (Muscle, Movement, Form) over the screen; ‹ › on the console switch movements.
- Turn the view with the arrow pad (its centre button resets it), drag the model, or flip between Front and Back.
- Choose a relevant exercise in the movement menu.
- Play or pause; scrub; switch between 1×, 0.5×, and 0.25× speed.
- Jump directly to Setup, Move, Hold, or Return. Selecting a phase pauses playback.
- Switch between Side, Front, and 3/4 views, or drag the model freely.
- Turn joint and spine guides on or off. Angle readouts describe the illustrated pose; they are not target angles for the user.
- Follow phase-specific cues and common mistakes alongside the animation.
- Calf, shin, wrist, and curl demonstrations use closer framing.
- Planks illustrate a supported isometric hold. Hold timing is shortened for demonstration.
- Reduced-motion preferences start the player paused.

Joint trajectories use analytic two-bone inverse kinematics to retain arm and leg lengths. There are checks for planted feet, grounded plank supports, continuous arm-switch transitions, and 4,422 sampled poses. This is illustrative animation, not motion capture or personalized form assessment. Ranges are conservative; demonstrations have not been reviewed by a movement professional.

General technique references: [ACE Exercise Library](https://www.acefitness.org/resources/everyone/exercise-library/) and [NASM Exercise Library](https://www.nasm.org/workout-exercise-guidance).

## Files

- `dist/anatomy.js`: baked model loading, rig rules, picking, tissue shading and highlighting, rig transforms.
- `tools/build-body.mjs`: bakes `dist/assets/body.glb` from the source model.
- `dist/motion.js`: trajectories, timing, fixed-length inverse kinematics, joint angles.
- `dist/data.js`: exercise choices, muscle metadata, phase cues, common mistakes.
- `dist/viewer.js`: the 3D stage: renderer, lights, body, camera, picking, demo playback, joint guides, label anchors and snapshots.
- `dist/app.js`: the `/explore/` screen's interface, driving the viewer.
- `dist/site.js`, `dist/site.css`: the generated pages' viewer mounting and look.
- `tools/build-pages.mjs`: generates the pages, sitemap and robots file.
- `tools/capture-images.mjs`, `tools/capture.html`: render `dist/images/`.

Three.js 0.169.0 (minified build, GLTF loader and meshopt decoder) is vendored under `dist/vendor` (MIT license). Google Fonts provides Big Shoulders Display and Instrument Sans for the site, and DM Sans and Manrope for the explorer, with system-font fallbacks. No accounts or personal data are collected by the application; hosting is public at https://muscleatlas.tnkoo.com.

New movements: crunch, lying leg raise, seated Russian twist, pistol squat, split squat, and forward lunge. Reverse and side lunges remain available. Pistol and split squat demos show one side; users switch sides after a set.

## Biceps alternatives

The former opposite-hand self-resisted curl is replaced by a seated leg-weight curl and a short isometric hold. Both use a sturdy chair and the weight of the relaxed same-side leg; neither needs weights, bands, or an improvised hanging support. The demo repeats one side for a set instead of interpolating the arms across the body. The palm tracks the underside of the thigh, the other foot stays planted, and a lightweight chair is drawn only for these movements. These are limited-load alternatives, not a claim of equivalence to loaded curls or chin-ups.

Exercise rationale: [ATHLEAN-X's demonstration of leg-weight biceps work](https://www.youtube.com/watch?v=kzohU7hbN9I) and [ACE on biceps function and loading](https://www.acefitness.org/resources/pros/expert-articles/9033/building-better-biceps-evidence-based-exercises-for-strength-and-function/). The seated version and hold are adaptations, not a validated training protocol. The model is illustrative.

## Lightweight contour refinement

The head uses regional smoothing to retain the brow, nose, cheek and jaw contours while keeping the cranium smooth. Error-bounded simplification replaces its uniform dense sampling. The recovered triangle budget retains finer geometry on the deltoids, pectoralis major, biceps brachii, rectus femoris, vastus lateralis, gastrocnemius and gluteus maximus. Other structures keep the previous simplification tolerance. No textures, runtime subdivisions, extra render groups, or external assets are added.

Measured display asset: **1,191,436 bytes / 126,143 render triangles**, versus **1,209,672 bytes / 130,409 triangles** before refinement. Both use 18 render groups and 16 selectable muscle regions. This improves surface fidelity to the existing source; it does not change the anatomical coverage or validate the exercise rig.

## Muscle surface refinement

The runtime material uses muted red muscle bellies, ivory tendons, deeper baked-occlusion contrast, and fine procedural fibers. Broad fans on the chest and shoulders, diagonal flank/back patterns, and lengthwise limb detail are illustrative regional patterns, not measured fascicle maps. The pattern is anchored in dequantized rest coordinates so it follows the exercise rig, and it fades when smaller than a screen pixel. Shallow surface-normal relief adds detail without textures, new vertices, or draw calls. The faceless head and hand/foot shells are unchanged.

The display GLB remains **1,191,436 bytes / 126,143 render triangles**. The material adds a small amount of fragment-shader work; mobile performance has not been benchmarked on physical devices.

## Whole-body comparison

Open `/compare/` for synchronized 360° views of the original figure and the high-detail anatomical study. Choose Whole body, Head, Shoulder, Hand or Foot and drag either figure to rotate both. The study restores all 634 named source structures and uses separate tissue materials. Its fiber directions and iris tint are illustrative.

Run `npm run build:study` to regenerate `dist/assets/body-study.glb`. The existing exercise viewer uses the lightweight `body.glb`.

### Rendering the study with Three.js r169

The exercise pages bind the display geometry to the motion rig. The comparison mounts ordinary meshes in the source rest pose, preserving each node’s dequantization transform and surface material. Both panes use one WebGL renderer and scissor viewports. They share a prefiltered studio environment, generated once, and each caches one shadow map for its stationary figure. The direct lights work without the HDR environment when float color buffers are unavailable. [Three.js multiple scenes](https://threejs.org/manual/pages/multiple-scenes.html) · [PMREMGenerator](https://threejs.org/docs/pages/PMREMGenerator.html)

The study's baked occlusion modulates indirect illumination. Muscle and tendon reflections follow the illustrative fiber field, and a clear outer reflection covers the iris tint. These are authored appearance parameters. [glTF material specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#additional-textures) · [Three.js physical material](https://threejs.org/docs/pages/MeshPhysicalMaterial.html)

The offline simplifier preserves surface normals, occlusion and tissue masks while collapsing edges. Higher compression and 16-bit positions produced a 3,793,684-byte v10 reference asset, down from 4,227,832 bytes. In a comparison with the source, mean interpolated-normal error fell from 5.75° to 2.95°. The estimate uses 2,500 area-weighted source samples per display group, 25 groups weighted equally, and projection onto nearby triangles in the decoded output. It measures digital source fidelity. [Meshoptimizer simplification guidance](https://meshoptimizer.org/#attribute-aware-simplification)

### Facial anatomy study

Open `/compare/face/` to compare the saved v10 study with the latest face under matched cameras, studio lighting and exposure. Links ending in `#eye` and `#mouth` open the corresponding close-ups. The page opens paused. Drag either pane or use Auto-rotate to inspect the geometry from another angle.

The reference GLB and its rest-pose materials are snapshots from commit `c8b0857`. The revised figure comes from the same Écorché source. The bake fits cornea and sclera together to the palpebral opening, rolls a narrow margin along each lid, and joins the paired oral muscle meshes at the midline while preserving the mouth opening. The central upper oral margin has a small sculpted projection. Named muscle groups drive the direction and scale of illustrative fibers. The corneal shader computes pupil and iris detail per pixel and lets the studio lights supply the reflections. The appearance is an authored anatomical study of the exposed tissues.

### Hand anatomy study

Open `/compare/hand/` to rotate the previous and revised left hands together. The palm, back, finger and wrist presets use identical camera and light settings for each pair. Open `/compare/hand/#fingers` to inspect the paths of the long finger tendons and the bands over them.

Both hands receive the refinements. The reference reuses the v10 display asset, whose cropped hand geometry and tissue attributes match the pre-hand v12 study. The previous facial study is available at `/compare/face/`.

The hand bake adds 16 A2 and A4 pulleys. It fits each arch to cross-sections of the corresponding phalanx and the finger flexors. Each named forearm muscle has its own tendon transition. The renderer gives tendons lengthwise fibers, finger pulleys transverse fibers and the palmar aponeurosis a fan-shaped fiber field. The [model credits](dist/assets/ATTRIBUTION.md) list the anatomical references.

### Foot anatomy study

Open `/compare/foot/` for matched views of the previous and revised left feet. The sole view opens paused. Clear the **Show plantar fascia** checkbox to inspect the muscles and tendons beneath the revised sole. Each camera preset has a shareable URL fragment. The layer switch takes inspiration from the regional dissection views in [3D Organon](https://www.3dorganon.com/immersive-anatomy/).

Both feet have a reconstructed central plantar aponeurosis with five digital slips and a superior extensor retinaculum fitted over the anterior ankle tendons. The study renderer uses fiber coordinates that follow the long tendons around the ankle and into their branches. The frozen v10 reference asset reproduces the visible foot of the preceding v13 hand study, including the clipped lower leg. The foot study uses the shared Three.js renderer and the same camera, clipping and lighting in both panes.

At load time the foot viewer excludes triangles beyond the leg or across the midline. It reuses the original vertex attributes and keeps triangles crossing either clipping plane, so the foot surfaces retain their full resolution during rotation.

### Big toe joint study

Open `/compare/forefoot/` to compare the v14 foot with the revised big toe and its paired sesamoids from the plantar side. The matched cameras show both versions from the same angle. Add `?layers=deep#joint` to see the toe flexors or `?layers=all#sole` to view the whole foot. Switch the highlight off to see the native shape and articular finish, or reveal muscles and tendons to follow the long flexor between the two bones. The whole-body study includes the revision on both sides. [Model credits and source revision](dist/assets/ATTRIBUTION.md)

The regional GLBs retain the whole-body bake's decoded rest-pose triangles, normals, UVs and material masks. Each released regional comparison keeps its own assets. The current build script refreshes the whole-body study and the newest regional model. The file `dist/assets/foot-study-v14.glb` was extracted from the body study at commit `2b1659e`.


### Intersesamoid ligament study

Open `/compare/sesamoid-ligament/` to rotate the frozen v15 foot alongside the v16 foot. The opening view isolates the two sesamoids and their connecting ligament. The `#groove` view exposes the long big-toe flexor passing beneath the ligament. The `#joint` and `#sole` views return the surrounding bones and the whole foot, respectively. Both panes share one camera orientation, lighting setup and dissection depth.

The whole-body study and compact left-foot asset include the new anatomy. The bake fits the attachment geometry independently in each foot. The long flexor in the comparison is extracted from each rendered model at its distal hallux insertion. The v15 reference is the published file from commit `c676147`. [Dissection and MRI references](dist/assets/ATTRIBUTION.md)

### Chest and shoulder fiber study

Open `/compare/chest-shoulders/` for the synchronized v16 and v17 torso turntable. The Pectorals, Deltoid and Posterior deltoid presets open an isolated left-side close-up. The layer selector restores the surrounding anatomy with the current camera. The chest and shoulder plates link directly to their close-ups.

Both the exercise model and the high-detail study use fiber coordinates fitted to the rest-pose anatomy of the three pectoralis major portions and the three deltoid portions on each side. Meshes carry a study marker that selects the matching material. Selected and supporting muscle colors remain available in movement demonstrations. Run `npm run build:body` and `npm run build:study` after editing these charts. The v16 regional reference comes from commit `7bb65a5`. The original lightweight figure used in the whole-body comparison is archived at `dist/assets/body-original.glb`. [Dissection references and model credits](dist/assets/ATTRIBUTION.md)


### Thigh and calf study

Open `/compare/thighs-calves/` to turn the archived v17 and revised v18 left leg together. The anterior, posterior and medial thigh presets isolate the quadriceps, hamstrings and medial group. The calf preset shows the superficial heads with the soleus and calcaneal tendon. The deep soleus preset removes both gastrocnemius heads. The surrounding-anatomy control, magnification and rotation apply equally to both models.

Two surface coordinates describe the grain on each of 19 source muscle structures per side. The renderer blends between their projections where a chart becomes compressed around a flank. A separate longitudinal grain follows the tendon sheets. Both the static study and the animated body sample the same rest-pose fields. The exercise GLB uses meshopt's octahedral normal encoding to stay within its download budget.

Run `npm run build:body` for the exercise asset and `npm run build:study` for the current whole-body and regional assets. The archived v17 region was extracted from `dist/assets/body-study.glb` at commit `ac8d255` with `tools/extract-leg-study.mjs`. [Dissection references and adaptation credits](dist/assets/ATTRIBUTION.md)


### Upper-arm and forearm study

Open `/compare/arms/` to rotate the previous v18 and revised v19 left arms together, from the scapula to the fingertips. The anterior and posterior arm presets isolate the muscle groups. The deep forearm preset exposes the long thumb and finger flexors and the two deep rotators. The pronator quadratus preset shows the short transverse muscle just above the wrist. The viewer has matched cameras, lights, magnification and dissection depth. Each preset can be shared by copying its URL.

The body and the exercise rig carry separate surface coordinates for 31 named muscle structures per arm. The two biceps heads, three triceps heads and individual forearm muscles have distinct bundle directions and transitions into tendon. Cross-sections of the digital branches guide the grain below the wrist. Surface color, fine relief and reflectance are authored teaching details. The atlas credits link to the dissections and figures used for these decisions. [Dissection references](dist/assets/ATTRIBUTION.md)

Run `npm run build:body` to regenerate the exercise figure and `npm run build:study` for the full-body and v19 regional assets. The v18 reference was extracted from the body study at commit `2ea2483` using `tools/extract-arm-study.mjs`. Released regional reference files stay pinned.
