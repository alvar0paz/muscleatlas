import { extractRegionalStudy } from './extract-regional-study.mjs';
import { torsoClipMask } from '../dist/compare/rest-body.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node tools/extract-chest-study.mjs input.glb output.glb');
await extractRegionalStudy(input, output, torsoClipMask);
