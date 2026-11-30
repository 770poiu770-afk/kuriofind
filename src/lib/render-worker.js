import { svgToPng } from './render.js';
const chunks = [];
process.stdin.on('data', d => chunks.push(d));
process.stdin.on('end', () => { process.stdout.write(svgToPng(Buffer.concat(chunks).toString('utf8'), +process.argv[2] || undefined)); });
