const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function render(data) {
  $('loading').classList.add('hidden');
  $('error').classList.add('hidden');
  $('dashboard').classList.remove('hidden');
  $('avatar').src = data.profile.avatar_url;
  $('avatar').alt = data.profile.login;
  $('greeting').textContent = `Good evening, ${data.profile.name}.`;
  $('profile-sub').innerHTML = `@${esc(data.profile.login)} · ${data.stats.repos} public repositories · <a href="${esc(data.profile.html_url)}" target="_blank" rel="noreferrer">GitHub profile</a>`;
  $('sprite-host').textContent = data.sprite.hostname;
  $('runtime').textContent = `${data.sprite.runtime} · ${data.sprite.connector}`;
  $('generated').textContent = `· GitHub data refreshed ${new Date(data.generatedAt).toLocaleString()}`;
  $('stat-repos').textContent = data.stats.repos;
  $('stat-prs').textContent = data.stats.openContributions ?? data.stats.openPRs;
  $('stat-issues').textContent = data.stats.openIssues;
  $('stat-stars').textContent = data.stats.stars;
  $('cocoa-count').textContent = data.cocoaCount || 0;
  $('advice').textContent = data.advice.attention;
  $('timeline').innerHTML = data.events.length ? data.events.map((e) => `<li><span class="t-icon">${e.icon}</span><div><strong>${esc(e.title)}</strong><small>${esc(e.detail)}</small></div><time>${esc(timeAgo(e.time))}</time></li>`).join('') : '<li><span class="t-icon">🕯️</span><div><strong>No recent public activity.</strong><small>The hearth is quiet tonight.</small></div></li>';
  $('contributions').innerHTML = (data.openContributions || []).length ? data.openContributions.map((p) => `<a class="contrib-card" href="${esc(p.url)}" target="_blank" rel="noreferrer"><span class="contrib-repo">${esc(p.repo)} #${p.number} <em class="contrib-badge">${esc(p.verdict || 'Waiting')}</em></span><strong>${esc(p.title)}</strong><small>${p.comments} comment${p.comments === 1 ? '' : 's'} · opened ${p.ageDays ?? '?'}d ago · updated ${esc(timeAgo(p.updated_at))}${p.draft ? ' · draft' : ''}</small></a>`).join('') : '<p class="muted">No open authored pull requests right now. A rare quiet night.</p>';
  $('all-contributions').href = `https://github.com/pulls?q=${encodeURIComponent(`is:pr is:open author:${data.profile.login}`)}`;
  $('all-contributions').textContent = `View all ${data.stats.openContributions ?? ''} on GitHub →`;
  const journal = data.journal || { count: 0, entries: [] };
  $('journal-count').textContent = `${journal.count} entr${journal.count === 1 ? 'y' : 'ies'}`;
  $('journal').innerHTML = journal.entries.length ? journal.entries.slice().reverse().map((e) => `<li><time>${esc(new Date(e.date).toLocaleString())}</time><span>${e.publicRepos} public repos · ${e.openContributions} open PRs · ${e.cocoaBreaks ?? 0} cocoa break${e.cocoaBreaks === 1 ? '' : 's'} · freshest ember: <strong>${esc(e.topRepo || '—')}</strong></span></li>`).join('') : '<li class="muted">No journal entries yet. The first one will be written on the next scheduled patrol.</li>';
  $('repos').innerHTML = data.repos.map((r) => {
    const links = [...r.pulls.map((p) => `<a class="mini-link" href="${esc(p.url)}" target="_blank" rel="noreferrer">PR: ${esc(p.title.slice(0, 42))}</a>`), ...r.issues.map((i) => `<a class="mini-link" href="${esc(i.url)}" target="_blank" rel="noreferrer">Issue: ${esc(i.title.slice(0, 42))}</a>`)].join('');
    return `<article class="repo-card tone-${r.verdict.tone}">
      <div class="repo-top"><a class="repo-name" href="${esc(r.html_url)}" target="_blank" rel="noreferrer">${esc(r.name)}</a><span class="verdict">${esc(r.verdict.label)}</span></div>
      <p class="repo-desc">${esc(r.description)}</p>
      <div class="repo-meta"><span>${esc(r.language)}</span><span>⭐ ${r.stars}</span><span>🍴 ${r.forks}</span><span>🕒 ${esc(timeAgo(r.pushed_at))}</span></div>
      <div class="meter"><i style="width:${r.niceScore}%"></i></div><div class="meter-label"><span>Nice-o-meter</span><b>${r.niceScore}</b></div>
      <div class="repo-note">${esc(r.verdict.note)}</div>
      ${links ? `<div class="repo-lists">${links}</div>` : ''}
    </article>`;
  }).join('');
  document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
}

async function load(fresh = false) {
  $('loading').classList.remove('hidden');
  $('error').classList.add('hidden');
  $('dashboard').classList.add('hidden');
  try {
    const res = await fetch(`/api/briefing${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    render(data);
  } catch (err) {
    $('loading').classList.add('hidden');
    $('error').classList.remove('hidden');
    $('error-text').textContent = `The GitHub connector did not answer: ${err.message}. The fire is still lit; try again in a moment.`;
  }
}

$('refresh').addEventListener('click', () => load(true));
$('retry').addEventListener('click', () => load(true));
$('cocoa').addEventListener('click', async () => {
  try {
    const res = await fetch('/api/cocoa', { method: 'POST' });
    const data = await res.json();
    $('cocoa-count').textContent = data.count;
    $('advice').textContent = `Cocoa break number ${data.count} recorded on the Sprite. The fire is warm, the logs are written, and the next commit can wait a minute.`;
  } catch (err) {
    $('advice').textContent = `The cocoa mug slipped: ${err.message}`;
  }
});
$('ugly').addEventListener('click', () => {
  const on = document.body.classList.toggle('ugly');
  $('ugly').textContent = on ? '🕯️ Back to Cozy Mode' : '🧶 Ugly Sweater Mode';
});
if (new URLSearchParams(location.search).has('ugly')) {
  document.body.classList.add('ugly');
  $('ugly').textContent = '🕯️ Back to Cozy Mode';
}
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', async () => {
    document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    $('advice').textContent = 'The hearth is thinking…';
    try {
      const res = await fetch(`/api/advice?topic=${encodeURIComponent(chip.dataset.topic)}`);
      const data = await res.json();
      $('advice').textContent = data.text || 'The fire crackled, but no words came out.';
    } catch (err) {
      $('advice').textContent = `The hearth could not answer: ${err.message}`;
    }
  });
});
load();
