// Regenerates the synthetic demo media (FFmpeg test pattern + tone; no third-party content).
// Usage: node scripts/make-sample.mjs [path-to-ffmpeg]
import { execFileSync } from 'node:child_process';
const ffmpeg = process.argv[2] ?? 'ffmpeg';
const out = new URL('../demo/media/', import.meta.url);
const run = (args) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
run(['-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '4',
  '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-b:v', '600k', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart',
  '-metadata', 'title=save-to-device sample', '-map_metadata', '-1', new URL('sample.mp4', out).pathname.replace(/^\/([A-Za-z]:)/, '$1')]);
run(['-f', 'lavfi', '-i', 'testsrc2=size=720x1280', '-frames:v', '1', '-q:v', '4', new URL('sample.jpg', out).pathname.replace(/^\/([A-Za-z]:)/, '$1')]);
