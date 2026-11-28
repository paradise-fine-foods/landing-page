import type { AstroIntegration } from 'astro';
import { getViteConfig } from 'astro/config';
import { join } from 'node:path';
import { createServer } from 'vite';

export async function createComponentTestServer(root: string, integrations: AstroIntegration[] = []) {
  const loadConfig = getViteConfig({
    root,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
    resolve: { alias: { '@': join(root, 'src') } },
  }, { root, configFile: false, logLevel: 'silent', integrations });

  const config = await loadConfig({ command: 'serve', mode: 'test', isSsrBuild: false, isPreview: false });
  return createServer({ ...config, configFile: false });
}
