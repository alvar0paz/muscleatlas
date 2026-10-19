# Muscle Atlas

An interactive 3D muscle explorer with 16 selectable muscle groups and 21 equipment-free movement demonstrations.

## Preview and checks

Run `python3 -m http.server 4173 --directory dist`, then open http://localhost:4173.

Run `node tests/model.test.mjs` for model, kinematics, contact, transition, and coaching checks. The app is static and requires no build.

## Anatomy

The app loads the licensed Écorché anatomical GLB (634 named structures), derived from BodyParts3D and Z-Anatomy. Actual anatomical meshes replace the former procedural mannequin. Muscles are grouped into 16 tappable exercise regions; selected and supporting regions receive distinct highlights. An anterior connective-tissue cutaway exposes the rectus abdominis. The skeleton, tendons, vertex colors and anatomical contours remain visible.

`dist/anatomy.js` assigns blended skinning weights, retargets the static model to the exercise skeleton, and merges it into 18 draw groups. The original GLB, full source credits, license and modification notice are included in `dist/assets`. The model and rig adaptation are CC BY-SA 4.0. Credits and downloads are accessible from How it works.

This is an adult male anatomy teaching model. The added animation rig is illustrative, not motion capture, clinical validation, or personalized form assessment.

## Movement study

- Select a muscle on the body or from the keyboard-accessible searchable list.
- Choose a relevant exercise in the movement menu.
- Play or pause; scrub; switch between 1×, 0.5×, and 0.25× speed.
- Jump directly to Setup, Move, Hold, or Return. Selecting a phase pauses playback.
- Switch between Side, Front, and 3/4 views, or drag the model freely.
- Turn joint and spine guides on or off. Angle readouts describe the illustrated pose; they are not target angles for the user.
- Follow phase-specific cues and common mistakes alongside the animation.
- Calf, shin, wrist, and curl demonstrations use closer framing.
- Planks illustrate a supported isometric hold. Hold timing is shortened for demonstration.
- Reduced-motion preferences start the player paused.

Joint trajectories use analytic two-bone inverse kinematics to retain arm and leg lengths. There are checks for planted feet, grounded plank supports, continuous arm-switch transitions, and 4,221 sampled poses. This is illustrative animation, not motion capture or personalized form assessment. Ranges are conservative; demonstrations have not been reviewed by a movement professional.

General technique references: [ACE Exercise Library](https://www.acefitness.org/resources/everyone/exercise-library/) and [NASM Exercise Library](https://www.nasm.org/workout-exercise-guidance).

## Files

- `dist/anatomy.js`: licensed mesh loading, skinning, anatomical cutaway, highlighting, rig transforms.
- `dist/motion.js`: trajectories, timing, fixed-length inverse kinematics, joint angles.
- `dist/data.js`: exercise choices, muscle metadata, phase cues, common mistakes.
- `dist/app.js`: explorer UI, rendering, camera controls, guided playback.

Three.js 0.169.0 is vendored under `dist/vendor` (MIT license). Google Fonts provides DM Sans and Manrope with system-font fallbacks. No accounts or personal data are collected by the application; hosting retains the existing private access setting.

New movements: crunch, lying leg raise, seated Russian twist, pistol squat, split squat, and forward lunge. Reverse and side lunges remain available. Pistol and split squat demos show one side; users switch sides after a set.
