#!/usr/bin/env node
// The projects page's render functions and the branch graph's layout, executed for real.
//
//   node tests/projects_harness.js
//
// `web/js/projects.js` and `web/js/history-graph.js` are browser modules. This runs the
// repo's own files with no DOM (the controller only wires itself up when there is one)
// and asserts the markup and geometry they produce. The payloads are the shapes
// `GET /api/projects` and `GET /api/projects/<slug>/history/` return; if the API
// changes, this file has to change with it, which is the point.
'use strict';

const path = require('path');

global.window = global;
const JS = path.join(__dirname, '..', 'src', 'white_words', 'scriptwriting', 'web', 'js');
require(path.join(JS, 'history-graph.js'));
require(path.join(JS, 'text-diff.js'));
require(path.join(JS, 'drafts-common.js'));
require(path.join(JS, 'reader.js'));
require(path.join(JS, 'compare.js'));
require(path.join(JS, 'merge.js'));
require(path.join(JS, 'history-dialogs.js'));
require(path.join(JS, 'projects.js'));
require(path.join(JS, 'draft-chip.js'));

const R = global.DASH.projectsRender;
const G = global.DASH.historyGraph;
let ran = 0;
const failures = [];

function check(name, cond, detail) {
  ran += 1;
  if (cond) console.log('ok   ' + name);
  else { failures.push(name); console.log('FAIL ' + name + (detail ? '\n     ' + detail : '')); }
}

const NOW = Date.parse('2026-11-26T12:00:00Z');
const snap = (id, branch, label, parents, extra) => Object.assign({ id, branch_id: branch, seq: 1, label, note: '', created_at: '2026-11-26T11:00:00+00:00', parents }, extra || {});
const branch = (id, base, extra) => Object.assign({ id, name: id, base_snapshot_id: base, is_current: false, created_at: '2026-11-26T10:00:00+00:00', pending_merge_parents: [] }, extra || {});

// main: d1 → d2; alt branched from d1 with d3; alt is current and has 2 open changes.
const history = () => ({
  branches: [branch('alt', 'd3', { is_current: true, created_at: '2026-11-26T10:00:00+00:00' }), branch('main', 'd2')],
  snapshots: [snap('d1', 'main', 'Draft 1', []), snap('d2', 'main', 'Draft 2', ['d1']), snap('d3', 'alt', 'Garden <opening>', ['d1'], { note: 'alt take' })],
  current: 'alt',
  head: { alt: { changed: true, changes: 2 }, main: { changed: false, changes: 0 } },
  picked_from: [],
});

// ─── time ───
check('a minute-old save reads in minutes', R.ago('2026-11-26T11:58:00Z', NOW) === '2 mins ago');
check('a fresh save reads just now', R.ago('2026-11-26T11:59:40Z', NOW) === 'just now');
check('an hour-old save reads in hours', R.ago('2026-11-26T11:00:00Z', NOW) === '1 hour ago');
check('an unparseable time reads as nothing', R.ago('not a date', NOW) === '');

// ─── the card ───
const listed = (extra) => Object.assign({ slug: 'save-the-children', name: 'Save the Children', has_db: true, current_branch: 'alt', current_draft: 'Garden opening', branch_count: 2, last_saved: '2026-11-26T11:00:00Z', changes_since_save: 3 }, extra || {});
let html = R.cardHtml(listed(), { open: false }, NOW);
check('a collapsed card has no body', !/class="pj-body"/.test(html));
check('the card names branch, draft and branch count', /alt · Garden opening · 2 branches · saved 1 hour ago/.test(html));
check('unsaved changes show as a count since the draft', /3 changes since Garden opening/.test(html));
check('a clean project says up to date', /up to date/.test(R.cardHtml(listed({ changes_since_save: 0 }), { open: false }, NOW)));
check('one change is singular', /1 change since/.test(R.cardHtml(listed({ changes_since_save: 1 }), { open: false }, NOW)));
check('a project with no history says so and shows no chip', /No drafts saved yet/.test(R.cardHtml(listed({ branch_count: 0, current_draft: null, current_branch: null, changes_since_save: 0 }), { open: false }, NOW)) && !/pj-chip/.test(R.cardHtml(listed({ branch_count: 0 }), { open: false }, NOW)));
check('a project with no database cannot be opened', /data-act="open"[^>]* disabled/.test(R.cardHtml(listed({ has_db: false }), { open: false }, NOW)));
check('the toggle reports its state to assistive tech', /aria-expanded="false"/.test(html) && /aria-expanded="true"/.test(R.cardHtml(listed(), { open: true, hist: { state: 'loading' } }, NOW)));
check('an opening card says it is loading', /Loading history/.test(R.cardHtml(listed(), { open: true, hist: { state: 'loading' } }, NOW)));
check('a failed history load shows the server sentence', /boom &lt;b&gt;/.test(R.cardHtml(listed(), { open: true, hist: { state: 'error', message: 'boom <b>' } }, NOW)));

// ─── escaping and handlers ───
const hostile = history();
hostile.snapshots[2].label = '"><img src=x onerror=alert(1)>';
hostile.branches[1].name = '</div><script>alert(2)</script>';
const hostileHtml = R.cardHtml(listed({ name: '<b>x</b>' }), { open: true, hist: { state: 'ready', data: hostile } }, NOW);
check('no label or name can open a tag', !/<img src=x|<script>|<b>x/.test(hostileHtml));
check('no inline handler is built anywhere', !/\bon[a-z]+\s*=\s*["']/.test(hostileHtml.replace(/data-[a-z]+="[^"]*"/g, '')));

// ─── the open card ───
// Branch drafts are folded away by default, so most checks below open every branch: the
// rows, their actions and their order are what those checks are about. `shut` is the same
// card with every branch closed, which is what the page shows first.
const open = (h, extra, drafts) => R.cardHtml(listed(extra), { open: true, drafts: drafts || { alt: true, main: true }, hist: { state: 'ready', data: h } }, NOW);
const shut = (h) => open(h, {}, {});
html = open(history());
check('Commit draft is enabled when the open draft changed', /data-act="save"(?![^>]*disabled)/.test(html));
const clean = history();
clean.head.alt = { changed: false, changes: 0 };
check('Commit draft is disabled when nothing changed', /data-act="save"[^>]* disabled/.test(open(clean)));
check('the current branch offers Open, the other Switch and open', /data-act="open"[^>]*>Open</.test(html) && (html.match(/data-act="switch"/g) || []).length === 1);
check('a branch that is not current also offers Switch on its own', /data-act="switch-here"[^>]*data-id="main"[^>]*>Switch</.test(html) && !/data-act="switch-here"[^>]*data-id="alt"/.test(html));
check('Switch on its own names the project and the branch it switches to', /data-act="switch-here"[^>]*data-slug="save-the-children"[^>]*data-id="main"[^>]*data-name="main"/.test(html));
check('Switch and open names the branch it opens too', /data-act="switch"[^>]*data-id="main"[^>]*data-name="main"/.test(html));
check('the two switch buttons say what each does', /title="Switch to this branch and stay on this page\."/.test(html) && /title="Switch to this branch and open the writing view\."/.test(html));
const altRow = html.slice(html.indexOf('data-row="branch:alt"'), html.indexOf('data-row="branch:main"'));
check('the current branch row carries no switch at all', altRow.length > 0 && !/data-act="switch/.test(altRow));
check('the current branch cannot be deleted', /data-act="delete-branch"[^>]*data-id="alt"[^>]* disabled/.test(html) && /data-act="delete-branch"[^>]*data-id="main"(?![^>]* disabled)/.test(html));
check('a draft a branch starts from cannot be deleted', /data-act="delete-draft"[^>]*data-id="d3"[^>]* disabled/.test(html) && /data-act="delete-draft"[^>]*data-id="d2"[^>]* disabled/.test(html));
check('a draft nothing starts from can be deleted', /data-act="delete-draft"[^>]*data-id="d1"(?![^>]* disabled)/.test(html));
check('drafts are listed newest first', html.indexOf('data-row="snapshot:d3"') < html.indexOf('data-row="snapshot:d1"'));
check('a branch row says what its open draft holds', /Open draft: 2 changes since Garden &lt;opening&gt;/.test(html) && /Open draft: no changes since Draft 2/.test(html));
check('a project with no history offers a first commit', /Commit first draft/.test(open({ branches: [], snapshots: [], current: null, head: {}, picked_from: [] })));
check('the projects page never tells the reader to save their work', !/Save (first )?draft/.test(html) && /Commit draft/.test(html) && /your work is already in it/.test(html));

// ─── the branch disclosure ───
// One line per branch until a branch is asked: the page opens with the graph and the branches,
// not with every draft the project has ever recorded.
const closed = shut(history());
check('every branch starts closed, so no draft is drawn', !/data-row="snapshot:/.test(closed) && !/pj-branch-drafts/.test(closed) && (closed.match(/data-act="toggle-drafts"[^>]*aria-expanded="false"/g) || []).length === 2);
check('a closed branch names the drafts it holds', /pj-chip">1 draft</.test(closed) && /pj-chip">2 drafts</.test(closed));
check('the branch row is the control, and points at the body it would open', /data-act="toggle-drafts"[^>]*data-slug="save-the-children"[^>]*data-id="alt"[^>]*aria-controls="pj-drafts-save-the-children-alt"/.test(closed));
check('opening one branch draws only its own drafts', (() => {
  const one = open(history(), {}, { alt: true });
  return /id="pj-drafts-save-the-children-alt"/.test(one) && /data-row="snapshot:d3"/.test(one) && !/data-row="snapshot:d1"/.test(one) && !/data-row="snapshot:d2"/.test(one);
})());
check('an open branch says Drafts, and the closed ones still say nothing', (() => {
  const one = open(history(), {}, { alt: true });
  const body = one.slice(one.indexOf('id="pj-drafts-save-the-children-alt"'), one.indexOf('data-row="branch:main"'));
  return /<h4 class="pj-sub">Drafts<\/h4>/.test(body) && (one.match(/<h[34] class="pj-sub">Drafts<\/h[34]>/g) || []).length === 1;
})());
check('a draft inside its branch does not repeat the branch name', (() => {
  const one = open(history(), {}, { alt: true });
  const body = one.slice(one.indexOf('id="pj-drafts-save-the-children-alt"'), one.indexOf('data-row="branch:main"'));
  return body.length > 0 && !/pj-chip/.test(body) && !/Garden &lt;opening&gt;.*pj-chip/.test(body);
})());
check('the expanded row reports its state to assistive tech', /aria-expanded="true"/.test(open(history(), {}, { alt: true })));
check('a branch with no drafts of its own says so', (() => {
  const h = history();
  h.snapshots = h.snapshots.filter((s) => s.branch_id !== 'main');
  const one = open(h, {}, { main: true });
  return /No drafts on this branch yet\./.test(one) && /pj-chip">no drafts</.test(one);
})());
check('a draft whose branch was deleted keeps a list of its own', (() => {
  const h = history();
  h.snapshots.push(snap('d5', 'gone', 'After the branch went', ['d2']));
  const closedOrphan = shut(h);
  return /Drafts from deleted branches/.test(closedOrphan) && /data-row="snapshot:d5"/.test(closedOrphan) && /After the branch went/.test(closedOrphan) && !/data-row="snapshot:d1"/.test(closedOrphan);
})());

// ─── graph geometry ───
const g = G.layout(history());
const node = (kind, id) => g.nodes.find((n) => n.kind === kind && n.id === id);
check('the branch holding the first draft is the top lane even on a tie', node('draft', 'd1').y < node('draft', 'd3').y);
check('a child sits one column right of its parent', node('draft', 'd2').x === node('draft', 'd1').x + G.DX && node('draft', 'd3').x === node('draft', 'd1').x + G.DX);
check('a branch tip sits one column right of its draft', node('tip', 'main').x === node('draft', 'd2').x + G.DX && node('tip', 'alt').x === node('draft', 'd3').x + G.DX);
check('the tip carries its change count', node('tip', 'alt').changes === 2 && node('tip', 'alt').changed && !node('tip', 'main').changed);
check('edges are parents plus one tip edge per branch', g.edges.filter((e) => e.kind === 'parent').length === 2 && g.edges.filter((e) => e.kind === 'tip').length === 2);
check('the canvas holds every node', g.nodes.every((n) => n.x < g.width && n.y < g.height));

const merged = history();
merged.snapshots.push(snap('d4', 'main', 'Merged', ['d2', 'd3']));
merged.branches[1].base_snapshot_id = 'd4';
const gm = G.layout(merged);
check('a second parent is a merge edge', gm.edges.filter((e) => e.kind === 'merge').length === 1);
check('a merge sits right of both parents', gm.nodes.find((n) => n.id === 'd4').x > gm.nodes.find((n) => n.id === 'd3').x);

const pending = history();
pending.branches[1].pending_merge_parents = ['d3'];
pending.picked_from = [{ branch: 'main', source: { kind: 'snapshot', id: 'd1' } }, { branch: 'main', source: { kind: 'snapshot', id: 'd1' } }, { branch: 'main', source: { kind: 'snapshot', id: 'gone' } }];
const gp = G.layout(pending);
check('a pending merge parent is a dashed edge to the tip', gp.edges.filter((e) => e.kind === 'pending').length === 1);
const complete = history();
complete.branches[1].pending_merge_parents = ['d3'];
complete.picked_from = [{ branch: 'main', source: { kind: 'snapshot', id: 'd3' } }];
check('a pick already drawn as a pending merge is not drawn twice', G.layout(complete).edges.filter((e) => e.kind === 'pick').length === 0);
check('a pick is one edge however often it was applied, and one from a missing draft is dropped', gp.edges.filter((e) => e.kind === 'pick').length === 1);

const anchored = history();
anchored.picked_from = [{ branch: 'main', draft: 'd1', source: { kind: 'snapshot', id: 'd3' } }];
const ga = G.layout(anchored);
const anchorEdge = ga.edges.find((e) => e.kind === 'pick');
check('a pick runs into the draft the merge landed in, not the tip', ga.edges.filter((e) => e.kind === 'pick').length === 1 && anchorEdge.from.id === 'd3' && anchorEdge.to.id === 'd1');
const twoPicks = history();
twoPicks.picked_from = [{ branch: 'main', draft: 'd1', source: { kind: 'snapshot', id: 'd3' } }, { branch: 'main', draft: 'd2', source: { kind: 'snapshot', id: 'd3' } }];
check('two picks from one source into two different drafts both draw', G.layout(twoPicks).edges.filter((e) => e.kind === 'pick').length === 2);
const lostAnchor = history();
lostAnchor.picked_from = [{ branch: 'main', draft: 'nope', source: { kind: 'snapshot', id: 'd3' } }];
const fallback = G.layout(lostAnchor).edges.find((e) => e.kind === 'pick');
check('a pick whose landing draft is not in the graph falls back to the tip', !!fallback && fallback.to.id === 'main');
const openPick = history();
openPick.picked_from = [{ branch: 'main', draft: 'd2', source: { kind: 'branch', id: 'alt' } }];
const op = G.layout(openPick).edges.find((e) => e.kind === 'pick');
check('a pick from an open draft starts at that branch\'s tip', !!op && op.from.kind === 'tip' && op.from.id === 'alt' && op.to.id === 'd2');
const savedPick = history();
savedPick.picked_from = [{ branch: 'main', draft: 'd2', source: { kind: 'branch', id: 'alt' }, from: 'd3' }];
const sp = G.layout(savedPick).edges.find((e) => e.kind === 'pick');
check('a pick from a branch that saved starts at the draft it saved', !!sp && sp.from.kind === 'draft' && sp.from.id === 'd3' && sp.to.id === 'd2');
const lostSource = history();
lostSource.picked_from = [{ branch: 'main', draft: 'd2', source: { kind: 'branch', id: 'alt' }, from: 'nope' }];
const ls = G.layout(lostSource).edges.find((e) => e.kind === 'pick');
check('a source draft that is not in the graph falls back to that branch\'s tip', !!ls && ls.from.kind === 'tip' && ls.from.id === 'alt');

const orphan = history();
orphan.snapshots[0].branch_id = 'deleted-branch';
check('a draft on a deleted branch lands on a lane that reaches it', Number.isFinite(G.layout(orphan).nodes.find((n) => n.id === 'd1').y));
check('an empty history lays out without throwing', G.layout({ branches: [], snapshots: [] }).nodes.length === 0);

const svg = G.svg(history());
check('branch names are in their own column, outside the scrolling canvas', /<svg class="hg-lanes"[^>]*aria-hidden="true">[\s\S]*<div class="hg-scroll"><svg class="hg"/.test(svg) && !/<div class="hg-scroll">[\s\S]*hg-lane /.test(svg));
check('a lane label carries the full branch name', /<title>alt<\/title>alt/.test(svg));
check('the svg names its size for assistive tech', /role="img" aria-label="Branch graph: 2 branches, 3 drafts"/.test(svg));
check('graph nodes carry their ids as data, never as handlers', /data-snapshot="d1"/.test(svg) && /data-branch="alt"/.test(svg) && !/onclick/.test(svg));
check('the svg escapes a draft label', !/<opening>/.test(svg) && /Garden &lt;opening&gt;/.test(svg));
check('a long label is clipped', /…/.test(G.svg(Object.assign(history(), { snapshots: [snap('d1', 'main', 'A very long draft name indeed', [])] }))));

// ─── the draft chip ───
const C = global.DASH.draftChip;
const status = (extra) => Object.assign({ branch_count: 2, current_branch: 'alt', current_draft: 'Garden opening', changes_since_save: 0, next_draft_number: 2 }, extra || {});
check('an unknown status draws nothing', C.render(null) === '');
check('a project with no history offers a first commit', /No drafts yet/.test(C.render(status({ branch_count: 0 }))) && /Commit first draft/.test(C.render(status({ branch_count: 0 }))));
check('the chip names branch and draft', /alt · Garden opening/.test(C.render(status())));
check('a clean project has Commit draft disabled and says why', /data-dc="save" disabled title="Nothing has changed since Garden opening\."/.test(C.render(status())) && !/dc-chip changed/.test(C.render(status())));
check('unsaved changes mark the chip and enable Commit draft', /dc-chip changed/.test(C.render(status({ changes_since_save: 3 }))) && /3 changes/.test(C.render(status({ changes_since_save: 3 }))) && /data-dc="save">Commit draft/.test(C.render(status({ changes_since_save: 3 }))));
check('one change is singular', /· 1 change"/.test(C.render(status({ changes_since_save: 1 }))));
check('the chip links to the projects page by data attribute, not a handler', /data-dc="projects"/.test(C.render(status())) && !/\bon[a-z]+\s*=/.test(C.render(status())));
check('a hostile branch or draft name cannot open a tag', !/<img|<script/.test(C.render(status({ current_branch: '<img src=x>', current_draft: '"><script>' }))));
check('the chip never tells the reader to save their work', !/Save (first )?draft/.test(C.render(status())) && !/Save (first )?draft/.test(C.render(status({ branch_count: 0 }))));

// ─── the commit dialog (the one the chip and the projects page share) ───
// `efDialog` needs a DOM, so it is stubbed and its options are read instead: the copy is
// what this checks, and the copy is what the two surfaces render.
const Dl = global.DASH.historyDialogs;
const asked = [];
DASH.efDialog = (o) => { asked.push(o); return { el: { querySelector: () => ({ focus() {} }) } }; };
Dl.saveDraft({ slug: 'p', branchName: 'alt', next: 3 });
Dl.saveDraft({ slug: 'p', branchName: null, next: 1 });
check('the commit dialog asks to commit, not to save', asked[0].kicker === 'Commit draft' && asked[0].confirm === 'Commit draft' && asked[0].title === 'Commit “alt” as a draft');
check('the first commit has its own title', asked[1].title === 'Commit the first draft');
check('the dialog says the work is already in the draft', /Your work is already in this draft\./.test(asked[0].bodyHtml) && /branch from, compare and merge/.test(asked[0].bodyHtml));
check('no word of the dialog says save', !/Save/.test(asked[0].kicker + asked[0].title + asked[0].confirm + asked[0].bodyHtml));
delete DASH.efDialog;

// ─── links from the projects page ───
const hrefs = (h) => (h.match(/href="([^"]+)"/g) || []).map((x) => decodeURIComponent(x.slice(6, -1)));
const rows = open(history());
check('a branch row links to reading its open draft', hrefs(rows).includes('#/drafts/save-the-children/read/branch:alt'));
check('a compare opens on the current branch, so a merge needs no swap', hrefs(rows).includes('#/drafts/save-the-children/compare/branch:alt/snapshot:d3'));
check('another branch is B, so the merge goes into the current one', hrefs(rows).includes('#/drafts/save-the-children/compare/branch:alt/branch:main'));
check('a saved draft is B, against the current branch on A', hrefs(rows).includes('#/drafts/save-the-children/compare/branch:alt/snapshot:d1') && hrefs(rows).includes('#/drafts/save-the-children/read/snapshot:d1'));

// ─── the line diff ───
const T = global.DASH.textDiff;
const tag = (ops) => ops.map((o) => o.op[0] + o.text).join('|');
check('equal text is all unchanged lines', tag(T.lines('a\nb', 'a\nb')) === 'ea|eb');
check('an edit in the middle is one deletion and one addition', tag(T.lines('a\nb\nc', 'a\nX\nc')) === 'ea|db|aX|ec');
check('text added to an empty field is all additions', tag(T.lines('', 'x\ny')) === 'ax|ay');
check('text removed entirely is all deletions', tag(T.lines('x\ny', null)) === 'dx|dy');
const longText = Array.from({ length: 30 }, (_, i) => 'line ' + i).join('\n');
const folded = T.collapse(T.lines(longText, longText.replace('line 15', 'LINE 15')), 2);
check('a long unchanged run folds to a gap with its size and keeps two lines of context', folded.filter((o) => o.op === 'gap').map((o) => o.skipped).join() === '13,12' && folded.length === 8);
const pinned = T.collapse([{ op: 'eq', k: 'h' }, { op: 'eq' }, { op: 'eq' }, { op: 'eq' }, { op: 'eq' }, { op: 'add' }], 1, true);
check('a pinned first row survives folding', pinned[0].k === 'h' && pinned[1].op === 'gap' && pinned[1].skipped === 3);
check('without pinning the first row folds like any other', T.collapse([{ op: 'eq' }, { op: 'eq' }, { op: 'eq' }, { op: 'add' }], 1)[0].op === 'gap');
const big = (tag) => Array.from({ length: 500 }, (_, i) => tag + i).join('\n');
check('two huge unrelated texts diff without hanging, as delete-then-add', (() => { const t = Date.now(); const d = T.lines(big('a'), big('b')); return d.length === 1000 && d[0].op === 'del' && d[999].op === 'add' && Date.now() - t < 2000; })());

const bk = (...xs) => xs.map((x) => ({ type: x[0], text: x[1] }));
const btag = (ops) => ops.map((o) => o.op[0] + o.block.type[0] + ':' + o.block.text).join('|');
check('equal blocks are all unchanged', btag(T.blocks(bk(['action', 'a']), bk(['action', 'a']))) === 'ea:a');
check('a block that changed text is one deletion and one addition', btag(T.blocks(bk(['dialogue', 'x'], ['action', 'a']), bk(['dialogue', 'y'], ['action', 'a']))) === 'dd:x|ad:y|ea:a');
check('the same text as another kind of block is a change', btag(T.blocks(bk(['action', 'KAEL']), bk(['character', 'KAEL']))) === 'da:KAEL|ac:KAEL');
check('a missing side is all additions or all deletions', btag(T.blocks(null, bk(['action', 'a']))) === 'aa:a' && btag(T.blocks(bk(['action', 'a']), undefined)) === 'da:a');

// ─── routes, refs and values ───
const K = global.DASH.draftsCommon;
check('a project page hash is the list', K.parse('').kind === 'list' && K.parse('#/').kind === 'list' && K.parse('#/p/x').kind === 'list');
check('a read route round-trips a slug with a space and a ref with a colon', (() => { const r = { kind: 'read', slug: 'my proj', ref: 'snapshot:s-1' }; const p = K.parse(K.href(r)); return p.kind === 'read' && p.slug === 'my proj' && p.ref === 'snapshot:s-1'; })());
check('a compare route round-trips both refs', (() => { const p = K.parse(K.href({ kind: 'compare', slug: 'p', a: 'branch:main', b: 'snapshot:d' })); return p.kind === 'compare' && p.a === 'branch:main' && p.b === 'snapshot:d'; })());
check('a compare route missing its second draft is the list', K.parse('#/drafts/p/compare/snapshot%3Aa').kind === 'list');
check('a malformed escape does not throw', K.parse('#/drafts/%E0%A4%A/read/x').kind === 'read');
const hist = history();
check('a branch ref reads as its open draft and a draft ref as its label', K.refLabel('branch:alt', hist) === 'alt · open draft' && K.refLabel('snapshot:d1', hist) === 'Draft 1' && K.refLabel('snapshot:gone', hist) === 'snapshot:gone');
const opts = K.refOptions(hist);
check('the pickers list open drafts first and saved drafts newest first', opts[0].group === 'Open drafts' && opts[0].items.length === 2 && /\(current\)/.test(opts[0].items.find((i) => i.ref === 'branch:alt').label) && opts[1].items[0].ref === 'snapshot:d3');
check('an empty value reads as empty, not as nothing', /dv-empty/.test(K.fmtValue('')) && /dv-empty/.test(K.fmtValue([])) && /dv-empty/.test(K.fmtValue(null)));
check('an id inside a value is shown as the entity name, with the id as its tooltip', K.fmtValue(['kael'], (id) => (id === 'kael' ? 'Kael' : undefined)) === '<ul class="dv-list"><li><span title="kael">Kael</span></li></ul>');
check('a value cannot open a tag', !/<img/.test(K.fmtValue('<img src=x>')) && !/<img/.test(K.fmtValue({ a: '<img src=x>' })));

// ─── the reader ───
const Rd = global.DASH.reader;
const entities = [
  { id: 's1', type: 'scene', name: 'The <b>farm</b>', one_sentence: '' },
  { id: 'a1', type: 'act', name: 'Act I', one_sentence: '' },
  { id: 'k', type: 'character', name: 'Kael', one_sentence: '' },
];
const rm = (extra) => Object.assign({ projectName: 'Oz', label: 'Draft 7', tab: 'entities', html: '<h3 class="fountain-scene_heading" data-scenenumber="1">INT. FARM</h3>', entities, selected: null, detail: null }, extra || {});
let rh = Rd.html(rm());
check('the reader says it is read-only and names the draft', /read-only/.test(rh) && /Draft 7/.test(rh));
check('entity types are listed in story order, not arrival order', rh.indexOf('Acts · 1') < rh.indexOf('Scenes · 1') && rh.indexOf('Scenes · 1') < rh.indexOf('Characters · 1'));
check('an entity name cannot open a tag', !/<b>farm/.test(rh) && /The &lt;b&gt;farm&lt;\/b&gt;/.test(rh));
check('nothing is selected until the reader picks', /Pick an entity to read it/.test(rh) && !/dr-item on/.test(rh));
const detail = { id: 's1', type: 'scene', fields: { title: 'The farm', status: 'locked', characters: ['k'], one_sentence: '', location: null }, sections: { Content: 'KAEL stands.', Notes: '  ' } };
rh = Rd.html(rm({ selected: { type: 'scene', id: 's1' }, detail }));
check('the selected entity is marked and its populated fields and sections are shown', /dr-item on" data-rd="pick" data-type="scene" data-id="s1"/.test(rh) && /<dt>status<\/dt>/.test(rh) && /KAEL stands/.test(rh));
check('empty fields and blank sections are left out', !/<dt>one sentence/.test(rh) && !/<dt>location/.test(rh) && !/>Notes</.test(rh));
check('ids inside values read as names', /<span title="k">Kael<\/span>/.test(rh));
check('the script tab shows the screenplay as the Script view sets it, scene number included', /screenplay-doc screenplay-content dr-script"><h3 class="fountain-scene_heading" data-scenenumber="1">INT\. FARM/.test(Rd.html(rm({ tab: 'script' }))));
check('an empty screenplay says there is no script text yet', /no scenes with script text yet/.test(Rd.html(rm({ tab: 'script', html: '' }))));
check('the reader has no inline handlers', !/\bon[a-z]+\s*=\s*["']/.test(rh.replace(/data-[a-z]+="[^"]*"/g, '')));

// ─── compare ───
const Cp = global.DASH.compare;
const cm = (diff, extra) => Object.assign({
  projectName: 'Oz', a: 'snapshot:d1', b: 'branch:alt', hist: history(), labels: { a: 'Draft 1', b: 'alt · open draft' }, tab: 'entities', showSame: false,
  names: { s1: { name: 'The <i>farm</i>', type: 'scene' }, k: { name: 'Kael', type: 'character' }, sq: { name: 'Road', type: 'sequence' }, s2: { name: 'Gate', type: 'scene' }, s3: { name: 'Poppy', type: 'scene' }, a1: { name: 'Act I', type: 'act' } },
  diff: Object.assign({ entities: {}, order: {}, script: [] }, diff),
}, extra || {});
const changed = (id, f, sec) => ({ id, type: 'scene', status: 'changed', fields: f || {}, sections: sec || {} });
check('two identical drafts say so and offer no tabs', (() => { const h = Cp.html(cm({ entities: { s1: { id: 's1', type: 'scene', status: 'unchanged', fields: {}, sections: {} } } })); return /identical/.test(h) && !/role="tablist"/.test(h); })());
check('the summary is singular for one difference', Cp.summary(cm({ entities: { s1: changed('s1', { status: { a: 'x', b: 'y' } }) } })).text === '1 entity differs (1 changed)');
check('the summary counts kinds, order changes and scenes', Cp.summary(cm({ entities: { s1: changed('s1'), s2: { id: 's2', type: 'scene', status: 'added' }, s3: { id: 's3', type: 'scene', status: 'removed' } }, order: { 'scene:sq': { a: ['s1'], b: ['s2'] } }, script: [{ id: 's1', status: 'edited', placement: {}, text: {} }, { id: 's2', status: 'added', placement: {}, text: {} }] })).text === '3 entities differ (1 changed, 1 added, 1 removed) · 1 order change · 2 scenes differ in the script');
let ch = Cp.html(cm({ entities: { s1: changed('s1', { status: { a: 'planned', b: 'locked' }, characters: { a: ['k'], b: [] } }, { Notes: { a: 'one', b: 'two' } }) } }));
check('a changed entity shows both values and a line diff', /cp-val a">planned/.test(ch) && /cp-val b">locked/.test(ch) && /ln del/.test(ch) && /ln add/.test(ch));
check('ids in a changed value read as names', /<span title="k">Kael<\/span>/.test(ch));
check('an entity name from the data cannot open a tag', !/<i>farm/.test(ch) && /The &lt;i&gt;farm&lt;\/i&gt;/.test(ch));
const contentChange = { Content: { a: 'one\ntwo', b: 'one\nTWO\nthree' }, Objective: { a: 'old', b: 'new' } };
ch = Cp.html(cm({ entities: { s1: changed('s1', {}, contentChange) } }));
check('a scene\'s Content is summarised, not diffed, in the entities tab', /Script text changed · <span class="plus">\+2<\/span> <span class="minus">−1<\/span> lines/.test(ch) && !/<div class="ln (add|del)"><span class="g" aria-hidden="true">[+−]<\/span>(TWO|three)/.test(ch));
check('the summary links to that scene in the Script tab', /data-cp="goto" data-scene="s1"/.test(ch));
check('other sections of a scene still show their diff', /<div class="ln del"><span class="g" aria-hidden="true">−<\/span>old/.test(ch) && /<div class="ln add"><span class="g" aria-hidden="true">\+<\/span>new/.test(ch));
check('a section called Content on another kind of entity is still diffed', /ln add/.test(Cp.html(cm({ entities: { k: Object.assign(changed('k', {}, { Content: { a: 'x', b: 'y' } }), { type: 'character' }) } }))));
check('the first three changed entities open and the rest stay folded', (() => { const e = {}; ['s1', 's2', 's3', 'k'].forEach((id) => { e[id] = changed(id, { status: { a: '1', b: '2' } }); }); return (Cp.html(cm({ entities: e })).match(/<details class="cp-ent" open>/g) || []).length === 3; })());
ch = Cp.html(cm({ entities: { s2: { id: 's2', type: 'scene', status: 'added' }, s3: { id: 's3', type: 'scene', status: 'removed' } } }));
check('an added or removed entity says which draft holds it', /only in alt · open draft/.test(ch) && /only in Draft 1/.test(ch));
ch = Cp.html(cm({ order: { 'scene:sq': { a: ['s1', 's3'], b: ['s1', 's2'] } }, entities: { s1: changed('s1', { status: { a: 'a', b: 'b' } }) } }));
check('an order change marks what left and what arrived, under the parent name', /Order of scenes in Road/.test(ch) && /<li class="del">Poppy/.test(ch) && /<li class="add">Gate/.test(ch));
const blk = (...xs) => xs.map(([type, text]) => ({ type, text }));
const heading = ['heading', 'INT. THE ROAD - DAY'];
const script = [
  { id: 's1', status: 'edited', placement: { a: { act: 'a1', sequence: 'sq', position: 1 }, b: { act: 'a1', sequence: 'sq', position: 1 } }, text: { a: 'one', b: 'two' }, number: { a: 1, b: 1 },
    blocks: { a: blk(heading, ['action', 'Dorothy waits.'], ['character', 'DOROTHY'], ['dialogue', 'Hello.']), b: blk(heading, ['action', 'Dorothy waits.'], ['character', 'DOROTHY'], ['dialogue', 'Hello <b>there</b>.']) } },
  { id: 's2', status: 'moved', placement: { a: { act: 'a1', sequence: 'sq', position: 2 }, b: { act: 'a1', sequence: 'sq', position: 1 } }, text: { a: 'same', b: 'same' }, number: { a: 3, b: 2 }, blocks: { a: blk(heading), b: blk(heading) } },
  { id: 's3', status: 'unchanged', placement: { a: { act: 'a1', sequence: 'sq', position: 3 }, b: { act: 'a1', sequence: 'sq', position: 3 } }, text: { a: 'x', b: 'x' }, number: { a: 2, b: 3 }, blocks: { a: blk(heading), b: blk(heading) } },
];
let sh = Cp.html(cm({ script }, { tab: 'script' }));
check('the script tab hides unchanged scenes behind a toggle that counts them', !/Poppy/.test(sh) && /Show 1 unchanged scene</.test(sh));
check('ticking the toggle shows them', /Poppy/.test(Cp.html(cm({ script }, { tab: 'script', showSame: true }))));
check('a scene row says its number in the script, not its position in a sequence', /scene 1 · Act I · Road/.test(sh) && !/#\d/.test(sh));
check('a scene whose number moved says how', /scene 3 → 2/.test(sh));
check('a moved scene shows no text diff', !/screenplay-doc/.test(Cp.html(cm({ script: [script[1]] }, { tab: 'script' }))));
check('a scene that is new says so, one that left says what it was, one with no text says that', (() => {
  const row = (number, status) => Cp.html(cm({ script: [{ id: 's1', status, placement: {}, text: {}, number, blocks: { a: null, b: null } }] }, { tab: 'script' }));
  return /scene 4 \(new\)/.test(row({ a: null, b: 4 }, 'added')) && /was scene 4/.test(row({ a: 4, b: null }, 'removed')) && /no script text/.test(row({ a: null, b: null }, 'added'));
})());
check('a script diff is set as a screenplay, in the Script view classes', /screenplay-doc screenplay-content cs/.test(sh) && /<h4 class="fountain-character">DOROTHY<\/h4>/.test(sh) && /<p class="fountain-dialogue">/.test(sh) && /<p class="fountain-action">Dorothy waits\./.test(sh));
check('a heading carries the scene number of the side it is on, and stays visible when the change is further down', /data-scenenumber="1"/.test(sh) && sh.indexOf('fountain-scene_heading') < sh.indexOf('cs-row del'));
check('only the changed block is marked; the unchanged blocks are context', (sh.match(/class="cs-row add"/g) || []).length === 1 && (sh.match(/class="cs-row del"/g) || []).length === 1);
check('script text cannot open a tag', !/<b>there/.test(sh) && /Hello &lt;b&gt;there&lt;\/b&gt;/.test(sh));
const bigBlocks = Array.from({ length: 40 }, (_, i) => ({ type: 'action', text: 'LINE ' + i }));
sh = Cp.html(cm({ script: [{ id: 's2', status: 'added', placement: { b: { act: 'a1', sequence: 'sq', position: 1 } }, text: { a: null, b: 'x' }, number: { a: null, b: 5 }, blocks: { a: null, b: bigBlocks } }] }, { tab: 'script' }));
check('a long new scene folds after a screenful and says how much is hidden', /Show 16 more blocks/.test(sh) && (sh.match(/class="cs-row add"/g) || []).length === 40);
check('each picker offers every draft and marks the selected one', (() => { const h = Cp.html(cm({ entities: { s1: changed('s1') } })); return /<option value="snapshot:d1" selected>/.test(h) && /<option value="branch:alt" selected>/.test(h) && /Open drafts/.test(h) && /Saved drafts/.test(h); })());
check('compare has no inline handlers', !/\bon[a-z]+\s*=\s*["']/.test(ch.replace(/data-[a-z]+="[^"]*"/g, '')));

// ─── the merge workspace ───
const Mg = global.DASH.merge;
const mnames = { k: { name: 'Kael', type: 'character' }, s1: { name: 'The <i>farm</i>', type: 'scene' }, s2: { name: 'The gate', type: 'scene' }, sq: { name: 'The road', type: 'sequence' }, h: { name: 'The holder', type: 'scene' } };
const dec = (code, extra) => Object.assign({ key: 'entity:character:k#' + code, item: 'entity:character:k', code, kind: 'k', options: ['mine', 'theirs', 'custom'], choice: 'mine', set_by: 'default', value: null, error: null, message: 'It clashes.' }, extra || {});
const mm = (plan, extra) => Object.assign({
  slug: 'p', sid: 'm1', projectName: 'Oz', target: { id: 'main', name: 'main' }, sourceLabel: 'Experiment 1', stale: false, imprecise: false, names: mnames, tab: 'changes', showKept: false, preview: null, result: null,
  selected: new Set(), diff: { entities: {}, order: {}, script: [] }, labels: { a: 'main · open draft', b: 'Experiment 1' },
  plan: Object.assign({ items: [], decisions: [], open: [], ops: [], ready: true }, plan || {}),
}, extra || {});
const fieldItem = (key, state, extra) => Object.assign({ key, kind: 'field', type: 'character', id: 'k', name: 'one_sentence', state }, extra || {});

check('a decision that nobody answered says it needs a choice, and shows no option as chosen', (() => { const h = Mg.decisionHtml(dec('D2', { ours: 'a', theirs: 'b' }), mm()); return /needs your choice/.test(h) && !/mg-opt on/.test(h); })());
check('an answered decision is marked, with its choice pressed', (() => { const h = Mg.decisionHtml(dec('D2', { set_by: 'user', choice: 'theirs', ours: 'a', theirs: 'b' }), mm()); return /answered/.test(h) && /mg-opt on" data-mg="choose"[^>]*data-choice="theirs"/.test(h); })());
check('D2 offers the two sides by name, and both values under their names', (() => { const h = Mg.decisionHtml(dec('D2', { ours: 'old', theirs: 'new' }), mm()); return />Keep main</.test(h) && />Take from Experiment 1</.test(h) && />Write my own</.test(h) && /mg-who">main</.test(h) && /mg-who">Experiment 1</.test(h) && /cp-val a">[^]*old/.test(h) && /cp-val b">[^]*new/.test(h); })());
check('D2 custom shows an editor holding the typed value, escaped', (() => { const h = Mg.decisionHtml(dec('D2', { set_by: 'user', choice: 'custom', value: 'a <b>x</b>', ours: 'a', theirs: 'b' }), mm()); return /<textarea[^>]*data-mg="val"[^>]*>a &lt;b&gt;x&lt;\/b&gt;<\/textarea>/.test(h) && !/<b>x/.test(h); })());
check('choosing custom on D2 starts empty, so "custom" cannot write theirs by accident', (() => { const h = Mg.decisionHtml(dec('D2', { theirs: 'b', choice: 'custom' }), mm()); return Mg.starter(dec('D2', { theirs: 'b' }), 'custom') === undefined && /<textarea[^>]*data-mg="val"[^>]*><\/textarea>/.test(h); })());
check('re-choosing custom on D2 keeps the value already typed', Mg.starter(dec('D2', { choice: 'custom', value: 'mine', theirs: 'b' }), 'custom') === 'mine');
check('the other custom answers still start from a usable value', Mg.starter(dec('D4', { options: ['mine', 'theirs', 'replace', 'custom'], roles: ['setup', 'climax'], role: 'setup' }), 'custom') === 'climax' && Mg.starter(dec('D1', { suggested_id: 'k-2' }), 'keep-both').id === 'k-2');
check('D4 names the holder, and its custom answer is a list of roles', (() => { const h = Mg.decisionHtml(dec('D4', { options: ['mine', 'theirs', 'replace', 'custom'], holder: { id: 'h', name: 'The holder' }, roles: ['setup', 'climax'], set_by: 'user', choice: 'custom', value: 'climax' }), mm()); return /Currently on “The holder”/.test(h) && />Another role…</.test(h) && /<option value="climax" selected>/.test(h); })());
check('D1 keep-both offers the suggested id and the name to change', (() => { const h = Mg.decisionHtml(dec('D1', { options: ['keep-mine', 'take-theirs', 'keep-both', 'combine'], choice: 'keep-both', set_by: 'user', suggested_id: 'k-2', ours: { id: 'k', fields: { name: 'Mine' } }, theirs: { id: 'k', fields: { name: 'Theirs' } } }), mm()); return /data-part="id"[^>]*value="k-2"/.test(h) && /data-field="name"[^>]*value="Theirs"/.test(h) && />Combine field by field</.test(h); })());
check('D1 uses a title when the entity has no name', /data-field="title"/.test(Mg.decisionHtml(dec('D1', { options: ['keep-both'], choice: 'keep-both', set_by: 'user', theirs: { fields: { title: 'T' } }, ours: { fields: {} } }), mm())));
check('D7 shows both orders by name and arranges with buttons, the ends disabled', (() => { const h = Mg.decisionHtml(dec('D7', { key: 'order:scene:sq#D7', item: 'order:scene:sq', ours: ['s1', 's2'], theirs: ['s2', 's1'], set_by: 'user', choice: 'custom', value: ['s2', 's1'] }), mm()); return /Order of scenes in The road/.test(h) && /<ol class="mg-order"><li><span>The gate<\/span><button[^>]*data-i="0"[^>]*disabled/.test(h) && /data-i="1"[^>]*data-dir="1"[^>]*disabled/.test(h); })());
check('D9 words its options by which side deleted, naming the side it keeps', (() => { const ours = Mg.decisionHtml(dec('D9', { options: ['keep-mine', 'take-theirs'], deleted_on: 'ours' }), mm()); const theirs = Mg.decisionHtml(dec('D9', { options: ['keep-mine', 'take-theirs'], deleted_on: 'theirs' }), mm()); return />Keep it deleted</.test(ours) && />Restore it, with Experiment 1’s changes</.test(ours) && />Keep it, with main’s changes</.test(theirs) && />Delete it</.test(theirs); })());

// One writer owns both sides, so the words are the names the page already shows: the branch
// being merged into, and the draft or branch the changes come from.
check('the sides are named by the server, and the page prints what it sent', (() => {
  const h = Mg.decisionHtml(dec('D2', { ours: 'a', theirs: 'b' }), mm({}, { session: { side_labels: { target: 'main', source: 'Draft 7' } } }));
  return />Keep main</.test(h) && />Take from Draft 7</.test(h) && /mg-who">Draft 7</.test(h);
})());
check('two sides with the same name fall back to where they are', (() => {
  const h = Mg.decisionHtml(dec('D2', { ours: 'a', theirs: 'b' }), mm({}, { target: { id: 'alt', name: 'alt' }, session: { side_labels: { target: 'alt', source: 'alt' } } }));
  return />Keep this draft</.test(h) && />Take from the other draft</.test(h) && !/Keep alt</.test(h);
})());
const choices = [{ id: 'sq', name: 'The road', children: [{ id: 's1', name: 'The <i>farm</i>' }, { id: 's2', name: 'The gate' }] }, { id: 'sq2', name: 'The city', children: [] }];
const d3 = (extra) => dec('D3', Object.assign({ key: 'entity:scene:n#D3', item: 'entity:scene:n', options: ['proposed', 'pick'], choice: 'proposed', parent: 'scene:sq', proposal: { after: 's1', before: null }, choices, message: '“New” will go after “The farm” in “The road”.' }, extra || {}));
check('D3 states where the scene goes and offers the proposal or a place of your choosing', (() => { const h = Mg.decisionHtml(d3(), mm()); return /will go after/.test(h) && />As proposed</.test(h) && />Choose where…</.test(h) && !/data-part="container"/.test(h); })());
check('choosing where shows the containers and the positions in the one selected', (() => { const h = Mg.decisionHtml(d3({ set_by: 'user', choice: 'pick', value: { container: 'sq', after: 's2' } }), mm()); return /<option value="sq" selected>The road/.test(h) && /<option value="sq2">The city/.test(h) && /<option value="s2" selected>After “The gate”/.test(h) && /<option value="start">At the start/.test(h) && /<option value="end">At the end/.test(h); })());
check('a position list shows the children of the container chosen, escaped', (() => { const h = Mg.decisionHtml(d3({ set_by: 'user', choice: 'pick', value: { container: 'sq', after: 'end' } }), mm()); return /After “The &lt;i&gt;farm&lt;\/i&gt;”/.test(h) && !/<i>farm/.test(h); })());
check('a container with nothing in it offers only the start and the end', (() => { const h = Mg.decisionHtml(d3({ set_by: 'user', choice: 'pick', value: { container: 'sq2', after: 'end' } }), mm()); return !/After “/.test(h) && /At the start/.test(h); })());
check('a placement nobody changed does not ask for a choice', !/needs your choice/.test(Mg.decisionHtml(d3(), mm())));
check('a refused placement says why and asks again', /role="alert">Choose a place/.test(Mg.decisionHtml(d3({ set_by: 'user', choice: 'pick', value: {}, error: 'Choose a place that exists in the target.' }), mm())));
check('Replace explains what happens to the old scene once it is chosen', (() => { const h = Mg.decisionHtml(dec('D4', { options: ['mine', 'theirs', 'replace', 'custom'], holder: { id: 'h', name: 'The holder' }, roles: ['setup'], set_by: 'user', choice: 'replace' }), mm()); return /goes to the trash \(you can restore it\)/.test(h) && /takes its place/.test(h); })());
check('a placement that Replace has decided shows its sentence and no options', (() => { const h = Mg.decisionHtml(d3({ superseded: true, set_by: 'user', choice: 'pick', value: { container: 'sq', after: 'end' }, message: '“New” takes the place of “Old”.' }), mm()); return /takes the place of “Old”/.test(h) && !/data-mg="choose"/.test(h) && !/data-part="container"/.test(h); })());
check('Replace says nothing about the trash until it is chosen', !/goes to the trash/.test(Mg.decisionHtml(dec('D4', { options: ['mine', 'theirs', 'replace', 'custom'], holder: { id: 'h', name: 'The holder' }, roles: ['setup'] }), mm())));

// ─── the apply dialog ───
const applyM = (source) => mm({ items: [], ops: [{ summary: 'Take inciting incident in “The humbug” off “The audience”' }, { summary: 'Bring scene “The tornado watch”' }] }, { session: { source } });
check('the apply dialog lists what will change by name', (() => { const h = Mg.applyDialogHtml(applyM({ kind: 'snapshot', id: 'd' })); return /<li>Take inciting incident in “The humbug” off “The audience”<\/li>/.test(h) && /<li>Bring scene “The tornado watch”<\/li>/.test(h); })());
check('the apply dialog says a draft of the target is saved first, by name', /“main” is saved as “Before merge from Experiment 1”/.test(Mg.applyDialogHtml(applyM({ kind: 'snapshot', id: 'd' }))));
check('the apply dialog asks nothing about completeness', (() => { const h = Mg.applyDialogHtml(applyM({ kind: 'snapshot', id: 'd' })); return !/data-f="complete"/.test(h) && !/as handled/.test(h) && !/pj-check/.test(h); })());
const twoTakes = [fieldItem('field:character:k:one_sentence', 'take'), fieldItem('field:character:k:goals_short', 'take')];
const applyTwo = (selected) => mm({ items: twoTakes, ops: [{ summary: 'Take one sentence off “Kael”' }] }, { session: { source: { kind: 'snapshot', id: 'd' } }, selected });
check('the apply dialog says a merge that ticked everything is recorded', (() => { const h = Mg.applyDialogHtml(applyTwo(new Set(twoTakes.map((it) => it.key)))); return /records this merge/.test(h) && /second parent/.test(h) && !/stays on offer/.test(h); })());
check('the apply dialog says a merge that leaves an item behind is not recorded', (() => { const h = Mg.applyDialogHtml(applyTwo(new Set(['field:character:k:one_sentence']))); return /stays on offer next time/.test(h) && !/records this merge/.test(h); })());
check('the apply dialog says an open draft cannot be recorded however much is ticked', (() => { const h = Mg.applyDialogHtml(applyTwo(new Set(twoTakes.map((it) => it.key)))); const open = Mg.applyDialogHtml(mm({ items: twoTakes }, { session: { source: { kind: 'branch', id: 'alt' } }, selected: new Set(twoTakes.map((it) => it.key)) })); return /records this merge/.test(h) && /open draft, which keeps changing/.test(open) && !/records this merge/.test(open); })());
check('the apply dialog escapes the names it prints', !/<img/.test(Mg.applyDialogHtml(mm({ ops: [{ summary: '<img src=x>' }] }, { sourceLabel: '<img src=y>', session: { source: { kind: 'snapshot' } } }))));
check('an optional decision does not claim to need a choice', !/needs your choice/.test(Mg.decisionHtml(dec('D5', { options: ['bring', 'drop', 'cancel'], choice: 'bring' }), mm())));
check('a suggestion from Hermes is labelled and can be accepted', (() => { const h = Mg.decisionHtml(dec('D2', { set_by: 'agent-suggested', choice: 'theirs', ours: 'a', theirs: 'b' }), mm()); return /suggested by Hermes/.test(h) && /data-mg="accept"/.test(h); })());
check('a refused typed value shows why and keeps the decision open', (() => { const h = Mg.decisionHtml(dec('D1', { set_by: 'user', choice: 'keep-both', error: 'That id is taken.', options: ['keep-both'], ours: {}, theirs: {} }), mm()); return /role="alert">That id is taken\./.test(h) && /needs your choice/.test(h); })());
check('every decision can be taken to Hermes', /data-mg="ask"/.test(Mg.decisionHtml(dec('D2', { ours: 1, theirs: 2 }), mm())));
check('a decision names its subject in words, not keys', /scene “The gate” · one sentence/.test(Mg.decisionHtml(dec('D2', { item: 'field:scene:s2:one_sentence', ours: 1, theirs: 2 }), mm())) && Mg.subject('order:scene:sq', mm()) === 'Order of scenes in The road');
check('a hostile name or message cannot open a tag', !/<img|<script/.test(Mg.decisionHtml(dec('D1', { message: '<img src=x>', options: ['keep-mine'], ours: { fields: { name: '<script>' } }, theirs: { fields: { name: '<img>' } } }), mm())));

const items = [
  fieldItem('field:character:k:one_sentence', 'take', { value: 'new' }),
  fieldItem('field:character:k:name', 'keep', { ours: 'x' }),
  fieldItem('field:character:k:goals_short', 'conflict', { ours: 'a', theirs: 'b', decision: 'field:character:k:goals_short#D2' }),
  { key: 'entity:scene:s2', kind: 'entity', type: 'scene', id: 's2', state: 'take' },
  fieldItem('field:character:k:same', 'same'),
];
let mh = Mg.html(mm({ items, decisions: [], open: [] }));
check('changes are grouped by entity, in the order the app lists types (scenes before characters)', mh.indexOf('data-group="scene:s2"') > -1 && mh.indexOf('data-group="scene:s2"') < mh.indexOf('data-group="character:k"'));
check('what is only on your side is hidden behind a counted toggle, and same-on-both never shows', !/data-item="field:character:k:name"/.test(mh) && /Show the 1 change that only exist/.test(mh) && !/field:character:k:same/.test(mh));
check('ticking the toggle shows the your-side-only change, with its tick disabled', (() => { const h = Mg.html(mm({ items }, { showKept: true })); return /data-item="field:character:k:name"/.test(h) && /data-key="field:character:k:name"[^>]*disabled/.test(h); })());
check('an item says which side it changed in, by name', /new in Experiment 1/.test(mh) && /changed in Experiment 1/.test(mh) && /changed in both/.test(mh));
check('nothing ticked: Apply and Preview are off, and the footer says what to do', /data-mg="apply" disabled/.test(mh) && /data-mg="preview" disabled/.test(mh) && /Tick something to bring first/.test(mh));
mh = Mg.html(mm({ items }, { selected: new Set(['field:character:k:one_sentence']) }));
check('with something ticked and nothing open, Apply and Preview are on', !/data-mg="apply" disabled/.test(mh) && !/data-mg="preview" disabled/.test(mh) && /1 item ticked/.test(mh));
check('a partly ticked group is indeterminate and a fully ticked one is checked', /data-group="character:k" data-partial="1"/.test(mh) && /data-key="field:character:k:one_sentence" checked/.test(mh));
check('a fully ticked group is checked', /data-group="scene:s2" checked/.test(Mg.html(mm({ items }, { selected: new Set(['entity:scene:s2']) }))));
mh = Mg.html(mm({ items, decisions: [dec('D2', { key: 'field:character:k:goals_short#D2', item: 'field:character:k:goals_short', ours: 'a', theirs: 'b' })], open: ['field:character:k:goals_short#D2'] }, { selected: new Set(['field:character:k:goals_short']) }));
check('an open decision lists in the panel and keeps Apply off, saying how many', /Decisions · 1 open/.test(mh) && /data-mg="apply" disabled/.test(mh) && /1 decision still open/.test(mh));
check('a stale plan says so, offers a refresh and keeps Apply off', (() => { const h = Mg.html(mm({ items }, { stale: true, selected: new Set(['field:character:k:one_sentence']) })); return /data-mg="replan"/.test(h) && /data-mg="apply" disabled/.test(h); })());
check('an imprecise base is explained', /more than one common ancestor/.test(Mg.html(mm({ items }, { imprecise: true }))));
check('the merge names its target and source', /Merge into main/.test(mh) && /from Experiment 1/.test(mh));
check('no card, chip or sentence in the merge page says mine or theirs', (() => {
  const page = mh + Mg.html(mm({ items }, { selected: new Set(['entity:scene:s2']) }));
  return !/\bMine\b|\bTheirs\b|\bmine\b|\btheirs\b|your side|in B\b/.test(page.replace(/data-[a-z]+="[^"]*"/g, ''));
})());
check('the summary counts what can be brought, the clashes and the one-sided changes', /3 changes can be brought, 1 of them clashes with main · 1 only in main/.test(mh));

const scriptRow = { id: 's2', status: 'edited', items: ['entity:scene:s2', 'field:scene:s2:place', 'field:scene:s2:gone'], placement: {}, text: { a: 'a', b: 'b' }, number: { a: 1, b: 1 }, blocks: { a: [{ type: 'heading', text: 'INT. A' }], b: [{ type: 'heading', text: 'INT. B' }] } };
const sitems = [{ key: 'entity:scene:s2', kind: 'entity', type: 'scene', id: 's2', state: 'take' }, fieldItem('field:scene:s2:place', 'take', { type: 'scene', id: 's2', name: 'place', value: 'x' }), fieldItem('field:scene:s2:gone', 'keep', { type: 'scene', id: 's2', name: 'gone' })];
let sh2 = Mg.html(mm({ items: sitems }, { tab: 'script', diff: { entities: {}, order: {}, script: [scriptRow] } }));
check('the script tab ticks a scene for all of its bringable items and ignores your-side-only ones', /data-mg="scene" data-id="s2"/.test(sh2) && /screenplay-doc/.test(sh2));
check('a scene is checked only when all its items are, and partly otherwise', /data-id="s2" checked/.test(Mg.html(mm({ items: sitems }, { tab: 'script', selected: new Set(['entity:scene:s2', 'field:scene:s2:place']), diff: { entities: {}, order: {}, script: [scriptRow] } }))) && /data-id="s2" data-partial="1"/.test(Mg.html(mm({ items: sitems }, { tab: 'script', selected: new Set(['entity:scene:s2']), diff: { entities: {}, order: {}, script: [scriptRow] } }))));
check('a scene that only changed on your side cannot be ticked', /data-id="s2" disabled/.test(Mg.html(mm({ items: [sitems[2]] }, { tab: 'script', diff: { entities: {}, order: {}, script: [scriptRow] } }))));

check('a clean preview says how many operations', /Preview is clean: 3 operations/.test(Mg.html(mm({ items }, { preview: { status: 'clean', plan: { ops: [1, 2, 3] } } }))));
check('a refused preview lists what the validators said', (() => { const h = Mg.html(mm({ items }, { preview: { status: 'refused', message: 'The dry run refused this merge.', failures: [{ message: 'role is not valid' }] } })); return /role="alert"/.test(h) && /role is not valid/.test(h); })());
check('a blocked preview says why', /still unanswered/.test(Mg.html(mm({ items }, { preview: { status: 'blocked', message: 'Two decisions are still unanswered.' } }))));
check('after applying, the page says what happened and how to go back', (() => { const h = Mg.html(mm({ items, ops: [] }, { result: { parents: ['d3'], ops_applied: 11 } })); return /Merge applied/.test(h) && /11 changes brought from Experiment 1/.test(h) && /complete merge/.test(h) && /will record this merge in its history/.test(h) && /href="#\/"/.test(h); })());
check('a merge that recorded no parent says what is still offered', /still offered next time/.test(Mg.html(mm({ items }, { result: { ops_applied: 1, parents: null } }))));
check('the merge page has no inline handlers and escapes names', (() => { const h = Mg.html(mm({ items: [{ key: 'entity:scene:s1', kind: 'entity', type: 'scene', id: 's1', state: 'take' }] }, { selected: new Set() })); return !/\bon[a-z]+\s*=\s*["']/.test(h.replace(/data-[a-z]+="[^"]*"/g, '')) && !/<i>farm/.test(h) && /The &lt;i&gt;farm&lt;\/i&gt;/.test(h); })());
check('the compare page offers a merge only when A is a branch\'s open draft', (() => { const base = { projectName: 'Oz', a: 'branch:alt', b: 'snapshot:d1', hist: history(), labels: { a: 'x', b: 'y' }, names: {}, tab: 'entities', showSame: false, diff: { entities: { s1: { id: 's1', type: 'scene', status: 'changed', fields: { status: { a: 1, b: 2 } }, sections: {} } }, order: {}, script: [] } }; return /Merge B into alt…/.test(Cp.html(base)) && !/data-cp="merge"/.test(Cp.html(Object.assign({}, base, { a: 'snapshot:d1', b: 'branch:alt' }))) && /choose that branch/.test(Cp.html(Object.assign({}, base, { a: 'snapshot:d1', b: 'branch:alt' }))); })());
// A merge goes into a branch's open draft, so these put the branch on A and the source on B.
const differs = (extra) => cm(
  { entities: { s1: changed('s1', { status: { a: 'x', b: 'y' } }) } },
  Object.assign({ a: 'branch:alt', b: 'snapshot:d1', labels: { a: 'alt · open draft', b: 'Draft 1' } }, extra || {}),
);
check('the compare page says nothing can be brought when B is simply behind', (() => { const h = Cp.html(differs({ candidates: { bringable: 0, conflicts: 0, only_yours: 1 } })); return /Nothing to bring from B/.test(h) && /data-cp="merge" disabled/.test(h) && /Every difference above is already on alt's side: Draft 1 has nothing here that alt does not have/.test(h) && /nothing to bring from Draft 1/.test(h); })());
check('the compare page counts what B can give before offering the merge', (() => { const h = Cp.html(differs({ candidates: { bringable: 2, conflicts: 0, only_yours: 0 } })); return !/data-cp="merge" disabled/.test(h) && /2 changes here are B's to give/.test(h) && /2 can be brought from Draft 1/.test(h); })());
check('a compare with no candidates answer still offers the merge, unsized', (() => { const h = Cp.html(differs({})); return /Merge B into alt…/.test(h) && !/to give/.test(h) && !/can be brought/.test(h); })());
check('identical drafts still say so when the count says nothing is bringable', (() => { const h = Cp.html(cm({ entities: { s1: { id: 's1', type: 'scene', status: 'unchanged', fields: {}, sections: {} } } }, { a: 'branch:alt', b: 'snapshot:d1', candidates: { bringable: 0, conflicts: 0, only_yours: 0 } })); return /identical/.test(h) && !/nothing to bring/.test(h) && !/role="tablist"/.test(h); })());
check('a closed merge says so instead of offering ticks', (() => { const h = Mg.html(mm({ items }, { session: { status: 'discarded' } })); return /This merge is closed/.test(h) && /without applying anything/.test(h) && !/data-mg="tick"/.test(h); })());
check('an applied merge reopened says its changes are in', /its changes are in main/.test(Mg.html(mm({ items }, { session: { status: 'applied' } }))));
check('a merge route round-trips', (() => { const r = K.parse(K.href({ kind: 'merge', slug: 'p', session: 'abc 1' })); return r.kind === 'merge' && r.session === 'abc 1' && r.slug === 'p'; })());

console.log(failures.length ? '\n' + failures.length + ' FAILED' : '\nall checks passed (' + ran + ' checks)');
process.exit(failures.length ? 1 : 0);
