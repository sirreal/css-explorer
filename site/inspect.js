'use strict';

const Inspector = (() => {
  function syntax(css) {
    const errors = [];
    const options = { onParseError: e => errors.push({ start: e.sourceStart, message: e.message }) };
    const tokens = CSSTools.tokenize({ css }, options);
    const values = CSSTools.parseListOfComponentValues(tokens, options);
    const rows = tokens.slice(0, -1).map(([type, raw, start, last, data]) =>
      ({ type: type.replace(/-token$/, ''), raw, start, end: last + 1, data }));
    const components = [];
    function visit(nodes, depth) {
      for (const node of nodes) {
        const [start, last] = CSSTools.sourceIndices(node);
        const end = last + 1;
        const raw = css.slice(start, Math.min(end, start + 160));
        const token = node.type === 'token' ? node.value : node.name;
        const type = node.type === 'token' ? token[0].replace(/-token$/, '') : node.type;
        components.push({type, raw, start, end, data: token?.[4], depth});
        if (node.name || node.startToken) visit(node.value, depth + 1);
      }
    }
    visit(values, 0);

    // A semicolon inside a component value does not separate declarations.
    const candidates = [];
    let begin = 0;
    function add(stop) {
      const nodes = values.slice(begin, stop).filter(n => n.type !== 'comment' && n.type !== 'whitespace');
      if (!nodes.length) return;
      const start = CSSTools.sourceIndices(nodes[0])[0];
      const end = CSSTools.sourceIndices(nodes.at(-1))[1] + 1;
      candidates.push({start, end, raw: css.slice(start, end)});
    }
    values.forEach((node, i) => {
      if (node.type === 'token' && node.value[0] === 'semicolon-token') {
        add(i);
        begin = i + 1;
      }
    });
    add(values.length);
    return { rows, components, candidates, errors };
  }

  function reset(doc) {
    // insertRule() mutates the sheet without changing the style element's text.
    const previous = doc.querySelector('#rules');
    previous.replaceWith(previous.cloneNode(false));
    doc.querySelector('#sample').removeAttribute('style');
  }

  function inspect(doc, mode, input, property) {
    reset(doc);
    const sample = doc.querySelector('#sample');
    const sheet = doc.querySelector('#rules');
    const style = sample.style;
    let output = '', message = '', error = '', typed = '';
    const rules = [];
    const properties = new Map();
    function register(decl) {
      for (const name of decl) {
        const priority = decl.getPropertyPriority(name);
        const value = decl.getPropertyValue(name) + (priority ? ' !' + priority : '');
        properties.set(name, value);
      }
    }
    function walk(list, depth) {
      for (const rule of list) {
        rules.push({ type: rule.constructor.name, css: rule.cssText, depth });
        if (rule.style) register(rule.style);
        if (rule.cssRules) walk(rule.cssRules, depth + 1);
      }
    }
    try {
      if (mode === 'attribute') {
        sample.setAttribute('style', input);
        output = style.cssText;
        register(style);
      } else if (mode === 'value') {
        style.setProperty(property, input);
        output = style.getPropertyValue(property);
        message = 'CSS.supports() → ' + CSS.supports(property, input);
        register(style);
        if (property) properties.set(property, output);
        try {
          typed = sample.attributeStyleMap?.get(property)?.constructor.name || '';
        } catch { /* Typed OM supports a subset of names. */ }
      } else if (mode === 'selector') {
        const matches = sample.matches(input);
        message = 'sample.matches() → ' + matches;
        sheet.sheet.insertRule(input + ' {}');
        output = sheet.sheet.cssRules[0].selectorText;
        walk(sheet.sheet.cssRules, 0);
      } else {
        if (mode === 'rule') sheet.sheet.insertRule(input);
        else sheet.textContent = input;
        walk(sheet.sheet.cssRules, 0);
        output = [...sheet.sheet.cssRules].map(r => r.cssText).join('\n');
      }
    } catch (e) {
      error = e.name + ' · ' + e.message;
    }
    const computed = doc.defaultView.getComputedStyle(sample);
    const resolved = [...properties].map(([name, value]) =>
      ({ name, value, computed: computed.getPropertyValue(name) }));
    return {output, rules, resolved, error, message, typed};
  }

  function probe(doc, candidates) {
    const probe = doc.createElement('div');
    return candidates.map(candidate => {
      probe.setAttribute('style', candidate.raw);
      return { ...candidate, output: probe.style.cssText, names: [...probe.style] };
    });
  }

  return { syntax, inspect, probe, reset };
})();
