import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
await build({ entryPoints: ['src/types.ts', 'src/lifecycle.ts', 'src/workspace.ts', 'src/backup.ts', 'src/background.ts', 'src/pageDisplay.ts', 'src/ResultsPanel.tsx', 'src/ExplorationOverview.tsx', 'src/cleanup.ts', 'src/cleanupClient.ts', 'src/CleanupDialog.tsx', 'src/appearance.ts', 'src/navigation.ts', 'src/drills.ts', 'src/layout.ts', 'src/research.ts', 'tests/fixtures/large-closed.ts'],
  outdir: '.test-build', outbase: '.', bundle: true, platform: 'node', format: 'esm', target: 'node24', logLevel: 'silent', jsx: 'automatic', external: ['react', 'react-dom'] });
const result = spawnSync(process.execPath, ['--test', 'tests/workspace.test.mjs', 'tests/background.test.mjs', 'tests/results.test.mjs', 'tests/overview.test.mjs', 'tests/cleanup.test.mjs', 'tests/cleanup-client.test.mjs', 'tests/appearance.test.mjs', 'tests/drills.test.mjs', 'tests/layout.test.mjs'], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
