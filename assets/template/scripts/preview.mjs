// Local QA helper: render an arbitrary list of frames to PNG for visual review.
// Usage: node scripts/preview.mjs 24,240,600 [out/preview]
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {browserLaunchOptions} from './config.mjs';
import {buildProject, renderHtml, mimeType} from './build.mjs';
import {watchPageErrors} from './page-errors.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const frames = process.argv[2].split(',').map(Number);
const outDir = path.resolve(root, process.argv[3] ?? 'out/preview');
const config = JSON.parse(await fsp.readFile(path.join(root, 'video-config.json'), 'utf8'));

async function main() {
  const {build} = await import('esbuild');
  const {default: puppeteer} = await import('puppeteer-core');
  const built = await buildProject(root, build, 'three');
  const html = renderHtml(built, {...config, seed: 1, requestedBackend: 'three'});
  const server = http.createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      if (pathname === '/') {response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}); response.end(html); return;}
      const generated = built.files.get(pathname);
      if (generated) {response.writeHead(200, {'Content-Type': generated.mime}); response.end(generated.contents); return;}
      if (pathname === '/favicon.ico') {response.writeHead(204); response.end(); return;}
      if (!pathname.startsWith('/assets/')) {response.writeHead(404); response.end('Not found'); return;}
      const target = path.resolve(path.join(root, 'public'), pathname.slice('/assets/'.length));
      response.writeHead(200, {'Content-Type': mimeType(target)});
      response.end(await fsp.readFile(target));
    } catch {if (response.headersSent) response.end(); else {response.writeHead(404); response.end('Local asset not found.');}}
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  await fsp.mkdir(outDir, {recursive: true});
  const browser = await puppeteer.launch({executablePath: process.env.CODE_VIDEO_BROWSER_EXECUTABLE || '/usr/local/bin/browser', headless: true, ...browserLaunchOptions(process.env), timeout: 30000});
  try {
    const page = await browser.newPage();
    const monitor = watchPageErrors(page);
    await page.setViewport({width: config.width, height: config.height, deviceScaleFactor: 1});
    await page.goto(origin, {waitUntil: 'load', timeout: 0});
    await page.waitForFunction(() => window.__codeVideoReady || window.__codeVideoError, {timeout: 0});
    const startupError = await page.evaluate(() => window.__codeVideoError);
    if (startupError) throw new Error(startupError);
    monitor.assertHealthy();
    for (const frame of frames) {
      const t0 = Date.now();
      await monitor.race(page.evaluate(index => window.__codeVideoRenderFrame(index), frame), `Scene frame ${frame}`);
      const file = path.join(outDir, `frame-${String(frame).padStart(6, '0')}.png`);
      await page.screenshot({path: file, type: 'png', optimizeForSpeed: true, omitBackground: true, fromSurface: true, captureBeyondViewport: false, clip: {x: 0, y: 0, width: config.width, height: config.height, scale: 1}});
      console.log(`frame ${frame} (t=${(frame / config.fps).toFixed(2)}s) ${Date.now() - t0}ms`);
    }
    const evidence = await page.evaluate(() => window.__codeVideoGetEvidence());
    console.log(`drawCalls=${evidence.drawCalls} triangles=${evidence.triangles}`);
  } finally {
    await browser.close();
    await new Promise(resolve => {server.close(resolve); server.closeAllConnections();});
  }
}
main().catch(error => {console.error(error.stack || error.message); process.exitCode = 1;});
