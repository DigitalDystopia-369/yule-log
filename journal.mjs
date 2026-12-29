import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';

const CONNECTOR = process.env.GITHUB_CONNECTOR || 'http://sprite.internal/v1/gateway/github/I3oqxlY4EV6e8mC8F1-VUA';
const JOURNAL = join(os.homedir(), 'yule-journal.jsonl');
const COCOA = join(os.homedir(), 'yule-cocoa.json');

async function gh(path) {
  const res = await fetch(`${CONNECTOR}${path}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'yule-log-journal' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub connector ${path} -> ${res.status}`);
  return res.json();
}

async function main() {
  const user = await gh('/user');
  const repos = await gh('/user/repos?sort=updated&per_page=8&affiliation=owner');
  const search = await gh(`/search/issues?q=${encodeURIComponent(`author:${user.login} is:pr is:open`)}&per_page=1`);
  const top = repos[0] || {};
  let cocoaBreaks = 0;
  try { cocoaBreaks = JSON.parse(await readFile(COCOA, 'utf8')).count || 0; } catch {}
  const entry = {
    date: new Date().toISOString(),
    login: user.login,
    publicRepos: user.public_repos || repos.length,
    openContributions: search.total_count || 0,
    topRepo: top.full_name || null,
    topRepoPushedAt: top.pushed_at || null,
    cocoaBreaks,
  };
  await appendFile(JOURNAL, `${JSON.stringify(entry)}\n`, 'utf8');
  console.log(`Hearth journal entry written: ${entry.date} · ${entry.publicRepos} repos · ${entry.openContributions} open PRs`);
}

main().catch((err) => {
  console.error(`Hearth journal failed: ${err?.message || err}`);
  process.exitCode = 1;
});
