import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { createFakeDirectusServer } from './fake-directus-server.mjs';

const projectRoot = resolve(import.meta.dirname, '..');
const distDir = join(projectRoot, 'dist');
const config = join(distDir, 'server', 'wrangler.json');
const node = Bun.which('node');
if (!node) throw new Error('Node.js is required to run the Wrangler fixture smoke.');
if (!existsSync(config)) throw new Error(`Built Worker config was not found at ${config}.`);
if (!existsSync(join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js'))) {
  throw new Error('The installed Wrangler CLI is required to run the fixture smoke.');
}

let directus;
let persistDir;
let worker;
let stdoutReader;
let stderrReader;
let output;
let workerLog = [];
try {
  const port = await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not allocate a local port.'));
        return;
      }
      const allocatedPort = address.port;
      server.close((error) => error ? reject(error) : resolvePort(allocatedPort));
    });
  });
  directus = await createFakeDirectusServer({ adminSecret: 'task3-fixture-only' });
  const baseUrl = `http://127.0.0.1:${port}`;
  persistDir = mkdtempSync(join(tmpdir(), `finefoods-task3-${randomUUID()}-`));
  worker = Bun.spawn([
    node,
    join(projectRoot, 'node_modules', 'wrangler', 'bin', 'wrangler.js'),
    'dev',
    '--config',
    config,
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--var',
    `DIRECTUS_URL:${directus.url}/`,
    '--persist-to',
    persistDir,
  ], {
    cwd: projectRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const collect = async (reader) => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      workerLog.push(new TextDecoder().decode(value));
    }
  };
  stdoutReader = worker.stdout.getReader();
  stderrReader = worker.stderr.getReader();
  output = Promise.all([collect(stdoutReader), collect(stderrReader)]);
  const fetchLocal = (path, init = {}) => fetch(`${baseUrl}${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(10_000),
  });

  console.log('Built Worker fixture smoke: starting Wrangler against the local fake Directus server.');
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (worker.exitCode !== null) break;
    try {
      const response = await fetchLocal('/en/', { signal: AbortSignal.timeout(2_000) });
      if (response.status === 200) {
        ready = true;
        await response.body?.cancel();
        break;
      }
    } catch {
      // Wrangler may still be starting.
    }
    await Bun.sleep(250);
  }
  if (!ready) throw new Error(`Built Worker did not become ready.\n${workerLog.join('')}`);

  const root = await fetchLocal('/');
  const rootHtml = await root.text();
  if (root.status !== 200 || root.headers.has('location') || !rootHtml.includes('Nội dung CMS lúc chạy')) {
    throw new Error(`GET / did not render the Vietnamese home page in place (status ${root.status}).`);
  }
  const head = await fetchLocal('/', { method: 'HEAD' });
  if (head.status !== 200 || head.headers.has('location') || (await head.arrayBuffer()).byteLength !== 0) {
    throw new Error(`HEAD / did not render the Vietnamese home page in place (status ${head.status}).`);
  }
  for (const path of ['/vi/', '/en/', '/en/products/task9-product/']) {
    const response = await fetchLocal(path);
    if (response.status !== 200 || response.headers.has('location')) {
      throw new Error(`${path} returned ${response.status} or redirected.`);
    }
    const html = await response.text();
    if (path === '/vi/' && !html.includes('Nội dung CMS lúc chạy')) {
      throw new Error('/vi/ did not render the fixture home page.');
    }
    if (path === '/en/products/task9-product/' && !html.includes('Task 9 Product')) {
      throw new Error('The fixture product detail route did not render its published product.');
    }
  }
  if (!/rel="canonical" href="https:\/\/paradisefinefoods\.com\.vn\/vi\/"/.test(rootHtml)) {
    throw new Error('GET / did not emit the absolute .com.vn Vietnamese canonical URL.');
  }

  const dimensions = new URLSearchParams({ width: '640', height: '480', fit: 'cover', format: 'webp' });
  const image = await fetchLocal(`/api/cms-images/92000000-0000-4000-8000-000000000001?${dimensions}`);
  const upstream = await fetch(new URL(`/assets/92000000-0000-4000-8000-000000000001?${dimensions}`, directus.url));
  const [imageBytes, upstreamBytes] = await Promise.all([image.arrayBuffer(), upstream.arrayBuffer()]);
  if (image.status !== 200 || !image.headers.get('content-type')?.startsWith('image/png')) {
    throw new Error(`Valid proxy image returned ${image.status} with ${image.headers.get('content-type')}.`);
  }
  if (Buffer.compare(Buffer.from(imageBytes), Buffer.from(upstreamBytes)) !== 0) {
    throw new Error('Valid proxy image bytes differ from the fixture Directus response.');
  }
  const invalidImage = await fetchLocal(`/api/cms-images/invalid%21?${dimensions}`);
  if (invalidImage.status !== 400) throw new Error(`Invalid proxy request returned ${invalidImage.status}, expected 400.`);
  console.log('Built Worker fixture smoke: GET / and HEAD / are 200 without Location; /vi/, /en/, and detail render; canonical is .com.vn; valid proxy bytes match fixture and invalid proxy is 400.');
} finally {
  const cleanupErrors = [];
  const cleanup = async (label, action) => {
    try {
      await action();
    } catch (error) {
      cleanupErrors.push(new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`, { cause: error }));
    }
  };

  if (worker) {
    await cleanup('Could not stop Wrangler', async () => {
      if (process.platform === 'win32') {
        // Stop Wrangler and its owned runtime tree before deleting SQLite state it may hold open.
        let stoppedTree;
        try {
          stoppedTree = Bun.spawnSync(['taskkill', '/PID', String(worker.pid), '/T', '/F'], { stdout: 'ignore', stderr: 'ignore' });
        } catch {
          // Fall back to stopping the tracked child if taskkill cannot be started.
        }
        if ((!stoppedTree || stoppedTree.exitCode !== 0) && worker.exitCode === null) worker.kill();
      } else if (worker.exitCode === null) {
        worker.kill();
      }
      await worker.exited;
    });
  }

  if (stdoutReader) await cleanup('Could not cancel Wrangler stdout reader', () => stdoutReader.cancel());
  if (stderrReader) await cleanup('Could not cancel Wrangler stderr reader', () => stderrReader.cancel());
  if (output) await cleanup('Could not finish collecting Wrangler output', () => output);
  if (directus) await cleanup('Could not close fake Directus', () => directus.close());

  if (persistDir) await cleanup('Could not remove temporary Worker state', async () => {
    const tempRoot = resolve(tmpdir());
    const target = resolve(persistDir);
    if (!target.startsWith(`${tempRoot}${sep}`) || !basename(target).startsWith('finefoods-task3-')) {
      throw new Error(`Refusing to remove unexpected temporary Worker state path: ${target}`);
    }
    let removed = false;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        await rm(target, { recursive: true, force: true });
        removed = true;
        break;
      } catch (error) {
        if (!['EBUSY', 'EPERM'].includes(error?.code) || attempt === 39) {
          throw new Error(`Could not remove temporary Worker state at ${target}; Wrangler cleanup did not release every owned handle.`, { cause: error });
        }
        await Bun.sleep(250);
      }
    }
    if (!removed) throw new Error(`Could not remove temporary Worker state at ${target}.`);
  });

  if (cleanupErrors.length > 0) {
    for (const error of cleanupErrors) console.error(`Built Worker fixture smoke cleanup error: ${error.message}`);
    throw new AggregateError(cleanupErrors, 'Built Worker fixture smoke cleanup failed.');
  }
  if (worker || directus || persistDir) console.log('Built Worker fixture smoke: Wrangler tree and fake Directus stopped; temporary state removed.');
}
