const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const yaml = require('js-yaml');

const { jobs } = yaml.load(
  fs.readFileSync(path.join(__dirname, '../.github/workflows/release.yml'), 'utf8'),
);
const step = (job, name) => jobs[job].steps.find((entry) => entry.name === name);

describe('release workflow', () => {
  test('archives installed dependencies before versioning without resolving new versions', () => {
    const steps = jobs.setup.steps;
    expect(steps.indexOf(step('setup', 'NPM install'))).toBeLessThan(
      steps.indexOf(step('setup', 'Archive release dependencies')),
    );
    expect(steps.indexOf(step('setup', 'Save release dependencies'))).toBeLessThan(
      steps.indexOf(step('setup', 'Version')),
    );
    expect(steps.filter((entry) => /npm (ci|install)\b/.test(entry.run || ''))).toEqual([
      step('setup', 'NPM install'),
    ]);
  });

  test.each(['release-npm', 'release-github'])(
    '%s restores setup dependencies at the release commit without reinstalling',
    (job) => {
      expect(step(job, 'Checkout release commit').with.ref).toBe(
        '${{ needs.setup.outputs.release-sha }}',
      );
      const upload = step('setup', 'Save release dependencies');
      const download = step(job, 'Download release dependencies');
      expect(download.uses).toMatch(/^actions\/download-artifact@/);
      expect(download.with.name).toBe(upload.with.name);
      expect(download.with.path).toBe('${{ runner.temp }}');
      expect(upload.with.path).toBe('${{ runner.temp }}/release-dependencies.tar.gz');
      expect(upload.with.overwrite).toBe(true);
      const restoreIndex = jobs[job].steps.indexOf(step(job, 'Restore release dependencies'));
      const releaseIndex = jobs[job].steps.findIndex((entry) =>
        /npm run release:/.test(entry.run || ''),
      );
      expect(restoreIndex).toBeGreaterThan(jobs[job].steps.indexOf(download));
      expect(restoreIndex).toBeLessThan(releaseIndex);
      expect(jobs[job].steps.some((entry) => /npm (ci|install)\b/.test(entry.run || ''))).toBe(
        false,
      );
    },
  );

  test('updates the lockfile only after publishing, on the latest master', () => {
    const lockfileJobs = Object.keys(jobs).filter((job) =>
      jobs[job].steps.some((entry) => /--package-lock-only/.test(entry.run || '')),
    );
    expect(lockfileJobs).toEqual(['cleanup']);
    expect(jobs.cleanup.needs).toEqual(['release-npm', 'release-github']);
    expect(jobs.cleanup.permissions).toEqual({ contents: 'write' });
    expect(jobs.cleanup.if).toBeUndefined();
    expect(step('cleanup', 'Checkout master').with.ref).toBe('master');
    expect(step('cleanup', 'Update root package-lock.json').run).toBe(
      'npm install --package-lock-only --ignore-scripts',
    );
    expect(step('cleanup', 'Commit package-lock update').run).toContain(
      'if ! git diff --cached --quiet; then',
    );
  });

  (process.platform === 'win32' ? test.skip : test)(
    'the archive preserves workspace links, nested dependencies and executable files',
    () => {
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'koop-release-'));
      const source = path.join(temp, 'source');
      const destination = path.join(temp, 'destination');
      const options = { env: { ...process.env, RUNNER_TEMP: temp } };
      try {
        fs.mkdirSync(path.join(source, 'node_modules/@koopjs'), { recursive: true });
        fs.mkdirSync(path.join(source, 'node_modules/.bin'));
        fs.mkdirSync(path.join(source, 'packages/core/node_modules/nested'), { recursive: true });
        fs.mkdirSync(destination);
        fs.symlinkSync('../../packages/core', path.join(source, 'node_modules/@koopjs/koop-core'));
        fs.writeFileSync(path.join(source, 'node_modules/.bin/tool'), '#!/bin/sh\nexit 0\n', {
          mode: 0o755,
        });
        fs.writeFileSync(
          path.join(source, 'packages/core/node_modules/nested/index.js'),
          'module.exports = 1;',
        );
        execFileSync(
          'bash',
          ['-eo', 'pipefail', '-c', step('setup', 'Archive release dependencies').run],
          {
            ...options,
            cwd: source,
          },
        );

        fs.mkdirSync(path.join(destination, 'packages/core'), { recursive: true });
        fs.writeFileSync(
          path.join(destination, 'packages/core/package.json'),
          '{"version":"2.0.0"}',
        );
        execFileSync(
          'bash',
          ['-e', '-c', step('release-npm', 'Restore release dependencies').run],
          {
            ...options,
            cwd: destination,
          },
        );
        expect(fs.readlinkSync(path.join(destination, 'node_modules/@koopjs/koop-core'))).toBe(
          '../../packages/core',
        );
        expect(
          fs.readFileSync(
            path.join(destination, 'node_modules/@koopjs/koop-core/package.json'),
            'utf8',
          ),
        ).toBe('{"version":"2.0.0"}');
        expect(
          fs.readFileSync(
            path.join(destination, 'packages/core/node_modules/nested/index.js'),
            'utf8',
          ),
        ).toBe('module.exports = 1;');
        expect(fs.statSync(path.join(destination, 'node_modules/.bin/tool')).mode & 0o111).toBe(
          0o111,
        );
      } finally {
        fs.rmSync(temp, { recursive: true, force: true });
      }
    },
  );
});
