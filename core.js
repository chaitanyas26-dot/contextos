const STOP = new Set("a an the and or of to in on for with is are was were be been it its this that these those as at by from if then so but do does did can could should would will you your we our they their i me my he she his her not no".split(" "));
const CONSTRAINT = /\b(must|never|only|cannot|can't|within|at least|at most|minimum|maximum|required|requires|unless|except|expire|expires|capped|waived|do not|do not count|may not|switched on)\b/i;

function countTokens(text) {
  // Approximate GPT-style count: words and punctuation are pieces, long words split every ~5 chars.
  const parts = text.match(/[A-Za-z]+|\d+|[^\sA-Za-z\d]/g) || [];
  let n = 0;
  for (const p of parts) n += /^[A-Za-z]+$/.test(p) ? Math.max(1, Math.ceil(p.length / 5)) : (/^\d+$/.test(p) ? Math.ceil(p.length / 3) : 1);
  return n;
}
function stem(w) { return w.replace(/(ations?|ation|ating|ate|ated|ing|ed|es|s|ly)$/, ''); }
function words(s) { return (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w)).map(stem); }
function splitSentences(text) {
  // Lookbehind-free split: mark sentence ends, then split (regex lookbehind breaks Safari < 16.4).
  return text.replace(/([.!?])\s+/g, "$1\n").split(/\n+/).map(s => s.trim()).filter(Boolean)
    .map((t, i) => ({ id: "S" + (i + 1), text: t, tokens: countTokens(t), constraint: CONSTRAINT.test(t) }));
}
function relevance(sents, question) {
  const q = new Set(words(question));
  const df = {}; sents.forEach(s => new Set(words(s.text)).forEach(w => df[w] = (df[w] || 0) + 1));
  const N = sents.length;
  sents.forEach(s => {
    const ws = words(s.text); let sc = 0;
    new Set(ws).forEach(w => { if (q.has(w) && (df[w] || 0) < 0.3 * N) sc += Math.log(1 + (N - (df[w] || 0) + 0.5) / ((df[w] || 0) + 0.5)); });
    s.rel = ws.length ? sc / Math.sqrt(ws.length) : 0;
  });
  return sents;
}
function render(sel, pointers) { return sel.map(s => (pointers ? "[" + s.id + "] " : "") + s.text).join("\n"); }
function pickToBudget(order, budget) {
  const chosen = []; let used = 0;
  for (const s of order) if (used + s.tokens <= budget) { chosen.push(s); used += s.tokens; }
  return chosen.sort((a, b) => parseInt(a.id.slice(1)) - parseInt(b.id.slice(1)));
}
function jaccard(a, b) { const A = new Set(words(a)), B = new Set(words(b)); let i = 0; A.forEach(w => B.has(w) && i++); return i / (A.size + B.size - i || 1); }

function strategies(text, question, budgetPct) {
  const sents = relevance(splitSentences(text), question);
  const total = sents.reduce((a, s) => a + s.tokens, 0);
  const budget = Math.floor(total * budgetPct / 100);
  const out = {};
  out.full = { label: "Full context", text: render(sents, false), kept: sents };
  // truncation: first sentences that fit
  out.truncation = { label: "Truncation", kept: pickToBudget(sents.slice(), budget) };
  // retrieval: highest relevance only
  out.retrieval = { label: "Retrieval (top relevance)", kept: pickToBudget(sents.slice().sort((a, b) => b.rel - a.rel), budget) };
  // compression: drop stopwords everywhere, then truncate to budget
  const squeezed = sents.map(s => ({ ...s, text: s.text.split(/\s+/).filter(w => !STOP.has(w.toLowerCase().replace(/\W/g, ""))).join(" ") }));
  squeezed.forEach(s => s.tokens = countTokens(s.text));
  out.compression = { label: "Compression (strip filler words)", kept: pickToBudget(squeezed, budget) };
  // ContextOS: pin constraints, drop near-duplicates, fill by relevance, keep evidence pointers
  const seen = []; const pinned = [];
  sents.filter(s => s.constraint).sort((a, b) => b.rel - a.rel).forEach(s => {
    if (!seen.some(t => jaccard(t.text, s.text) > 0.8)) { seen.push(s); pinned.push(s); }
  });
  let used = 0; const keep = [];
  // constraints relevant to the question first, then other constraints, then non-constraint relevance
  const rest = sents.filter(s => !pinned.includes(s) && !seen.some(t => jaccard(t.text, s.text) > 0.8)).sort((a, b) => b.rel - a.rel);
  const order = pinned.filter(s => s.rel > 0).concat(rest.filter(s => s.rel > 0), pinned.filter(s => s.rel === 0));
  for (const s of order) { const cost = s.tokens + 4; if (used + cost <= budget) { keep.push(s); used += cost; } }
  out.contextos = { label: "ContextOS", kept: keep.sort((a, b) => parseInt(a.id.slice(1)) - parseInt(b.id.slice(1))), pointers: true };
  for (const k of Object.keys(out)) {
    const o = out[k]; if (!o.text) o.text = render(o.kept, o.pointers);
    o.tokens = countTokens(o.text);
    const lower = o.text.toLowerCase();
    o.constraintsKept = sents.filter(s => s.constraint && (o.kept.some(x => x.id === s.id))).length;
  }
  return { out, sents, total, budget, constraintTotal: sents.filter(s => s.constraint).length };
}
function score(text, mustKeep) {
  const m = mustKeep.map(s => s.trim().toLowerCase()).filter(Boolean);
  const t = text.toLowerCase(); const hit = m.filter(x => t.includes(x));
  return { hit: hit.length, total: m.length, missed: m.filter(x => !t.includes(x)) };
}
if (typeof module !== "undefined") module.exports = { countTokens, strategies, score };
