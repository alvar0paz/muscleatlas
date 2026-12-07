// Complete named structures are stored in each release cut, down to the
// finger insertions. The inspection views centre on the muscle bellies.
export const armViews = {
  arm:                 {at:[.347,2.171,.021], height:1.53, width:.77, tilt:.045, angle:30},
  biceps:              {at:[.358,2.492,.006], height:.77, width:.32, tilt:.035, angle:15},
  triceps:             {at:[.374,2.418,-.065], height:.77, width:.32, tilt:.04, angle:162},
  flexors:             {at:[.454,2.043,.028], height:.60, width:.29, tilt:.022, angle:343},
  extensors:           {at:[.488,2.076,-.007], height:.82, width:.30, tilt:.018, angle:161},
  'deep-forearm':      {at:[.486,1.99,.035], height:.62, width:.26, tilt:.025, angle:337},
  'pronator-quadratus':{at:[.498,1.847,.07], height:.166, width:.128, tilt:.08, angle:6},
};

const layers = {
  arm:['biceps','triceps','flexors','extensors','deep-flexors','pronator-quadratus','supinator','brachioradialis'],
  biceps:['biceps'], triceps:['triceps'],
  flexors:['flexors','deep-flexors','pronator-quadratus'],
  extensors:['extensors','supinator','brachioradialis'],
  'deep-forearm':['deep-flexors','supinator','pronator-quadratus'],
  'pronator-quadratus':['pronator-quadratus'],
};
export const armFocusVisible = (view, layer) => layers[view]?.includes(layer);
