import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const CONNECTOR = process.env.GITHUB_CONNECTOR || 'http://sprite.internal/v1/gateway/github/I3oqxlY4EV6e8mC8F1-VUA';
const CACHE_MS = 60_000;
const COCOA_FILE = join(os.homedir(), 'yule-cocoa.json');
const JOURNAL_FILE = join(os.homedir(), 'yule-journal.jsonl');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

let cache = { at: 0, data: null };

async function readCocoa() {
  try {
    const raw = JSON.parse(await readFile(COCOA_FILE, 'utf8'));
    return Number.isFinite(raw.count) ? Math.max(0, Math.floor(raw.count)) : 0;
  } catch {
    return 0;
  }
}

async function writeCocoa(count) {
  await writeFile(COCOA_FILE, JSON.stringify({ count, updatedAt: new Date().toISOString() }), 'utf8');
}

async function readJournal() {
  try {
    const lines = (await readFile(JOURNAL_FILE, 'utf8')).split('\n').filter(Boolean);
    const entries = lines.slice(-7).map((line) => JSON.parse(line));
    return { count: lines.length, entries };
  } catch {
    return { count: 0, entries: [] };
  }
}

async function gh(path) {
  const res = await fetch(`${CONNECTOR}${path}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'yule-log-hackmas' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub connector ${path} -> ${res.status}`);
  return res.json();
}

function daysAgo(iso) {
  return Math.max(0, (Date.now() - Date.parse(iso)) / 86_400_000);
}

function verdictFor(repo, openPRs, openIssues) {
  const age = daysAgo(repo.pushed_at || repo.updated_at);
  if (age <= 2 && openPRs === 0 && openIssues <= 5) return { label: 'Nice', tone: 'nice', note: 'Fresh commits and a tidy list. Santa approves.' };
  if (age <= 7 && openPRs <= 2 && openIssues <= 10) return { label: 'Nice-ish', tone: 'warm', note: 'Mostly nice. A little cocoa and a review pass will do.' };
  if (openPRs > 0) return { label: 'Needs cocoa', tone: 'warm', note: `${openPRs} open pull request${openPRs === 1 ? '' : 's'} waiting by the fire.` };
  if (age > 14 && openIssues > 0) return { label: 'Coal watch', tone: 'coal', note: 'Quiet for a fortnight and still some open issues.' };
  return { label: 'Warm', tone: 'warm', note: 'Steady embers. Nothing urgent on the hearth.' };
}

function niceScore(repo, openPRs, openIssues) {
  const age = daysAgo(repo.pushed_at || repo.updated_at);
  let score = 50;
  score += Math.min(20, Math.log10((repo.stargazers_count || 0) + 1) * 10);
  score += age <= 2 ? 20 : age <= 7 ? 10 : age <= 14 ? 0 : -15;
  score -= Math.min(20, openPRs * 4 + openIssues * 1.5);
  return Math.max(5, Math.min(99, Math.round(score)));
}

function eventLine(e) {
  const repo = e.repo?.name || 'somewhere cozy';
  if (e.type === 'PushEvent') {
    const n = e.payload?.commits?.length || e.payload?.size || 0;
    return { icon: '🕯️', title: `Pushed ${n} commit${n === 1 ? '' : 's'}`, detail: repo };
  }
  if (e.type === 'PullRequestEvent') {
    return { icon: e.payload?.action === 'closed' && e.payload?.pull_request?.merged ? '🎁' : '📬', title: `PR ${e.payload?.action || 'updated'}`, detail: `${e.payload?.pull_request?.title || 'a pull request'} · ${repo}` };
  }
  if (e.type === 'IssuesEvent') return { icon: '📝', title: `Issue ${e.payload?.action || 'updated'}`, detail: `${e.payload?.issue?.title || 'an issue'} · ${repo}` };
  if (e.type === 'ReleaseEvent') return { icon: '🎄', title: `Released ${e.payload?.release?.tag_name || ''}`.trim(), detail: repo };
  if (e.type === 'CreateEvent') return { icon: '✨', title: `Created ${e.payload?.ref_type || 'something'}`, detail: repo };
  if (e.type === 'WatchEvent') return { icon: '⭐', title: 'Starred a repo', detail: repo };
  return { icon: '🔥', title: e.type?.replace(/Event$/, '') || 'Activity', detail: repo };
}

async function buildBriefing() {
  if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
  const user = await gh('/user');
  const reposRaw = await gh('/user/repos?sort=updated&per_page=8&affiliation=owner');
  const [eventsRaw, openPRsRaw, repos] = await Promise.all([
    gh(`/users/${user.login}/events/public?per_page=30`).catch(() => []),
    gh(`/search/issues?q=${encodeURIComponent(`author:${user.login} is:pr is:open`)}&per_page=12&sort=updated`).catch(() => ({ items: [], total_count: 0 })),
    Promise.all(reposRaw.slice(0, 8).map(async (r) => {
      let pulls = [], issues = [];
      try {
        const [pullsRaw, issuesRaw] = await Promise.all([
          gh(`/repos/${r.full_name}/pulls?state=open&per_page=5`),
          gh(`/repos/${r.full_name}/issues?state=open&per_page=8`),
        ]);
        pulls = pullsRaw;
        issues = issuesRaw.filter((i) => !i.pull_request);
      } catch (err) {
        // A single repo can be empty or have issues disabled; keep the hearth burning.
      }
      const openPRs = pulls.length;
      const openIssues = issues.length;
      const verdict = verdictFor(r, openPRs, openIssues);
      return {
        name: r.name,
        full_name: r.full_name,
        html_url: r.html_url,
        description: r.description || 'A quiet little repository by the fire.',
        language: r.language || 'Mystery',
        stars: r.stargazers_count || 0,
        forks: r.forks_count || 0,
        updated_at: r.updated_at,
        pushed_at: r.pushed_at,
        openPRs,
        openIssues,
        pulls: pulls.slice(0, 3).map((p) => ({ title: p.title, url: p.html_url, draft: p.draft })),
        issues: issues.slice(0, 3).map((i) => ({ title: i.title, url: i.html_url })),
        verdict,
        niceScore: niceScore(r, openPRs, openIssues),
      };
    })),
  ]);
  const events = eventsRaw.slice(0, 10).map((e) => ({ ...eventLine(e), time: e.created_at, type: e.type }));
  const openContributions = (openPRsRaw.items || []).map((p) => {
    const ageDays = Math.max(0, Math.floor((Date.now() - Date.parse(p.created_at || p.updated_at)) / 86_400_000));
    const verdict = ageDays <= 2 ? 'Fresh' : ageDays <= 7 ? 'Waiting' : ageDays <= 14 ? 'Needs cocoa' : 'Coal watch';
    return {
      title: p.title,
      number: p.number,
      repo: (p.repository_url || '').split('/repos/')[1] || 'unknown/repo',
      url: p.html_url,
      created_at: p.created_at || p.updated_at,
      updated_at: p.updated_at,
      ageDays,
      verdict,
      comments: p.comments || 0,
      draft: Boolean(p.draft),
    };
  });
  const totalPRs = repos.reduce((s, r) => s + r.openPRs, 0);
  const totalIssues = repos.reduce((s, r) => s + r.openIssues, 0);
  const totalStars = repos.reduce((s, r) => s + r.stars, 0);
  const freshest = [...repos].sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at))[0];
  const neediest = [...repos].sort((a, b) => b.openPRs * 3 + b.openIssues - (a.openPRs * 3 + a.openIssues))[0];
  const nicest = [...repos].sort((a, b) => b.niceScore - a.niceScore)[0];
  const data = {
    profile: { login: user.login, name: user.name || user.login, avatar_url: user.avatar_url, html_url: user.html_url, public_repos: user.public_repos || reposRaw.length },
    generatedAt: new Date().toISOString(),
    sprite: { hostname: os.hostname(), runtime: `Node ${process.version}`, connector: 'GitHub (read-only via Sprites connector)' },
    stats: { repos: user.public_repos || reposRaw.length, shown: repos.length, openPRs: totalPRs, openIssues: totalIssues, openContributions: openPRsRaw.total_count || openContributions.length, stars: totalStars, events: events.length },
    repos,
    events,
    openContributions,
    advice: {
      attention: totalPRs + totalIssues === 0 || !neediest ? 'Everything is quiet by the fire. No open PRs or issues across your recent repositories — a good night to polish a README or take a cocoa break.' : `${neediest.full_name} has the fullest plate: ${neediest.openPRs} open PR${neediest.openPRs === 1 ? '' : 's'} and ${neediest.openIssues} open issue${neediest.openIssues === 1 ? '' : 's'}. Pull up a chair and give it ten minutes.`,
      shipped: freshest ? `The freshest ember is ${freshest.full_name}, last pushed ${daysAgo(freshest.pushed_at).toFixed(1)} day(s) ago. ${freshest.verdict.note}` : 'No recent pushes found.',
      cocoa: nicest ? `${nicest.full_name} is the nicest repo on the hearth today with a Nice-o-meter of ${nicest.niceScore}. Take a cocoa break — you earned it.` : 'Take a cocoa break anyway. It is Hack-mas.',
    },
  };
  cache = { at: Date.now(), data };
  return data;
}

async function serveStatic(res, pathname) {
  const safe = normalize(pathname).replace(/^([/\\])+/, '');
  if (safe.includes('..')) { res.writeHead(403); res.end('Forbidden'); return; }
  const file = join(ROOT, 'public', safe === '' ? 'index.html' : safe);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, host: os.hostname(), time: new Date().toISOString() }));
      return;
    }
    if (url.pathname === '/api/briefing') {
      if (url.searchParams.has('fresh')) cache = { at: 0, data: null };
      const data = await buildBriefing();
      const cocoaCount = await readCocoa();
      const journal = await readJournal();
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ...data, cocoaCount, journal }));
      return;
    }
    if (url.pathname === '/api/cocoa' && req.method === 'POST') {
      const count = (await readCocoa()) + 1;
      await writeCocoa(count);
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ count }));
      return;
    }
    if (url.pathname === '/api/advice') {
      const data = await buildBriefing();
      const topic = url.searchParams.get('topic') || 'attention';
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ topic, text: data.advice[topic] || data.advice.attention }));
      return;
    }
    await serveStatic(res, url.pathname);
  } catch (err) {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: String(err?.message || err) }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Yule Log is warming up on http://0.0.0.0:${PORT}`);
});
