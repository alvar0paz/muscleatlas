# Muscle Atlas

A static, interactive 3D muscle explorer with 15 major muscle groups and 11 bodyweight exercise demonstrations. The same procedural Three.js model is used for selection and movement.

## Preview

Run `python3 -m http.server 4173 --directory dist` and open http://localhost:4173.

## Interaction

- Tap the body or select a muscle from the searchable list.
- Drag to rotate, or use Front / Back. Control + scroll adjusts zoom.
- Watch the movement, pause, scrub, and switch between 1× and 0.5× speed.
- Keyboard users can select all muscle groups through the sidebar and operate every playback control.
- Reduced-motion preferences start demonstrations paused.

## Scope

The body is a simplified original procedural representation, not a clinical anatomical atlas. It depicts major muscle groups rather than all individual muscles. Joint-based animations illustrate movement and should be refined against professional movement capture before use as a detailed coaching product. No accounts or personal data are collected. Exercise suggestions emphasize comfortable ranges; resistance-free back and biceps work is explicitly limited.

General exercise reference: https://www.acefitness.org/resources/everyone/exercise-library/

## Dependencies

Three.js 0.169.0 is vendored under `dist/vendor` (MIT license). Google Fonts provides DM Sans and Manrope with system-font fallbacks. Everything else is local and buildless.
