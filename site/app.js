'use strict';

const $ = id => document.getElementById(id);
const source = $('source');
const frame = $('preview');
const examples = [
  ['Color & shorthand', 'attribute', String.raw`color: tomato;
\63 olor: #463aca;
margin: 12px 12px 12px 12px;
padding: 14px 20px;
font: 600 24px/1.4 system-ui;
background: #ebeaff;
border-radius: 10px;`],
  ['Ignored value', 'attribute', 'color: red;\ncolor: bogus;'],
  ['Missing variable', 'attribute', 'color: red;\ncolor: var(--missing);'],
  ['Error recovery', 'attribute', 'color: red;\n} color: blue;'],
  ['Priority & duplicates', 'attribute', 'color: rebeccapurple !important;\ncolor: red;\ncolor: navy !important;'],
  ['Escapes & comments', 'attribute', String.raw`/* A hexadecimal escape */
\63 olor: \74 eal;
font-family: "Open  Sans", sans-serif;
--label: "one; two";`],
  ['Nested rules', 'sheet', 'body { color: navy; }\n.card {\n  padding: 1rem;\n  background: lavender;\n  @media (min-width: 420px) {\n    color: purple;\n  }\n}'],
  ['Cascade layers', 'sheet', '@layer base, theme;\n@layer theme { .card { color: indigo } }\n@layer base { #sample { color: red } }'],
  ['Single style rule', 'rule', '.card {\n  font-size: 1.4em;\n  color: hsl(210 90% 36%);\n}'],
  ['Relative lengths', 'value', 'clamp(1rem, 3vw + 4px, 2rem)', 'font-size'],
  ['Color mixing', 'value', 'color-mix(in oklab, blue 70%, hotpink)', 'color'],
  ['Forgiving selector list', 'selector', ':is(.card, :not-a-pseudo-class)'],
];
let parsed, native, probes, componentView = false, resolvedView = false;
let timer, ready = false;
const sampleDocument = `<!doctype html><html lang="en"><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>body{color:teal;font:18px system-ui;margin:12px}</style>
<style id="rules"></style></head><body><div class="card" id="sample">The quick brown fox</div></body></html>`;

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function tell(text) {
  $('notice').textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => $('notice').textContent = '', 2600);
}
function category(type) {
  if (type === 'at-keyword') return 'directive';
  if (type === 'comment') return 'comment';
  if (type === 'ident') return 'ident';
  if (['hash','string','url'].includes(type)) return 'value';
  if (['number','dimension','percentage'].includes(type)) return 'num';
  if (type === 'function') return 'func';
  if (type.startsWith('bad-')) return 'warning';
  return 'muted';
}
function visible(raw) {
  return raw.replace(/ /g, '·').replace(/\t/g, '→').replace(/\n/g, '↵').replace(/\0/g, '␀');
}
function decoded(row) {
  if (!row.data) return '';
  const {value, unit, type} = row.data;
  return [typeof value === 'string' ? JSON.stringify(value) : value, unit, type].filter(x => x != null).join(' ');
}
function synchronize() {
  $('paint').scrollTop = $('numbers').scrollTop = source.scrollTop;
  $('paint').scrollLeft = source.scrollLeft;
}
function paint() {
  const parts = parsed.rows.map(row => {
    const span = node('span', row.raw, category(row.type));
    span.range = row;
    return span;
  });
  $('paint').replaceChildren(...parts, '\n');
  $('numbers').textContent = Array.from({length:source.value.split('\n').length}, (_,i)=>i+1).join('\n');
  synchronize();
}
function highlight(range) {

  const intersects = r => range && r && range.start < r.end && range.end > r.start;
  for (const span of $('paint').children) span.classList.toggle('on', Boolean(intersects(span.range)));
  for (const tr of document.querySelectorAll('tbody tr')) tr.classList.toggle('active', Boolean(intersects(tr.range)));
  const info = $('info');
  const detail = range ? [range.type,visible(range.raw || ''),decoded(range)].filter(Boolean).join('  ·  ') : '';
  info.textContent = detail || 'Hover a row to inspect its source. Click to select.';
  if (range?.raw) {
    const chars = Array.from(range.raw.slice(0, 36));
    const points = chars.map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0'));
    info.textContent += '  ·  ' + points.join(' ') + (range.raw.length > 36 ? ' …' : '');
  }
  info.title = info.textContent;
}
function caret() {
  if (!parsed) return;
  const pos = source.selectionStart;
  const lines = source.value.slice(0, pos).split('\n');
  $('position').textContent = 'Ln ' + lines.length + '  Col ' + (lines.at(-1).length + 1);
  if (source !== document.activeElement) return highlight(null);
  const range = source.selectionEnd > pos ? {start:pos,end:source.selectionEnd,raw:source.value.slice(pos,source.selectionEnd)}
    : parsed.rows.find(r => r.start <= pos && r.end > pos);
  highlight(range);
  const tr = $('syntax').querySelector('.active');
  if (tr && (tr.offsetTop < $('syntax').scrollTop + 32 || tr.offsetTop + tr.offsetHeight > $('syntax').scrollTop + $('syntax').clientHeight))
    $('syntax').scrollTop = tr.offsetTop - 52;
}
function link(tr, range) {
  tr.tabIndex = 0;
  tr.range = range;
  tr.onmouseenter = tr.onfocus = () => highlight(range);
  tr.onmouseleave = tr.onblur = () => caret();
  tr.onclick = () => {
    source.focus({preventScroll:true});
    source.setSelectionRange(range.start,range.end);
    const lines = source.value.slice(0,range.start).split('\n');
    source.scrollTop = Math.max(0,(lines.length-4)*parseFloat(getComputedStyle(source).lineHeight));
    source.scrollLeft = Math.max(0,(lines.at(-1).length-12) * parseFloat(getComputedStyle(source).fontSize)*.602);
    synchronize();
    highlight(range);
  };
  tr.onkeydown = e => { if (['Enter',' '].includes(e.key)) { e.preventDefault(); tr.click(); } };
}
function table(id, labels, items, render) {
  const panel = $(id);
  if (!items.length) {
    panel.replaceChildren(node('p','No entries in this view.'));
    return;
  }
  const table = node('table'), head = table.createTHead().insertRow(), body = table.createTBody();
  for (const label of labels) head.append(node('th',label));
  const limit = 1500;
  for (const item of items.slice(0,limit)) render(body.insertRow(), item);
  panel.replaceChildren(table);
  if (items.length > limit) panel.append(node('p','Showing the first ' + limit + ' rows.'));
}
function syntaxView() {
  if (!parsed) return;
  const items = (componentView ? parsed.components : parsed.rows).filter(r => $('spaces').checked || r.type !== 'whitespace');
  $('count').textContent = items.length;
  $('tokens').setAttribute('aria-pressed',!componentView);
  $('components').setAttribute('aria-pressed',componentView);
  table('syntax',['Span','Type','Source','Decoded'],items,(tr, r) => {
    tr.append(node('td',r.start+'–'+r.end), node('td',r.type,category(r.type)),
      node('td',visible(r.raw)+(r.raw.length<r.end-r.start?'…':'')), node('td',decoded(r)));
    tr.style.setProperty('--depth', Math.min(5,r.depth||0)*7+'px');
    link(tr,r);
  });
  $('errors').textContent = parsed.errors.slice(0,3).map(e => e.start+' · '+e.message).join(' ');
}
function browserView() {
  if (!parsed) return;
  const mode = $('mode').value;
  const attribute = mode === 'attribute';
  const onlyResolved = mode === 'value';
  const resolved = onlyResolved || (resolvedView && mode !== 'selector');
  $('first').hidden = onlyResolved;
  $('second').hidden = mode === 'selector';
  $('first').textContent = attribute ? 'Declarations' : 'Rules';
  $('first').setAttribute('aria-pressed', !resolved);
  $('second').setAttribute('aria-pressed', resolved);
  if (resolved) {
    $('explain').textContent = attribute || onlyResolved ? 'Declared and resolved values on #sample' : 'Last declaration per name in source order · resolved on #sample';
    table('results',['Property','Declared','Resolved'],native.resolved,(tr,r) => {
      const cell = node('td',r.computed || '—');
      if (r.name.endsWith('color') && CSS.supports('color',r.computed)) {
        const chip = node('span','','swatch');
        chip.style.backgroundColor = r.computed;
        cell.prepend(chip);
      }
      tr.append(node('td',r.name),node('td',r.value || '—'),cell);
    });
  } else if (attribute) {
    $('explain').textContent = 'Each declaration tested separately against element.style';
    table('results',['Source','Serialized in isolation'],probes,(tr,r) => {
      tr.append(node('td',r.raw),node('td',r.output || 'Ignored',r.output ? '' : 'warning'));
      link(tr,r);
    });
  } else {
    $('explain').textContent = 'CSSRule objects in document order, including nested rules';
    table('results',['Rule type','cssText'],native.rules,(tr,r) => {
      tr.append(node('td','  '.repeat(Math.min(5,r.depth))+r.type),node('td',r.css));
    });
  }
}
// CSSOM has no source offsets. Show all candidates sharing a longhand, including overrides.
function serialize() {
  const out = $('output');
  out.textContent = native.output || (native.error ? '' : 'Empty serialization');
  out.classList.toggle('empty',!native.output);
  if (!native.output || $('mode').value !== 'attribute') return;
  const segments = Inspector.syntax(native.output).candidates;
  let end = 0;
  const byName = new Map();
  for (const r of probes) for (const name of r.names) {
    if (!byName.has(name)) byName.set(name, new Set());
    byName.get(name).add(r);
  }
  out.replaceChildren();
  for (const part of Inspector.probe(frame.contentDocument,segments)) {
    const span = node('span',part.raw);
    out.append(native.output.slice(end,part.start),span);
    end = part.end;
    const related = new Set(part.names.flatMap(name => [...(byName.get(name) || [])]));
    if (!related.size) continue;
    span.className = 'linked';
    span.title = 'Highlight all declarations sharing a longhand';
    span.onmouseenter = () => {
      highlight(null);
      for (const tr of $('results').querySelectorAll('tr')) tr.classList.toggle('active',related.has(tr.range));
      for (const token of $('paint').children) {
        token.classList.toggle('on', [...related].some(r => r.start <= token.range.start && r.end >= token.range.end));
      }
      $('info').textContent = 'Same longhand · ' + [...related].map(r => r.raw).join(' · ');
    };
    span.onmouseleave = caret;
  }
  out.append(native.output.slice(end));
}
let pinned;
function snapshot() {
  const doc = frame.contentDocument;
  const style = doc.defaultView.getComputedStyle(doc.querySelector('#sample'));
  const values = new Map([...style].map(name => [name, style.getPropertyValue(name)]));
  const context = $('mode').selectedOptions[0].textContent +
    ($('mode').value === 'value' ? ' · ' + $('property').value.trim() : '');
  return { context, css: source.value, tokens: parsed.rows, output: native.output, error: native.error, values };
}

function compare() {
  $('pin').disabled = !pinned && !parsed;
  $('pin').textContent = pinned ? 'Unpin' : 'Pin results';
  $('comparison').hidden = !pinned;
  if (!pinned) return;
  if (!parsed) {
    $('summary').textContent = 'Current results unavailable';
    $('changes').replaceChildren();
    return;
  }
  const now = snapshot();
  const rows = [
    ['Context', pinned.context, now.context],
    ['Source', pinned.css, now.css],
    ['Serialization', pinned.output, now.output],
  ];
  if (pinned.error || now.error) rows.push(['Error',pinned.error,now.error]);
  const format = token => token ? token.type + ' ' + JSON.stringify(token.raw) : '(end)';
  let tokenStatus = 'tokens match';
  for (let i = 0; i < Math.max(now.tokens.length,pinned.tokens.length); i++) {
    const a = pinned.tokens[i], b = now.tokens[i];
    if (a?.type === b?.type && a?.raw === b?.raw) continue;
    tokenStatus = 'tokens differ';
    rows.push(['First difference · token ' + (i + 1),format(a),format(b)]);
    break;
  }
  let count = 0;
  for (const name of new Set([...pinned.values.keys(),...now.values.keys()])) {
    const a = pinned.values.get(name), b = now.values.get(name);
    if (a !== b) {
      count++;
      rows.push([name,a,b]);
    }
  }
  const serialization = pinned.error || now.error ? 'Check errors' :
    pinned.output === now.output ? 'Same serialization' : 'Serialization differs';
  $('summary').textContent = serialization + ' · ' + tokenStatus + ' · ' + count +
    (count === 1 ? ' resolved change' : ' resolved changes');
  table('changes',['Comparison','Pinned','Current'],rows,(tr,[label,a,b]) => {
    const show = value => value === undefined ? '(unlisted)' : value === '' ? '(empty)' : value;
    tr.append(node('td',label),node('td',show(a)),node('td',show(b)));
    tr.classList.toggle('different',a !== b);
  });
}
$('pin').onclick = () => {
  pinned = pinned ? null : snapshot();
  $('comparison').open = !!pinned;
  compare();
};

function inspect() {
  const mode = $('mode').value;
  const doc = frame.contentDocument;
  native = Inspector.inspect(doc,mode,source.value,$('property').value.trim());
  probes = mode === 'attribute' ? Inspector.probe(doc,parsed.candidates) : [];
  serialize();
  $('status').textContent = [native.error,native.message,native.typed].filter(Boolean).join(' · ');
  $('status').classList.toggle('warning',!!native.error);
  $('use').disabled = !native.output || native.output === source.value;
  $('copy').disabled = !native.output;
  browserView();
  compare();
}
function update() {
  if (!ready) return;
  parsed = null;
  $('field').hidden = $('mode').value !== 'value';
  try {
    parsed = Inspector.syntax(source.value);
    paint();
    syntaxView();
    inspect();
    caret();
  } catch (e) {
    parsed = null;
    $('errors').textContent = '';
    $('count').textContent = '';
    $('paint').textContent = source.value;
    Inspector.reset(frame.contentDocument);
    compare();
    $('output').textContent = '';
    $('results').replaceChildren();
    $('syntax').replaceChildren();
    $('status').textContent = 'Cannot inspect this input. ' + e.message;
    $('use').disabled = $('copy').disabled = true;
  }
}
function loadExample(i) {
  const [,mode,css,property] = examples[i];
  $('mode').value = mode;
  source.value = css;
  source.setSelectionRange(0,0);
  $('property').value = property || 'color';
  $('example').value = i;
  update();
}
function restore() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has('css')) return loadExample(0);
  $('mode').value = p.get('mode');
  if (!$('mode').value) $('mode').value = 'attribute';
  $('property').value = p.get('property') || 'color';
  $('example').value = '';
  source.value = p.get('css');
  source.setSelectionRange(0,0);
  update();
}
async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    tell(message);
  } catch {
    window.prompt('Copy the text below', text);
  }
}
$('share').onclick = () => {
  const p = new URLSearchParams({mode:$('mode').value,css:source.value});
  if ($('mode').value === 'value') p.set('property',$('property').value);
  const url = new URL(location.href);
  url.hash = p.toString();
  try { history.replaceState(null,'',url); }
  catch { location.hash = url.hash; }
  copy(url.href,'Link copied');
};
$('copy').onclick = () => copy(native.output,'Serialization copied');
$('clear').onclick = () => {source.value = ''; source.focus(); edit();};
$('use').onclick = () => {
  source.focus();
  source.select();
  if (!document.execCommand('insertText',false,native.output)) {source.value = native.output; edit();}
};
function edit() { $('example').value = ''; update(); }
source.oninput = $('property').oninput = $('mode').onchange = edit;
source.onscroll = synchronize;
// Scrollbars can reduce the textarea's visible area.
new ResizeObserver(() => {
  $('paint').style.width = source.clientWidth + 'px';
  $('paint').style.height = $('numbers').style.height = source.clientHeight + 'px';
  synchronize();
}).observe(source);
source.onselect = source.onkeyup = source.onclick = source.onfocus = caret;
$('tokens').onclick = () => {componentView = false; syntaxView();};
$('components').onclick = () => {componentView = true; syntaxView();};
$('spaces').onchange = syntaxView;
$('first').onclick = () => {resolvedView = false; browserView();};
$('second').onclick = () => {resolvedView = true; browserView();};
$('guide').onclick = () => $('help').showModal();
$('close').onclick = () => $('help').close();
$('pause').onclick = () => {
  frame.style.visibility = frame.style.visibility === 'hidden' ? '' : 'hidden';
  $('pause').textContent = frame.style.visibility ? 'Show' : 'Hide';
};
examples.forEach(([name],i) => $('example').add(new Option(name,i)));
$('example').onchange = () => loadExample($('example').value);
// The fragment stores the shared CSS and its parsing context.
document.querySelector('.skip').onclick = event => {
  event.preventDefault();
  $('main').focus();
};
window.onhashchange = restore;
frame.onload = () => {
  if (!frame.contentDocument?.querySelector('#sample')) return;
  ready = true;
  restore();
};
frame.srcdoc = sampleDocument;
new ResizeObserver(() => { if (ready && parsed) inspect(); }).observe(frame);
