import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { loadConfig, getSecretEnvFilePaths } from '../src/config/loader.js';
import { scanFilesystem } from '../src/scanner/filesystem.js';
import type { LintContext } from '../src/config/loader.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(__dirname, 'fixtures');
export const WORKSPACE_ROOT = dirname(__dirname);

export function makeCtx(fixture: string): LintContext {
  const root = join(FIXTURES, fixture);
  const config = loadConfig(root);
  return {
    root,
    config,
    scan: scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) }),
  };
}
