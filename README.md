# Muscle Atlas

An interactive 3D muscle explorer with 16 selectable muscle groups and 22 bodyweight movement demonstrations (a sturdy chair for the biceps variations).

## Preview and checks

Run `python3 -m http.server 4173 --directory dist`, then open http://localhost:4173.

Run `npm test` (or `node tests/model.test.mjs`) for model, kinematics, contact, transition, and coaching checks. The app is static and requires no build.

## Anatomy

The app shows the licensed Écorché anatomical model, derived from BodyParts3D and Z-Anatomy. Muscles are grouped into 16 tappable exercise regions; selected and supporting regions receive distinct highlights. An anterior connective-tissue cutaway exposes the rectus abdominis.

The display model, `dist/assets/body.glb` (about 1.19 MB, 126k triangles), is baked offline from the unchanged source `dist/assets/ecorche.glb` (14 MB, 1M triangles) by `tools/build-body.mjs`. The bake simplifies each structure, assigns blended skinning weights, merges structures into 18 draw groups, adds low-poly picking proxies, and compresses the result with meshopt. The skull, face, eyes and teeth, and the bones of the hands and feet, are replaced by smooth shells, with facial contours preserved on the head, and the muscles use muted anatomical red with ivory connective tissue. At runtime `dist/anatomy.js` only binds the baked meshes to the exercise skeleton.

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
- `dist/app.js`: explorer UI, rendering, camera controls, guided playback.

Three.js 0.169.0 (minified build, GLTF loader and meshopt decoder) is vendored under `dist/vendor` (MIT license). Google Fonts provides DM Sans and Manrope with system-font fallbacks. No accounts or personal data are collected by the application; hosting is public at https://muscleatlas.alvaropaz.com.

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
