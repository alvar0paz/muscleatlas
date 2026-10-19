# Muscle Atlas

An interactive 3D muscle explorer with 16 selectable muscle groups and 15 equipment-free movement demonstrations.

## Preview and checks

Run `python3 -m http.server 4173 --directory dist`, then open http://localhost:4173.

Run `node tests/model.test.mjs` for model, kinematics, contact, transition, and coaching checks. The app is static and requires no build.

## Anatomy

Original procedural surface geometry follows continuous torso and limb envelopes. It includes fan-shaped pectorals, rectus abdominis sections, obliques, back regions, deltoid surfaces, tapered arm and leg muscles, calf heads, shin muscles, muscle-fiber lines, and tendon/joint landmarks. Selected and supporting groups receive distinct highlights. Raycasting respects the opaque body surface so hidden muscles cannot be selected through the torso.

The model is an anatomical learning illustration of major muscle groups, not a scanned body, a complete atlas of individual muscles, or a clinically validated anatomical model.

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

Joint trajectories use analytic two-bone inverse kinematics to retain arm and leg lengths. There are checks for planted feet, grounded plank supports, continuous arm-switch transitions, and 3,015 sampled poses. This is illustrative animation, not motion capture or personalized form assessment. Ranges are conservative; demonstrations have not been reviewed by a movement professional.

General technique references: [ACE Exercise Library](https://www.acefitness.org/resources/everyone/exercise-library/) and [NASM Exercise Library](https://www.nasm.org/workout-exercise-guidance).

## Files

- `dist/anatomy.js`: procedural surface anatomy, materials, highlighting, rig transforms.
- `dist/motion.js`: trajectories, timing, fixed-length inverse kinematics, joint angles.
- `dist/data.js`: exercise choices, muscle metadata, phase cues, common mistakes.
- `dist/app.js`: explorer UI, rendering, camera controls, guided playback.

Three.js 0.169.0 is vendored under `dist/vendor` (MIT license). Google Fonts provides DM Sans and Manrope with system-font fallbacks. No accounts or personal data are collected by the application; hosting retains the existing private access setting.
