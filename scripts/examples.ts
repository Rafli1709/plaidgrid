// SPDX-License-Identifier: MIT
// Builds the examples gallery of the docs site from docs/examples/*.html into demo/examples:
//   node scripts/examples.ts         builds the npm packages, then the gallery
//   node scripts/examples.ts serve   the same, and serves it on http://localhost:5175 (PORT to change), this computer only
// Each example is one file holding its intro, its markup, its CSS, its script and an explanation. The page runs that script and
// shows the same text in its code tabs, so the code a reader copies is the code that ran. The pages load the built dist files,
// the same ones npm ships. .github/workflows/pages.yml puts the result at /examples/.

import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { makeInvoices } from '../demo/invoices.ts';

const root = join(import.meta.dirname, '..');
const source = join(root, 'docs', 'examples');
export const output = join(root, 'demo', 'examples');

/** The groups of the sidebar and the index, in order. */
const GROUPS = ['Basics', 'Columns and cells', 'Search and filters', 'Selection', 'Editing', 'Where rows come from', 'Control from code', 'Look and language', 'Phones', 'Without the web table'];
const CDN = 'https://cdn.jsdelivr.net/npm/';
// the minor version the CDN links of the full pages ask for, such as 0.2
const MINOR = (JSON.parse(readFileSync(join(root, 'packages', 'dom', 'package.json'), 'utf8')) as { version: string }).version.replace(/\.\d+$/, '');
const REPO = 'https://github.com/Rafli1709/plaidgrid';

export interface Example {
  slug: string;
  title: string;
  group: string;
  order: number;
  summary: string;
  /** False when the example needs other files beside it, so one copied page would not work. */
  fullPage: boolean;
  /** Adds tabs with the server code of the manual. */
  server: boolean;
  intro: string;
  html: string;
  css: string;
  js: string;
  explain: string;
}

function section(text: string, pattern: RegExp): string {
  const found = pattern.exec(text);
  return found ? dedent(found[1]) : '';
}

function dedent(text: string): string {
  const lines = text.replace(/\r/g, '').replace(/^\n+|\s+$/g, '').split('\n');
  const indents = lines.filter((l) => l.trim() !== '').map((l) => l.length - l.trimStart().length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(cut)).join('\n');
}

export function readExamples(): Example[] {
  const list = readdirSync(source)
    .filter((f) => f.endsWith('.html'))
    .map((file) => {
      const text = readFileSync(join(source, file), 'utf8').replace(/\r/g, '');
      const meta = JSON.parse(section(text, /<script type="application\/json" data-meta>([\s\S]*?)<\/script>/) || 'null') as Partial<Example> | null;
      if (!meta?.title || !meta.group || !meta.summary) throw new Error(file + ': data-meta needs title, group and summary');
      if (!GROUPS.includes(meta.group)) throw new Error(file + ': unknown group "' + meta.group + '"');
      const example: Example = {
        slug: file.replace(/\.html$/, ''),
        title: meta.title,
        group: meta.group,
        order: meta.order ?? 100,
        summary: meta.summary,
        fullPage: meta.fullPage !== false,
        server: meta.server === true,
        intro: section(text, /<template data-intro>([\s\S]*?)<\/template>/),
        html: section(text, /<template data-html>([\s\S]*?)<\/template>/),
        css: section(text, /<style>([\s\S]*?)<\/style>/),
        js: section(text, /<script type="module">([\s\S]*?)<\/script>/),
        explain: section(text, /<template data-explain>([\s\S]*?)<\/template>/),
      };
      for (const key of ['intro', 'html', 'js', 'explain'] as const) if (!example[key]) throw new Error(file + ': the ' + key + ' part is missing');
      return example;
    });
  return list.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.order - b.order);
}

/** The code block of the manual that the line <!-- file: name --> marks, so the gallery and the manual show one and the same. */
function manualCode(page: string, name: string): string {
  const text = readFileSync(join(root, 'docs', 'manual', page), 'utf8').replace(/\r/g, '');
  const at = text.indexOf('<!-- file: ' + name + ' -->');
  const found = at < 0 ? null : /```\w*\n([\s\S]*?)\n```/.exec(text.slice(at));
  if (!found) throw new Error('docs/manual/' + page + ' has no code block marked <!-- file: ' + name + ' -->');
  return found[1];
}

// ------------------------------------------------------------------------------------------------ code colours

type Language = 'js' | 'php' | 'html' | 'css';

// groups: 1 comment, 2 string, 3 number (or an HTML tag), 4 a word (or an attribute, or a CSS property)
const TOKENS: Record<Language, RegExp> = {
  js: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)/g,
  php: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|\b(\d+(?:\.\d+)?)\b|(\$?[A-Za-z_]\w*)/g,
  html: /(<!--[\s\S]*?--!?>)|("[^"]*"|'[^']*')|(<\/?[A-Za-z][\w-]*|\/?>)|([A-Za-z_:][\w:.-]*)(?==)/g,
  css: /(\/\*[\s\S]*?\*\/)|('[^']*'|"[^"]*")|(\b\d+(?:\.\d+)?(?:px|rem|em|vh|%|s|ms)?)|(--[\w-]+|[a-z-]+(?=\s*:))/g,
};
const WORDS = new Set(
  'const let var function return if else for foreach while of in new async await import from export default class extends try catch finally throw typeof instanceof this switch case break continue true false null undefined use echo require declare static fn public array'.split(' '),
);

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));
}

export function highlight(code: string, language: Language): string {
  let out = '';
  let from = 0;
  for (const found of code.matchAll(TOKENS[language])) {
    const [whole, comment, string, third, fourth] = found;
    let kind = '';
    if (comment !== undefined) kind = 'c';
    else if (string !== undefined) kind = 's';
    else if (third !== undefined) kind = language === 'html' ? 'k' : 'n';
    else if (fourth !== undefined) kind = language === 'html' || language === 'css' ? 'a' : WORDS.has(fourth) ? 'k' : '';
    out += escape(code.slice(from, found.index));
    out += kind ? '<span class="tk-' + kind + '">' + escape(whole) + '</span>' : escape(whole);
    from = found.index + whole.length;
  }
  return out + escape(code.slice(from));
}

// ------------------------------------------------------------------------------------------------ the pages

/** One file a reader can save and open: the library from a CDN, and the rows of the example written into the script. */
export function fullPage(example: Example): string {
  const rows = makeInvoices()
    .slice(0, 12)
    .map((r) => '  ' + JSON.stringify(r))
    .join(',\n');
  const js = example.js.replace(
    /^import \{ invoices \} from '\.\/data\/invoices\.js';$/m,
    () => '// 12 invented invoices: put your own rows here.\nconst invoices = [\n' + rows + ',\n];',
  );
  const indent = (text: string, by: string) => text.split('\n').map((l) => (l ? by + l : l)).join('\n');
  // core and dom always; the two extra entry points only when the example imports them
  const imports = [
    ['@plaidgrid/core', 'core', 'index.js'],
    ['@plaidgrid/dom', 'dom', 'index.js'],
    ['@plaidgrid/core/xlsx', 'core', 'xlsx.js'],
    ['@plaidgrid/dom/element', 'dom', 'element.js'],
  ].filter(([name], i) => i < 2 || example.js.includes("'" + name + "'"));
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>' + escape(example.title) + '</title>',
    '  <link rel="stylesheet" href="' + CDN + '@plaidgrid/dom@' + MINOR + '/plaidgrid.css">',
    '  <script type="importmap">',
    '  {',
    '    "imports": {',
    imports.map(([name, pack, file]) => '      "' + name + '": "' + CDN + '@plaidgrid/' + pack + '@' + MINOR + '/dist/' + file + '"').join(',\n'),
    '    }',
    '  }',
    '  </script>',
    '  <style>',
    '    body { font-family: system-ui, sans-serif; margin: 1.5rem; }',
    ...(example.css ? [indent(example.css, '    ')] : []),
    '  </style>',
    '</head>',
    '<body>',
    indent(example.html, '  '),
    '  <script type="module">',
    indent(js, '    '),
    '  </script>',
    '</body>',
    '</html>',
  ].join('\n');
}

const ICON_CODE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg>';
const ICON_MENU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';

function shell(title: string, current: string, examples: Example[], head: string, main: string, after: string): string {
  const side = GROUPS.filter((g) => examples.some((e) => e.group === g))
    .map(
      (g) =>
        '<h2>' + g + '</h2><ul>' +
        examples
          .filter((e) => e.group === g)
          .map((e) => '<li><a href="' + e.slug + '.html"' + (e.slug === current ? ' aria-current="page"' : '') + '>' + escape(e.title) + '</a></li>')
          .join('') +
        '</ul>',
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · plaidgrid examples</title>
<link rel="stylesheet" href="lib/plaidgrid.css">
<link rel="stylesheet" href="assets/site.css">
${head}
</head>
<body>
<a class="skip" href="#content">Skip to the content</a>
<header class="top">
<a class="brand" href="../">plaidgrid</a>
<nav aria-label="Site">
<a href="../manual/">Manual</a>
<a href="./" aria-current="${current === '' ? 'page' : 'true'}">Examples</a>
<a href="../definition.html">Reference</a>
<a href="../playground/">Playground</a>
<a class="icon" href="${REPO}" title="Source code on GitHub" aria-label="Source code on GitHub">${ICON_CODE}</a>
</nav>
</header>
<div class="layout">
<nav class="sidebar" aria-label="Examples">
<details class="side" open>
<summary title="Menu" aria-label="Menu">${ICON_MENU}</summary>
${side}
</details>
</nav>
<main id="content">
${main}
</main>
</div>
${after}
<script src="assets/site.js"></script>
</body>
</html>
`;
}

function tabs(panels: { id: string; label: string; code: string; language: Language; note?: string }[]): string {
  const buttons = panels
    .map((p) => '<button type="button" role="tab" id="tab-' + p.id + '" aria-controls="panel-' + p.id + '">' + p.label + '</button>')
    .join('');
  const bodies = panels
    .map(
      (p) =>
        '<div role="tabpanel" id="panel-' + p.id + '" aria-labelledby="tab-' + p.id + '">' +
        (p.note ? '<p>' + p.note + '</p>' : '') +
        '<pre tabindex="0"><code>' + highlight(p.code, p.language) + '</code></pre></div>',
    )
    .join('\n');
  return '<div class="tabs">\n<div class="tablist" role="tablist" aria-label="Code" hidden>' + buttons + '</div>\n' + bodies + '\n</div>';
}

function examplePage(example: Example, examples: Example[]): string {
  const at = examples.indexOf(example);
  const usesData = /data\/invoices\.(js|json)/.test(example.js);
  const panels: Parameters<typeof tabs>[0] = [{ id: 'js', label: 'JavaScript', code: example.js, language: 'js' }];
  panels.push({ id: 'html', label: 'HTML', code: example.html, language: 'html' });
  if (example.css) panels.push({ id: 'css', label: 'CSS', code: example.css, language: 'css' });
  if (example.fullPage)
    panels.push({
      id: 'page',
      label: 'Full page',
      code: fullPage(example),
      language: 'html',
      note: 'One complete file: save it as <code>table.html</code> and open it in a browser. It loads plaidgrid from a CDN, so it needs the internet.',
    });
  if (usesData) {
    const rows = makeInvoices();
    const sample = 'export const invoices = [\n' + rows.slice(0, 3).map((r) => '  ' + JSON.stringify(r)).join(',\n') + ',\n  // ' + (rows.length - 3) + ' more rows\n];';
    panels.push({ id: 'data', label: 'Data', code: sample, language: 'js', note: rows.length + ' invented invoices. Every client name is made up.' });
  }
  if (example.server) {
    const note = (page: string) => 'From the manual, which explains it line by line: <a href="../manual/' + page + '.html">' + (page === 'server-node' ? 'Server rows with Node' : 'Server rows with PHP') + '</a>.';
    panels.push({ id: 'node', label: 'Node server', code: manualCode('server-node.md', 'server.mjs'), language: 'js', note: note('server-node') });
    panels.push({ id: 'php', label: 'PHP server', code: manualCode('server-php.md', 'api.php'), language: 'php', note: note('server-php') });
  }
  const link = (e: Example | undefined, rel: string) => (e ? '<a rel="' + rel + '" href="' + e.slug + '.html">' + (rel === 'prev' ? '<span aria-hidden="true">←</span> ' : '') + escape(e.title) + (rel === 'next' ? ' <span aria-hidden="true">→</span>' : '') + '</a>' : '<span></span>');
  const main = `<p class="crumb"><a href="./">Examples</a> / ${example.group}</p>
<h1>${escape(example.title)}</h1>
<div class="prose">
${example.intro}
</div>
<h2 class="sr-only">Try it</h2>
<div class="demo">
${example.html}
</div>
${tabs(panels)}
<h2>How it works</h2>
<div class="prose">
${example.explain}
</div>
<nav class="pager-links" aria-label="Previous and next example">${link(examples[at - 1], 'prev')}${link(examples[at + 1], 'next')}</nav>`;
  const head = [
    '<script type="importmap">{"imports":{"@plaidgrid/core":"./lib/core/index.js","@plaidgrid/core/xlsx":"./lib/core/xlsx.js","@plaidgrid/dom":"./lib/dom/index.js","@plaidgrid/dom/element":"./lib/dom/element.js"}}</script>',
    example.css ? '<style>\n' + example.css + '\n</style>' : '',
  ].join('\n');
  return shell(example.title, example.slug, examples, head, main, '<script type="module">\n' + example.js + '\n</script>');
}

function indexPage(examples: Example[]): string {
  const groups = GROUPS.filter((g) => examples.some((e) => e.group === g))
    .map(
      (g) =>
        '<h2>' + g + '</h2>\n<ul class="cards">' +
        examples
          .filter((e) => e.group === g)
          .map((e) => '<li><a href="' + e.slug + '.html"><strong>' + escape(e.title) + '</strong><span>' + escape(e.summary) + '</span></a></li>')
          .join('') +
        '</ul>',
    )
    .join('\n');
  const main = `<h1>Examples</h1>
<p>Every example is a working table with the code that draws it. Change nothing to see it run; copy the code to use it. New to plaidgrid? Start with <a href="zero-configuration.html">Zero configuration</a>, or read the <a href="../manual/">manual</a>.</p>
${groups}`;
  return shell('All examples', '', examples, '', main, '');
}

// ------------------------------------------------------------------------------------------------ building and serving

export function buildExamples(to: string = output): string {
  // the library the pages load: the built files, as npm ships them
  execFileSync(process.execPath, [join(root, 'scripts', 'build.ts')], { stdio: 'inherit' });
  rmSync(to, { recursive: true, force: true });
  for (const name of ['core', 'dom']) {
    cpSync(join(root, 'packages', name, 'dist'), join(to, 'lib', name), { recursive: true, filter: (f) => !f.endsWith('.ts') });
  }
  copyFileSync(join(root, 'packages', 'dom', 'plaidgrid.css'), join(to, 'lib', 'plaidgrid.css'));
  mkdirSync(join(to, 'assets'), { recursive: true });
  for (const file of ['site.css', 'site.js']) copyFileSync(join(root, 'docs', 'assets', file), join(to, 'assets', file));
  mkdirSync(join(to, 'data'), { recursive: true });
  const rows = makeInvoices();
  writeFileSync(join(to, 'data', 'invoices.js'), '// ' + rows.length + ' invented invoices.\nexport const invoices = ' + JSON.stringify(rows, null, 1) + ';\n');
  writeFileSync(join(to, 'data', 'invoices.json'), JSON.stringify(rows) + '\n');
  const examples = readExamples();
  for (const example of examples) writeFileSync(join(to, example.slug + '.html'), examplePage(example, examples));
  writeFileSync(join(to, 'index.html'), indexPage(examples));
  return to;
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

export function serveExamples(port: number, dir: string = output): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    let file = join(dir, path);
    if (file.startsWith(dir) && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(dir) || !existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const real = typeof address === 'object' && address ? address.port : port;
      resolve({ url: 'http://localhost:' + real + '/', close: () => new Promise((done) => server.close(() => done())) });
    });
  });
}

if (import.meta.main) {
  console.log('examples built in ' + buildExamples());
  if (process.argv[2] === 'serve') {
    const { url } = await serveExamples(Number(process.env.PORT ?? 5175));
    console.log('serving on ' + url + ' (Ctrl+C to stop)');
  }
}
