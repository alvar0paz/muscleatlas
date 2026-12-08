// Field for the superficial acromial fibers, evaluated per fragment because
// the whole lateral source portion has fewer than 300 vertices. The uneven
// fold intervals approximate interdigitating origin/end tendon directions.
// A fold changes the grain direction without drawing the underlying tendon.
export const deltoidPennation = /* glsl */ `
// The blades bend around the cap and their change in direction is gradual.
float roundedFold(float v) { return .5*(v+sqrt(v*v+.000012)); }
float deltoidAcross(float across, float along, float tissueCode) {
  if (abs(tissueCode - 95.0) > 0.5) return across;
  float u = across - 0.15 + .0028*sin(19.*along+9.*across) + .0019*sin(33.*along-23.*across);
  float fold = u
    - 2.0 * roundedFold(u + 0.046)
    + 2.0 * roundedFold(u + 0.032)
    - 2.0 * roundedFold(u + 0.016)
    + 2.0 * roundedFold(u + 0.002)
    - 2.0 * roundedFold(u - 0.013)
    + 2.0 * roundedFold(u - 0.034)
    - 2.0 * roundedFold(u - 0.048);
  // Shallower pennation at the distal footprint, increasing into the belly.
  return 0.15 + fold - 0.08 * along - 0.12 * max(0.0, along - 0.055);
}
`;
