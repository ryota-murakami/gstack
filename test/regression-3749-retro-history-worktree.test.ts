/**
 * Regression for #3749: /retro kept its history in .context/retros/ inside the
 * working tree, so a run in a linked worktree (Conductor, Claude Code) found
 * none of the main checkout's snapshots, reported "First retro recorded", and
 * wrote its own snapshot where `git worktree remove` deletes it. History now
 * lives in the state root, keyed by project slug (shared by every worktree of
 * a repository), and an existing .context/retros/ is migrated on first use.
 *
 * Runs the real Step 12 bash block (history and the Step 13 snapshot path) from the generated
 * retro/SKILL.md with the gstack install pointed at this checkout.
 */
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ROOT = path.resolve(import.meta.dir, '..');
const SKILL = fs.readFileSync(path.join(ROOT, 'retro', 'SKILL.md'), 'utf-8');
const TMPL = fs.readFileSync(path.join(ROOT, 'retro', 'SKILL.md.tmpl'), 'utf-8');

function bashBlockAfter(heading: string, contains: string): string {
  const start = SKILL.indexOf(heading);
  if (start < 0) throw new Error(`retro/SKILL.md: heading not found: ${heading}`);
  const end = SKILL.indexOf('\n### ', start + heading.length);
  const re = /```bash\n([\s\S]*?)```/g;
  re.lastIndex = start;
  for (let m = re.exec(SKILL); m && m.index < end; m = re.exec(SKILL)) {
    if (m[1].includes(contains)) {
      return m[1].replaceAll('$HOME/.claude/skills/gstack', ROOT).replaceAll('~/.claude/skills/gstack', ROOT);
    }
  }
  throw new Error(`retro/SKILL.md: no bash block containing ${contains} under ${heading}`);
}

const LOAD = bashBlockAfter('### Step 12: Load History & Compare', 'retro').replace('<today>', '2026-11-01');

let tmp: string;
let home: string;

/** Git Bash on Windows prints the state root as given plus `/projects/...`; compare with forward slashes. */
const fwd = (p: string) => p.replaceAll('\\', '/');

function sh(script: string, cwd: string, extra: Record<string, string> = {}) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  for (const k of ['GSTACK_STATE_ROOT', 'GSTACK_STATE_DIR', 'GSTACK_PROJECT_SLUG', 'CLAUDE_PLUGIN_DATA', 'CLAUDE_PROJECT_DIR', 'GSTACK_CAPY', 'GSTACK_RETRO_MIRROR', 'GSTACK_RETRO_MIRROR_DIR']) delete env[k];
  const r = spawnSync('bash', ['-c', script], { cwd, env: { ...env, HOME: tmp, GSTACK_HOME: home, ...extra }, encoding: 'utf-8', timeout: 30_000 });
  return { stdout: fwd(r.stdout ?? ''), stderr: r.stderr ?? '', status: r.status ?? -1 };
}

function git(cwd: string, ...args: string[]) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf-8', timeout: 30_000 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
}

function snapshot(dir: string, name: string, body: object): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify(body));
  return file;
}

/** A main checkout with one commit (fixture-local identity) and a linked worktree under it. */
function layout() {
  const main = path.join(tmp, 'widget');
  fs.mkdirSync(main);
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'remote', 'add', 'origin', 'https://github.com/acme/widget.git');
  git(main, 'config', 'user.name', 'Fixture');
  git(main, 'config', 'user.email', 'fixture@example.com');
  git(main, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(main, 'worktree', 'add', '-q', '-b', 'demo', path.join(main, '.claude', 'worktrees', 'demo'));
  const wt = fs.realpathSync(path.join(main, '.claude', 'worktrees', 'demo'));
  const slug = sh(`'${ROOT}/bin/gstack-slug' --get SLUG`, main).stdout.trim();
  expect(slug).not.toBe('');
  return { main, wt, history: path.join(home, 'projects', slug, 'retros') };
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'retro-3749-')));
  home = path.join(tmp, '.gstack');
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('#3749 retro history is shared across linked worktrees', () => {
  test('Step 12 in a linked worktree finds the main checkout\'s earlier snapshot', () => {
    const { main, wt, history } = layout();
    snapshot(path.join(main, '.context', 'retros'), '2026-10-25-1.json', { date: '2026-10-25', window: '7d' });

    const r = sh(LOAD, wt);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(fwd(path.join(history, '2026-10-25-1.json')));
    expect(fs.existsSync(path.join(history, '2026-10-25-1.json'))).toBe(true);
    expect(fs.existsSync(path.join(main, '.context', 'retros'))).toBe(false);
  });

  test('the snapshot path from a linked worktree is outside the worktree, and the main checkout sees it', () => {
    const { main, wt, history } = layout();
    const save = sh(LOAD, wt);
    expect(save.status).toBe(0);
    const file = save.stdout.match(/^RETRO_FILE: (.+)$/m)?.[1];
    expect(file).toBe(fwd(path.join(history, '2026-11-01-1.json')));
    expect(file!.startsWith(fwd(wt))).toBe(false);
    fs.writeFileSync(file!, JSON.stringify({ date: '2026-11-01', window: '7d' }));

    git(main, 'worktree', 'remove', '--force', wt);
    const fromMain = sh(LOAD, main).stdout;
    expect(fromMain).toContain(file!);
    expect(fromMain).toContain(`RETRO_FILE: ${fwd(path.join(history, '2026-11-01-2.json'))}`);
  });

  test('migration keeps every snapshot: duplicates collapse, same-name differing snapshots get the next number', () => {
    const { main, wt, history } = layout();
    for (const tree of [main, wt]) snapshot(path.join(tree, '.context', 'retros'), '2026-10-18-1.json', { date: '2026-10-18', window: '7d' });
    snapshot(path.join(main, '.context', 'retros'), '2026-10-25-1.json', { date: '2026-10-25', from: 'main' });
    snapshot(path.join(wt, '.context', 'retros'), '2026-10-25-1.json', { date: '2026-10-25', from: 'worktree' });

    const r = sh(LOAD, wt);
    expect(r.status).toBe(0);
    expect(fs.readdirSync(history).sort()).toEqual(['2026-10-18-1.json', '2026-10-25-1.json', '2026-10-25-2.json', '2026-11-01-1.json']);
    const froms = ['2026-10-25-1.json', '2026-10-25-2.json'].map((f) => JSON.parse(fs.readFileSync(path.join(history, f), 'utf-8')).from).sort();
    expect(froms).toEqual(['main', 'worktree']);
    for (const tree of [main, wt]) expect(fs.existsSync(path.join(tree, '.context', 'retros'))).toBe(false);
  });

  test('a .context/retros symlinked to the shared history is left alone, so migration cannot delete it', () => {
    const { wt, history } = layout();
    const kept = snapshot(history, '2026-10-25-1.json', { date: '2026-10-25', window: '7d' });
    fs.mkdirSync(path.join(wt, '.context'), { recursive: true });
    fs.symlinkSync(history, path.join(wt, '.context', 'retros'));

    const r = sh(LOAD, wt);
    expect(r.status).toBe(0);
    expect(fs.readFileSync(kept, 'utf-8')).toContain('2026-10-25');
    expect(r.stdout).toContain(`RETRO_PRIOR: ${fwd(kept)}`);
  });

  test('RETRO_FILE is reserved, so two runs in different worktrees never get the same path', () => {
    const { main, wt, history } = layout();
    const first = sh(LOAD, wt).stdout.match(/^RETRO_FILE: (.+)$/m)?.[1];
    const second = sh(LOAD, main).stdout.match(/^RETRO_FILE: (.+)$/m)?.[1];
    expect(first).toBe(fwd(path.join(history, '2026-11-01-1.json')));
    expect(second).toBe(fwd(path.join(history, '2026-11-01-2.json')));
    expect(fs.readFileSync(first!, 'utf-8').trim()).toBe('{}');
  });

  test('the gbrain prior-retros query reads the same state-root history', () => {
    expect(TMPL).toContain('glob: "{gstack_state_root}/projects/{repo_slug}/retros/*.json"');
    expect(TMPL).not.toContain('glob: ".context/retros/*.json"');
  });

  test('global retro history uses the metrics helper so Capy can move it onto the Drive', () => {
    expect(TMPL).toContain('"$_RM" --history --global');
    expect(TMPL).toContain('"$_RM" --history --global --next "$today"');
    expect(TMPL).not.toContain('ls -t "$GSTACK_STATE_ROOT"/retros/global-*.json');
    expect(TMPL).not.toContain('mkdir -p "$GSTACK_STATE_ROOT"/retros');
  });
});

describe('#4766 retro history survives a replacement Capy machine', () => {
  test('Step 12 uses exactly one Captain drive as authoritative history and a fresh state root reads the same snapshots', () => {
    // Arrange
    const { main, wt, history } = layout();
    const captain = path.join(tmp, '.capy', 'drive', 'captain-minder');
    fs.mkdirSync(path.join(captain, 'approvals'), { recursive: true });
    snapshot(history, '2026-10-25-1.json', { date: '2026-10-25', window: '7d' });
    const driveHistory = path.join(captain, 'retros', sh(`'${ROOT}/bin/gstack-slug' --get SLUG`, main).stdout.trim());

    // Act
    const first = sh(LOAD, wt, { GSTACK_CAPY: '1' });

    // Assert
    expect(first.status).toBe(0);
    expect(first.stdout).toContain(`RETRO_HISTORY_DIR: ${fwd(driveHistory)}`);
    expect(first.stdout).toContain('RETRO_HISTORY_MIRROR: captain drive');
    expect(first.stdout).toContain('RETRO_HISTORY_MIRROR_MIGRATED: 1 into the Drive');
    const reserved = first.stdout.match(/^RETRO_FILE: (.+)$/m)?.[1];
    expect(reserved).toBe(fwd(path.join(driveHistory, '2026-11-01-1.json')));
    fs.writeFileSync(reserved!, JSON.stringify({ date: '2026-11-01', window: '7d' }));

    // Act: a replacement machine has the same Drive but an empty state root.
    const fresh = sh(LOAD, wt, { GSTACK_CAPY: '1', GSTACK_HOME: path.join(tmp, '.gstack-fresh') });

    // Assert
    expect(fresh.status).toBe(0);
    expect(fresh.stdout).toContain(`RETRO_PRIOR: ${fwd(path.join(driveHistory, '2026-11-01-1.json'))}`);
    expect(fresh.stdout).toContain(`RETRO_PRIOR: ${fwd(path.join(driveHistory, '2026-10-25-1.json'))}`);
    expect(fresh.stdout).toContain(`RETRO_FILE: ${fwd(path.join(driveHistory, '2026-11-01-2.json'))}`);
    expect(fs.existsSync(path.join(tmp, '.gstack-fresh', 'projects'))).toBe(false);
  });

  test('two Captain drives are ambiguous, so the private project-user Drive is the fallback; the opt-out keeps the state root', () => {
    // Arrange
    const { main, wt } = layout();
    const drive = path.join(tmp, '.capy', 'drive');
    fs.mkdirSync(path.join(drive, 'captain-one', 'approvals'), { recursive: true });
    fs.mkdirSync(path.join(drive, 'captain-two', 'approvals'), { recursive: true });
    const projectUser = path.join(drive, 'project-user-widget-garry');
    fs.mkdirSync(projectUser, { recursive: true });
    const slug = sh(`'${ROOT}/bin/gstack-slug' --get SLUG`, main).stdout.trim();

    // Act
    const mirrored = sh(LOAD, wt, { GSTACK_CAPY: '1' });
    const explicitRoot = path.join(tmp, 'explicit-retro-drive');
    const explicit = sh(LOAD, wt, { GSTACK_CAPY: '1', GSTACK_RETRO_MIRROR_DIR: explicitRoot, GSTACK_HOME: path.join(tmp, '.gstack-explicit') });
    const optedOut = sh(LOAD, wt, { GSTACK_CAPY: '1', GSTACK_RETRO_MIRROR: '0', GSTACK_HOME: path.join(tmp, '.gstack-optout') });

    // Assert
    expect(mirrored.stdout).toContain(`RETRO_HISTORY_DIR: ${fwd(path.join(projectUser, 'retros', slug))}`);
    expect(mirrored.stdout).toContain('RETRO_HISTORY_MIRROR: project-user drive');
    expect(explicit.stdout).toContain(`RETRO_HISTORY_DIR: ${fwd(path.join(explicitRoot, slug))}`);
    expect(explicit.stdout).toContain('RETRO_HISTORY_MIRROR: GSTACK_RETRO_MIRROR_DIR');
    expect(optedOut.stdout).toContain(`RETRO_HISTORY_DIR: ${fwd(path.join(tmp, '.gstack-optout', 'projects', slug, 'retros'))}`);
    expect(optedOut.stdout).not.toContain('RETRO_HISTORY_MIRROR:');
  });

  test('a Captain drive created later inherits snapshots written while the project-user Drive was authoritative', () => {
    // Arrange
    const { main, wt } = layout();
    const drive = path.join(tmp, '.capy', 'drive');
    const projectUser = path.join(drive, 'project-user-widget-garry');
    fs.mkdirSync(projectUser, { recursive: true });
    const slug = sh(`'${ROOT}/bin/gstack-slug' --get SLUG`, main).stdout.trim();
    const projectHistory = path.join(projectUser, 'retros', slug);
    const captainHistory = path.join(drive, 'captain-minder', 'retros', slug);

    // Act: the first machine has no Captain drive yet.
    const before = sh(LOAD, wt, { GSTACK_CAPY: '1' });
    const firstFile = before.stdout.match(/^RETRO_FILE: (.+)$/m)?.[1];
    expect(firstFile).toBe(fwd(path.join(projectHistory, '2026-11-01-1.json')));
    fs.writeFileSync(firstFile!, JSON.stringify({ date: '2026-11-01', window: '7d', origin: 'project-user' }));

    // Act: the Captain creates its approvals directory before the next machine runs /retro.
    fs.mkdirSync(path.join(drive, 'captain-minder', 'approvals'), { recursive: true });
    const after = sh(LOAD, wt, { GSTACK_CAPY: '1', GSTACK_HOME: path.join(tmp, '.gstack-next-machine') });

    // Assert
    expect(after.status).toBe(0);
    expect(after.stdout).toContain(`RETRO_HISTORY_DIR: ${fwd(captainHistory)}`);
    expect(after.stdout).toContain('RETRO_HISTORY_MIRROR: captain drive');
    expect(after.stdout).toContain(`RETRO_PRIOR: ${fwd(path.join(captainHistory, '2026-11-01-1.json'))}`);
    expect(JSON.parse(fs.readFileSync(path.join(captainHistory, '2026-11-01-1.json'), 'utf-8')).origin).toBe('project-user');
  });

  test('global retro history uses the owner-private project-user Drive outside a repository, never a Captain drive', () => {
    // Arrange
    const drive = path.join(tmp, '.capy', 'drive');
    fs.mkdirSync(path.join(drive, 'captain-minder', 'approvals'), { recursive: true });
    const projectUser = path.join(drive, 'project-user-gstack-garry');
    fs.mkdirSync(projectUser, { recursive: true });
    const script = `'${ROOT}/bin/gstack-retro-metrics' --history --global --next 2026-11-01`;

    // Act
    const r = sh(script, tmp, { GSTACK_CAPY: '1' });

    // Assert
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`RETRO_HISTORY_DIR: ${fwd(path.join(projectUser, 'retros', 'global'))}`);
    expect(r.stdout).toContain('RETRO_HISTORY_MIRROR: project-user drive');
    expect(r.stdout).toContain(`RETRO_FILE: ${fwd(path.join(projectUser, 'retros', 'global', 'global-2026-11-01-1.json'))}`);
    expect(r.stdout).not.toContain('captain-minder/retros');
  });

  test('migrating a same-name differing snapshot into the Drive preserves both copies instead of overwriting', () => {
    // Arrange
    const { main, wt, history } = layout();
    const captain = path.join(tmp, '.capy', 'drive', 'captain-minder');
    fs.mkdirSync(path.join(captain, 'approvals'), { recursive: true });
    const slug = sh(`'${ROOT}/bin/gstack-slug' --get SLUG`, main).stdout.trim();
    const driveHistory = path.join(captain, 'retros', slug);
    snapshot(history, '2026-10-25-1.json', { date: '2026-10-25', from: 'state-root' });
    snapshot(driveHistory, '2026-10-25-1.json', { date: '2026-10-25', from: 'drive' });

    // Act
    const r = sh(LOAD, wt, { GSTACK_CAPY: '1' });

    // Assert
    expect(r.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(driveHistory, '2026-10-25-1.json'), 'utf-8')).from).toBe('drive');
    expect(JSON.parse(fs.readFileSync(path.join(driveHistory, '2026-10-25-2.json'), 'utf-8')).from).toBe('state-root');
    expect(r.stdout).toContain('RETRO_HISTORY_MIRROR_MIGRATED: 1 into the Drive');
  });
});
