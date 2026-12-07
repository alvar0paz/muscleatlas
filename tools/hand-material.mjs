// Distal tendon to belly in the rest frame, in atlas units. Bounds follow the
// onset and rise of the cross-sectional area of each named source mesh, sampled
// at 0.02-unit intervals. A digit extensor and palmaris longus narrow at very
// different heights. Keep their junctions independent when baking the groups.
const junctions = [
 [/palmaris longus/, 1.995, 2.105],
 [/flexor digitorum profundus/, 1.855, 1.947],
 [/flexor digitorum superficialis \(2\)/, 1.821, 1.941],
 [/flexor digitorum superficialis/, 1.837, 2.003],
 [/flexor pollicis longus/, 1.828, 1.912],
 [/flexor carpi radialis/, 1.834, 1.963],
 [/ulnar head.*flexor carpi ulnaris/, 1.873, 2.054],
 [/flexor carpi ulnaris/, 1.855, 1.971],
 [/extensor indicis/, 1.752, 1.810],
 [/extensor digiti minimi/, 1.819, 1.969],
 [/extensor digitorum/, 1.839, 1.995],
 [/extensor pollicis brevis/, 1.805, 1.870],
 [/extensor pollicis longus/, 1.804, 1.881],
 [/abductor pollicis longus/, 1.840, 1.941],
 [/extensor carpi radialis brevis/, 1.904, 2.023],
 [/extensor carpi radialis longus/, 1.937, 2.087],
 [/extensor carpi ulnaris \(2\)/, 1.783, 1.872],
 [/extensor carpi ulnaris/, 1.838, 1.976]
];

export function distalTendonMask(name, handClass) {
 if (handClass !== 1 && handClass !== 8) return null;
 const junction = junctions.find(([pattern]) => pattern.test(name.toLowerCase()));
 if (!junction) return null;
 const [, distal, proximal] = junction;
 return (x, y, z) => {
  // Express the blend in the mildly oblique forearm frame on either side.
  const across = Math.abs(x) - (.501 - .27 * (y - 1.78));
  const depth = z - (.09 - .22 * (y - 1.78));
  const axis = y + .28 * across - .10 * depth;
  const u = Math.max(0, Math.min(1, (proximal - axis) / (proximal - distal)));
  return u * u * (3 - 2 * u);
 };
}
