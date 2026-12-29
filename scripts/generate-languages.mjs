// Draws assets/languages-{dark,light}.svg from the languages in the owner's public, non-fork repos.
import { writeFile } from 'node:fs/promises';

const USER = process.env.GITHUB_REPOSITORY_OWNER || 'Blen-Nigussie';
const TOKEN = process.env.GITHUB_TOKEN;
const HIDDEN = new Set(['CMake']);
const MAX = 10;

const COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Kotlin: '#A97BFF', Dart: '#00B4AB', 'C#': '#178600',
  'C++': '#f34b7d', Python: '#3572A5', CSS: '#663399', HTML: '#e34c26', PLpgSQL: '#336790',
  Java: '#b07219', SCSS: '#c6538c', Swift: '#F05138', C: '#555555', 'Objective-C': '#438eff',
  PHP: '#4F5D95', Go: '#00ADD8', Rust: '#dea584', Ruby: '#701516', Shell: '#89e051',
  Vue: '#41b883', 'Jupyter Notebook': '#DA5B0B', Dockerfile: '#384d54',
};
const FALLBACK = '#8b949e';
const THEMES = {
  dark: { bg: '#1a1b27', title: '#70a5fd', text: '#38bdae', value: '#c0caf5' },
  light: { bg: '#fffefe', title: '#2f80ed', text: '#434d58', value: '#24292f' },
};

async function api(url) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'profile-language-card',
      ...(TOKEN && { Authorization: `Bearer ${TOKEN}` }),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

async function listRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await api(`https://api.github.com/users/${USER}/repos?type=owner&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) return repos.filter((r) => !r.fork);
  }
}

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function donut(langs, bg) {
  const [cx, cy, r, width] = [395, 130, 58, 26];
  const length = 2 * Math.PI * r;
  let start = 0;
  return langs.map(({ name, share }) => {
    const arc = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COLORS[name] || FALLBACK}" stroke-width="${width}" ` +
      `stroke-dasharray="${(share * length).toFixed(2)} ${length.toFixed(2)}" transform="rotate(${(start * 360 - 90).toFixed(2)} ${cx} ${cy})"/>`;
    const a = start * 2 * Math.PI - Math.PI / 2;
    start += share;
    const at = (d) => `${(cx + d * Math.cos(a)).toFixed(2)} ${(cy + d * Math.sin(a)).toFixed(2)}`;
    return { arc, gap: `<path d="M${at(r - width / 2 - 1)}L${at(r + width / 2 + 1)}" stroke="${bg}" stroke-width="1.5"/>` };
  }).reduce((out, s) => [out[0] + s.arc, out[1] + s.gap], ['', '']).join('');
}

function card(langs, t) {
  const rows = Math.ceil(langs.length / 2);
  const legend = langs.map(({ name, share }, i) => {
    const x = 25 + Math.floor(i / rows) * 148;
    const y = 76 + (i % rows) * 27;
    return `<rect x="${x}" y="${y - 10}" width="11" height="11" rx="2" fill="${COLORS[name] || FALLBACK}"/>` +
      `<text x="${x + 17}" y="${y}" fill="${t.text}">${escape(name)}</text>` +
      `<text x="${x + 134}" y="${y}" fill="${t.value}" text-anchor="end" font-weight="600">${(share * 100).toFixed(1)}%</text>`;
  }).join('\n');
  const summary = langs.map((l) => `${l.name} ${(l.share * 100).toFixed(1)}%`).join(', ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="215" viewBox="0 0 495 215" role="img" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif" font-size="13">
<title>Top languages by code size: ${escape(summary)}</title>
<rect width="495" height="215" rx="5" fill="${t.bg}"/>
<text x="25" y="38" fill="${t.title}" font-size="19" font-weight="600">Top Languages by Code</text>
${legend}
${donut(langs, t.bg)}
</svg>
`;
}

const repos = await listRepos();
const totals = {};
for (const languages of await Promise.all(repos.map((r) => api(r.languages_url)))) {
  for (const [name, bytes] of Object.entries(languages)) {
    if (!HIDDEN.has(name)) totals[name] = (totals[name] || 0) + bytes;
  }
}
const top = Object.entries(totals).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, MAX);
if (!top.length) throw new Error('No language data; keeping the existing cards.');
const sum = top.reduce((n, [, bytes]) => n + bytes, 0);
const langs = top.map(([name, bytes]) => ({ name, share: bytes / sum }));

await Promise.all(Object.entries(THEMES).map(([name, theme]) =>
  writeFile(new URL(`../assets/languages-${name}.svg`, import.meta.url), card(langs, theme))));
console.log(langs.map((l) => `${l.name} ${(l.share * 100).toFixed(1)}%`).join('\n'));
