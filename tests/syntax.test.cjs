const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const code = ['vendor/syntax.js','inspect.js'].map(file =>
  fs.readFileSync(path.join(__dirname,'../site',file),'utf8')).join('\n');
const {syntax} = vm.runInNewContext(code + '\nInspector');

test('Escapes preserve raw spelling and expose their decoded value',() => {
  const css = String.raw`\63 olor: red;`;
  const {rows} = syntax(css);
  assert.equal(rows[0].raw,'\\63 olor');
  assert.equal(rows[0].data.value,'color');
  assert.equal(rows[0].end,8);
});

test('UTF-16 offsets select original source, including astral symbols',() => {
  const css = '🎨 { --x: calc((2 + 3)*1px); }';
  const {rows,components} = syntax(css);
  assert.equal(rows[0].end,2);
  for (const r of [...rows,...components]) assert.equal(css.slice(r.start,r.end),r.raw);
  assert.equal(components.find(r => r.type === 'function').raw,'calc((2 + 3)*1px)');
});

test('Only top-level semicolons separate candidates',() => {
  const css = '--x: "foo;bar"; --y: fn(a;b); /* ; */ color: red;';
  const {candidates} = syntax(css);
  assert.equal(candidates.length,3);
  assert.equal(candidates.at(-1).raw,'color: red');
});

test('Unexpected EOF still yields a partial component and diagnostic',() => {
  const {components,errors} = syntax('rgb(20');
  assert.equal(components[0].raw,'rgb(20');
  assert.ok(errors.length);
});
