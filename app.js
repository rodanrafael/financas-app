/* Controle Financeiro — lê e grava os arquivos JSON de cada mês no repositório privado de dados (GitHub API).
   Nada de dado fica neste repositório: só o código. O token fica salvo apenas neste navegador. */
'use strict';

const CARDS = ['NUBANK PF', 'NUBANK PJ', 'BRADESCO'];
const QUEM = ['RAFAEL', 'BIA', 'DIVIDIDO', 'ELDER', 'HELYS'];
const TIPOS = ['COMPRA', 'ASSINATURA'];
const TIPO_NOME = { COMPRA: 'Compra', ASSINATURA: 'Assinatura' };
// Nomes abreviados que viram o nome completo ao salvar.
const APELIDOS = [[/^AT(ACADO)?\.?\s*(D[OE]S?\s+)?PRES(ENTES?)?\.?$/i, 'ATACADO DOS PRESENTES']];
const nomeCompleto = s => { const t = (s || '').trim(); for (const [re, nome] of APELIDOS) if (re.test(t)) return nome; return t; };
const CONTAS = ['PF', 'PJ'];
const DATA_RESET = '2026-12-01'; // compras a partir desta data contam nos limites
const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const LS = 'financas.cfg';

let cfg = loadCfg();
let months = {};          // key -> {data, sha, dirty}
let view = 'painel';
const filters = {};       // `${key}|${card}` -> {quem, tipo, q}
const LS_ORDEM = 'financas.ordem';
let ordem = (() => { try { return JSON.parse(localStorage.getItem(LS_ORDEM)) || {}; } catch (e) { return {}; } })(); // card -> {col, dir}
function setOrdem(card, col) {
  const o = ordem[card];
  ordem[card] = !o || o.col !== col ? { col, dir: 1 } : o.dir === 1 ? { col, dir: -1 } : null;
  try { localStorage.setItem(LS_ORDEM, JSON.stringify(ordem)); } catch (e) {}
  render();
}

// ---------- utilidades ----------
function loadCfg() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
function saveCfg(c) { try { localStorage.setItem(LS, JSON.stringify(c)); } catch (e) {} }
const fmt = v => (v == null || isNaN(v)) ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sg = v => (v < 0 ? '−' : '') + fmt(Math.abs(v));
const r2 = v => Math.round(v * 100) / 100;
function parseNum(s) {
  if (s == null) return null;
  s = String(s).trim().replace(/\s|R\$/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? null : r2(n);
}
const numIn = v => (v == null ? '' : Number(v).toFixed(2).replace('.', ','));
const uid = () => Math.random().toString(16).slice(2, 12);
const CARD_NOME = { 'NUBANK PF': 'Nubank PF', 'NUBANK PJ': 'Nubank PJ', 'BRADESCO': 'Bradesco' };
const PESSOAS = [['BIA', 'Bia'], ['ELDER', 'Elder'], ['HELYS', 'Helys']];
function addMonths(k, d) { let [y, m] = k.split('-').map(Number); m += d; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; }
function parseParc(s) { const m = /(\d+)\s*\/\s*(\d+)/.exec(s || ''); return m ? { k: +m[1], n: +m[2] } : null; }
const normDesc = s => (s || '').trim().toUpperCase();
// datas: guardadas como AAAA-MM-DD, mostradas como dd/mm/aa
const isoToBR = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : (s || ''); };
function brToIso(s) {
  s = (s || '').trim(); if (!s) return '';
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s); if (!m) return null;
  const d = +m[1], mo = +m[2], y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  if (y < 2020 || y > 2099 || mo < 1 || mo > 12 || d < 1 || d > new Date(y, mo, 0).getDate()) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function maskDate(e) {
  if (e.inputType && e.inputType.startsWith('delete')) return;
  let v = e.target.value.replace(/\D/g, '').slice(0, 6);
  if (v.length > 4) v = v.slice(0, 2) + '/' + v.slice(2, 4) + '/' + v.slice(4); else if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2);
  e.target.value = v;
}
function cellDate(value, onSet) {
  return h('input', { class: 'date', inputmode: 'numeric', placeholder: 'dd/mm/aa', maxlength: '8', value: isoToBR(value), oninput: maskDate,
    onchange: e => { const iso = brToIso(e.target.value); if (iso === null) { e.target.classList.add('bad'); return toast('Data inválida. Use dd/mm/aa, por exemplo 05/12/26.', true); } onSet(iso); } });
}
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
function toast(msg, err) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = err ? 'err' : ''; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), err ? 9000 : 3500);
}
function b64enc(str) {
  const bytes = new TextEncoder().encode(str); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64dec(b64) {
  const bin = atob(b64.replace(/\n/g, '')); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// ---------- GitHub ----------
async function gh(path, opts = {}) {
  const res = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) },
    cache: 'no-store'
  });
  if (!res.ok) { const e = new Error(`GitHub ${res.status}`); e.status = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}
async function loadAll() {
  const list = await gh('/contents/meses');
  const files = list.filter(f => /^\d{4}-\d{2}\.json$/.test(f.name));
  const out = {};
  await Promise.all(files.map(async f => {
    const j = await gh(`/contents/meses/${f.name}`);
    out[f.name.slice(0, 7)] = { data: JSON.parse(b64dec(j.content)), sha: j.sha, dirty: false };
  }));
  months = out;
  normalize();
}
// Liga as parcelas de uma mesma compra entre os meses (campo "grupo") e passa os acertos para o formato por cartão.
function normalize() {
  for (const k of keys()) {
    const d = months[k].data, ap = d.acertos_pagos || {}, nap = {};
    for (const [p] of PESSOAS) for (const c of CARDS) { const kk = `${p}|${c}`; nap[kk] = kk in ap ? !!ap[kk] : !!ap[p]; }
    d.acertos_pagos = nap;
    d.receber = d.receber || [];
    d.faturas_pagas = d.faturas_pagas || {};
    for (const c of CARDS) { const seen = {}; for (const it of d.faturas[c] || []) {
      const pp = parseParc(it.parcela);
      if (it.tipo !== 'ASSINATURA') it.tipo = 'COMPRA';
      it.descricao = nomeCompleto(it.descricao);
      if (pp && !it.grupo) it.grupo = ['g', c, addMonths(k, -(pp.k - 1)), normDesc(it.descricao), it.valor, it.quem, pp.n].join('|');
      // Assinaturas antigas sem grupo: liga a mesma assinatura (cartão + descrição + quem) entre os meses.
      if (!pp && it.tipo === 'ASSINATURA' && !it.grupo) { const b = ['a', c, normDesc(it.descricao), it.quem].join('|'); seen[b] = (seen[b] || 0) + 1; it.grupo = b + '|' + seen[b]; }
    } }
  }
}
async function saveMonth(key) {
  const m = months[key];
  const body = { message: `Atualiza ${key} (via site)`, content: b64enc(JSON.stringify(m.data, null, 1) + '\n') };
  if (m.sha) body.sha = m.sha;
  const j = await gh(`/contents/meses/${key}.json`, { method: 'PUT', body: JSON.stringify(body) });
  m.sha = j.content.sha; m.dirty = false;
}

// ---------- cálculo ----------
const keys = () => Object.keys(months).sort();
function shares(it) {
  const v = it.valor || 0, q = it.quem;
  return { minha: q === 'RAFAEL' ? v : q === 'DIVIDIDO' ? v / 2 : 0, bia: q === 'BIA' ? v : q === 'DIVIDIDO' ? v / 2 : 0, outros: q === 'ELDER' || q === 'HELYS' ? v : 0 };
}
const isNova = it => it.data && it.data >= DATA_RESET && it.tipo !== 'ASSINATURA';
function status(teto, usado) {
  if (teto == null) return { t: '—', c: '' };
  if (usado > teto + 0.004) return { t: 'PASSOU', c: 'bad' };
  if (teto > 0 && usado >= 0.8 * teto) return { t: 'ATENÇÃO', c: 'att' };
  return { t: 'OK', c: 'ok' };
}
function computeAll() {
  const res = {}; let prev = null;
  for (const k of keys()) {
    const d = months[k].data, R = { cards: {} };
    const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
    R.entradas = sum(d.entradas, x => x.valor);
    R.receber = sum(d.receber || [], x => x.valor); // valores que alguém me paga fora das faturas (ex.: parte da Bia no empréstimo)
    R.pj = sum(d.contas.filter(x => x.conta === 'PJ'), x => x.valor);
    R.pf = sum(d.contas.filter(x => x.conta === 'PF'), x => x.valor);
    R.bia = 0; R.elder = 0; R.helys = 0; R.fatMinha = 0; R.dev = { BIA: {}, ELDER: {}, HELYS: {} };
    for (const c of CARDS) {
      const it = d.faturas[c] || [];
      const C = { total: sum(it, x => x.valor), minha: sum(it, x => shares(x).minha), bia: sum(it, x => shares(x).bia), outros: sum(it, x => shares(x).outros), novas: sum(it.filter(isNova), x => shares(x).minha) };
      R.cards[c] = C; R.fatMinha += C.minha; R.bia += C.bia;
      R.dev.BIA[c] = C.bia; R.dev.ELDER[c] = sum(it.filter(x => x.quem === 'ELDER'), x => x.valor); R.dev.HELYS[c] = sum(it.filter(x => x.quem === 'HELYS'), x => x.valor);
      R.elder += R.dev.ELDER[c]; R.helys += R.dev.HELYS[c];
    }
    for (const x of d.receber || []) { if (x.pessoa === 'BIA') R.bia += x.valor || 0; else if (x.pessoa === 'ELDER') R.elder += x.valor || 0; else if (x.pessoa === 'HELYS') R.helys += x.valor || 0; }
    const t = d.tetos || {};
    R.debUsado = sum(d.debito, x => x.valor);
    R.debCons = Math.max(t.debito || 0, R.debUsado);
    // Limite único de compras novas para Nubank PF + Bradesco (tetos.cartoes). Sem ele, vale o limite antigo só do Bradesco.
    R.novasCartoes = R.cards['NUBANK PF'].novas + R.cards['BRADESCO'].novas;
    R.temCartoes = t.cartoes != null;
    R.espacoBrad = R.temCartoes ? Math.max(0, t.cartoes - R.novasCartoes) : t.bradesco == null ? 0 : Math.max(0, t.bradesco - R.cards['BRADESCO'].novas);
    R.guardar = d.guardar || 0;
    R.sobra = R.entradas + R.receber - R.pj - R.pf - R.fatMinha - R.espacoBrad - R.debCons - R.guardar;
    R.saldoIni = d.saldo_inicial != null ? d.saldo_inicial : (prev ? prev.saldoFim : 0);
    R.saldoFim = R.saldoIni + R.sobra;
    R.resIni = d.reserva_inicial != null ? d.reserva_inicial : (prev ? prev.resFim : 0);
    R.resFim = R.resIni + R.guardar;
    R.lim = {
      debito: [t.debito, R.debUsado], cartoes: [t.cartoes, R.novasCartoes], bradesco: [t.bradesco, R.cards['BRADESCO'].novas],
      pf: [t.pf, R.cards['NUBANK PF'].novas], pj: [t.pj, R.cards['NUBANK PJ'].novas]
    };
    res[k] = R; prev = R;
  }
  return res;
}

// ---------- edição ----------
function markDirty(key) { months[key].dirty = true; updateSavebar(); }
function updateSavebar() {
  const n = keys().filter(k => months[k].dirty).length;
  document.getElementById('savebar').hidden = n === 0;
  document.getElementById('saveMsg').textContent = n === 1 ? 'Alterações não salvas em 1 mês' : `Alterações não salvas em ${n} meses`;
}
function setField(key, obj, field, value) { obj[field] = value; markDirty(key); render(); }
function cellText(key, obj, field, attrs = {}) {
  return h('input', { value: obj[field] ?? '', ...attrs, onchange: e => setField(key, obj, field, e.target.value.trim()) });
}
function cellNum(key, obj, field) {
  return h('input', { class: 'num', inputmode: 'decimal', value: numIn(obj[field]), onchange: e => setField(key, obj, field, parseNum(e.target.value)) });
}
function cellSel(key, obj, field, opts) {
  return h('select', { onchange: e => setField(key, obj, field, e.target.value) },
    h('option', { value: '' }, '—'), opts.map(o => h('option', { value: o, selected: obj[field] === o ? 'selected' : null }, o)));
}
function groupRows(gid) {
  const out = [];
  for (const k of keys()) for (const c of CARDS) { const arr = months[k].data.faturas[c] || []; for (const it of arr) if (it.grupo === gid) out.push({ k, c, it, arr }); }
  return out;
}
const SYNC = ['data', 'descricao', 'valor', 'quem', 'tipo'];
const isAssG = g => typeof g === 'string' && g.startsWith('a');
function cardOf(key, it) { return CARDS.find(c => (months[key].data.faturas[c] || []).includes(it)); }
// Coloca uma assinatura nova nos meses seguintes que já existem.
function espalharAssinatura(key, card, it) {
  it.grupo = 'a' + uid(); it.parcela = '';
  for (const mk of keys().filter(k => k > key)) {
    const arr = months[mk].data.faturas[card] || (months[mk].data.faturas[card] = []);
    arr.push({ id: uid(), data: '', descricao: it.descricao, parcela: '', valor: it.valor, quem: it.quem, tipo: 'ASSINATURA', grupo: it.grupo });
    markDirty(mk);
  }
}
function tirarAssinaturaDepois(key, it) {
  let n = 0;
  for (const g of groupRows(it.grupo)) if (g.k > key) { g.arr.splice(g.arr.indexOf(g.it), 1); markDirty(g.k); n++; }
  return n;
}
// Parcelas: alterar data, descrição, valor, quem ou tipo muda a compra em todos os meses.
// Assinaturas: alterar descrição, valor ou quem muda este mês e os seguintes (os anteriores ficam como foram cobrados).
function setItem(key, it, field, value) {
  if (field === 'descricao') value = nomeCompleto(value);
  if (it.grupo && isAssG(it.grupo) && SYNC.includes(field)) {
    if (field === 'tipo' && value !== 'ASSINATURA') { const n = tirarAssinaturaDepois(key, it); delete it.grupo; it.tipo = value; if (n) toast(`Deixou de ser assinatura: removida dos ${n} meses seguintes.`); }
    else if (field === 'data') it.data = value;
    else { let n = 0; for (const g of groupRows(it.grupo)) if (g.k >= key) { g.it[field] = value; markDirty(g.k); n++; } if (n > 1 && field !== 'tipo') toast(`Assinatura atualizada neste mês e nos ${n - 1} seguintes.`); }
    markDirty(key);
  } else if (it.grupo && SYNC.includes(field)) { for (const g of groupRows(it.grupo)) { g.it[field] = value; markDirty(g.k); } }
  else {
    it[field] = value; markDirty(key);
    if (field === 'tipo' && value === 'ASSINATURA' && !parseParc(it.parcela)) { const c = cardOf(key, it); if (c) { espalharAssinatura(key, c, it); const n = keys().filter(k => k > key).length; if (n) toast(`Assinatura copiada para os ${n} meses seguintes.`); } }
  }
  render();
}
// Define em quantas vezes é a compra (n) e qual parcela cai neste mês (k); cria/ajusta/remove as parcelas nos outros meses.
function setParcelas(key, card, it, n, k) {
  if (isAssG(it.grupo)) {
    if (n <= 1) return render();               // assinatura já é mensal
    tirarAssinaturaDepois(key, it); delete it.grupo;  // vira compra parcelada: sai dos meses seguintes
  }
  const cur = parseParc(it.parcela);
  if (!k) k = cur && cur.k <= n ? cur.k : 1;
  k = Math.min(k, n);
  const old = it.grupo ? groupRows(it.grupo) : [];
  const drop = g => { g.arr.splice(g.arr.indexOf(g.it), 1); markDirty(g.k); };
  if (n <= 1) {
    old.filter(g => g.it !== it).forEach(drop);
    it.parcela = ''; delete it.grupo;
    if (it.tipo === 'ASSINATURA') espalharAssinatura(key, card, it);
    markDirty(key); return render();
  }
  const gid = it.grupo || 'g' + uid();
  it.grupo = gid; it.parcela = `${k}/${n}`;
  const first = addMonths(key, -(k - 1)), last = addMonths(first, n - 1);
  old.filter(g => g.it !== it && (g.k < first || g.k > last || g.k === key || g.c !== card)).forEach(drop);
  for (let i = 1; i <= n; i++) {
    const mk = addMonths(first, i - 1);
    if (mk === key || !months[mk]) continue;
    const arr = months[mk].data.faturas[card] || (months[mk].data.faturas[card] = []);
    let row = arr.find(x => x.grupo === gid);
    if (!row) { row = { id: uid() }; arr.push(row); }
    Object.assign(row, { data: it.data, descricao: it.descricao, valor: it.valor, quem: it.quem, tipo: it.tipo, grupo: gid, parcela: `${i}/${n}` });
    markDirty(mk);
  }
  markDirty(key); render();
}
function cellParcela(key, card, it) {
  const pp = parseParc(it.parcela), n = pp ? pp.n : 1, k = pp ? pp.k : 1;
  const nums = m => Array.from({ length: m }, (_, i) => i + 1);
  const selN = h('select', { 'aria-label': 'Em quantas vezes', title: 'Em quantas vezes', onchange: e => setParcelas(key, card, it, +e.target.value, null) },
    nums(24).map(i => h('option', { value: i, selected: i === n ? 'selected' : null }, i === 1 ? (it.tipo === 'ASSINATURA' ? 'Mensal' : 'À vista') : i + 'x')));
  if (n <= 1) return selN;
  const selK = h('select', { 'aria-label': 'Parcela deste mês', title: 'Parcela que cai neste mês', onchange: e => setParcelas(key, card, it, n, +e.target.value) },
    nums(n).map(i => h('option', { value: i, selected: i === k ? 'selected' : null }, `${i}/${n}`)));
  return h('div', { class: 'parc' }, selN, selK);
}
function delItemBtn(key, arr, it) {
  const ass = isAssG(it.grupo);
  return h('button', { class: 'x', type: 'button', title: ass ? 'Cancelar assinatura (este mês e os seguintes)' : it.grupo ? 'Apagar compra (todas as parcelas)' : 'Apagar linha', 'aria-label': 'Apagar', onclick: () => {
    if (ass) { const n = tirarAssinaturaDepois(key, it); arr.splice(arr.indexOf(it), 1); markDirty(key); toast(n ? `Assinatura removida deste mês e dos ${n} seguintes.` : 'Assinatura removida deste mês.'); }
    else if (it.grupo) { const gs = groupRows(it.grupo); gs.forEach(g => { g.arr.splice(g.arr.indexOf(g.it), 1); markDirty(g.k); }); if (gs.length > 1) toast(`Compra apagada em ${gs.length} meses.`); }
    else { arr.splice(arr.indexOf(it), 1); markDirty(key); }
    render();
  } }, '✕');
}
function delBtn(key, arr, it) {
  return h('button', { class: 'x', type: 'button', title: 'Apagar linha', 'aria-label': 'Apagar linha', onclick: () => { arr.splice(arr.indexOf(it), 1); markDirty(key); render(); } }, '✕');
}

// ---------- telas ----------
function render() {
  renderNav();
  const app = document.getElementById('app'); app.replaceChildren();
  if (!cfg.token || view === 'config') return app.append(viewConfig());
  if (!keys().length) return app.append(h('p', { class: 'pad muted' }, 'Nenhum mês encontrado no repositório de dados.'));
  const R = computeAll();
  app.append(view === 'painel' || !months[view] ? viewPainel(R) : viewMes(view, R));
}
function renderNav() {
  const nav = document.getElementById('nav'); nav.replaceChildren();
  if (!cfg.token) return;
  const b = (k, label) => h('button', { type: 'button', class: view === k ? 'on' : '', onclick: () => { view = k; render(); window.scrollTo(0, 0); } }, label);
  nav.append(b('painel', 'Painel'), ...keys().map(k => b(k, months[k].data.titulo.replace(/ 20(\d\d)$/, ' $1').slice(0, 3) + ' ' + k.slice(2, 4))));
}

function viewPainel(R) {
  const ks = keys();
  const row = (label, f, cls) => h('tr', { class: cls || '' }, h('td', {}, label), ks.map(k => { const v = f(R[k], k); return h('td', { class: typeof v === 'number' && v < 0 ? 'neg' : '' }, typeof v === 'number' ? sg(v) : v); }));
  const st = (lim) => k => { const [t, u] = R[k].lim[lim]; const s = status(t, u); return h('span', { class: 'status ' + s.c }, s.t); };
  const sep = () => h('tr', { class: 'sep' }, h('td', { colspan: ks.length + 1 }));
  return h('div', {},
    h('div', { class: 'sechead' }, h('h1', {}, 'Painel'), h('button', { type: 'button', class: 'ghost', onclick: criarProximoMes }, 'Criar próximo mês')),
    h('p', { class: 'muted' }, 'Tudo aqui é calculado a partir dos meses. Clique no nome do mês acima para lançar ou editar.'),
    h('div', { class: 'tw', style: 'margin-top:14px' }, h('table', { class: 'painel' },
      h('thead', {}, h('tr', {}, h('th', {}, ''), ks.map(k => h('th', {}, months[k].data.titulo)))),
      h('tbody', {},
        row('Saldo inicial', r => r.saldoIni), row('(+) Entradas', r => r.entradas), row('(+) A receber (empréstimo e outros)', r => r.receber), row('(−) Contas da PJ', r => r.pj), row('(−) Contas da PF', r => r.pf),
        row('(−) Faturas · minha parte', r => r.fatMinha), row('(−) Espaço p/ compras novas (PF + Bradesco)', r => r.espacoBrad), row('(−) Débito pessoal', r => r.debCons),
        row('(−) Guardar na reserva', r => r.guardar), row('(=) Sobra do mês', r => r.sobra, 'strong'), row('(=) Saldo final (folga)', r => r.saldoFim, 'strong'), sep(),
        row('Reserva no fim do mês', r => r.resFim, 'strong'), sep(),
        CARDS.map(c => row(`Fatura ${c} · minha parte`, r => r.cards[c].minha)), sep(),
        row('Bia me deve (faturas + empréstimo)', r => r.bia), row('Elder me deve', r => r.elder), sep(),
        h('tr', {}, h('td', {}, 'Limite débito pessoal'), ks.map(k => h('td', {}, st('debito')(k)))),
        h('tr', {}, h('td', {}, 'Compras novas PF + Bradesco · usado'), ks.map(k => h('td', {}, R[k].temCartoes ? fmt(R[k].novasCartoes) : '—'))),
        h('tr', {}, h('td', {}, 'Compras novas PF + Bradesco · resta'), ks.map(k => { const [t, u] = R[k].lim.cartoes; return h('td', { class: t != null && t - u < 0 ? 'neg' : '' }, t == null ? '—' : sg(t - u)); })),
        h('tr', {}, h('td', {}, 'Limite PF + Bradesco (compras novas)'), ks.map(k => h('td', {}, R[k].temCartoes ? st('cartoes')(k) : '—')))
      ))));
}

function viewMes(key, Rall) {
  const d = months[key].data, R = Rall[key];
  const kv = (k, v, strong) => [h('div', { class: 'k' + (strong ? ' strong' : '') }, k), h('div', { class: 'v' + (strong ? ' strong gold' : '') + (typeof v === 'number' && v < 0 ? ' neg' : '') }, typeof v === 'number' ? sg(v) : v)];
  const inNum = (obj, f, ph) => h('input', { class: 'num', inputmode: 'decimal', value: numIn(obj[f]), placeholder: ph || 'auto', onchange: e => setField(key, obj, f, parseNum(e.target.value)) });

  const resumo = h('div', { class: 'card' }, h('h3', {}, 'Resumo do mês'), h('div', { class: 'kv' },
    h('div', { class: 'k' }, 'Saldo inicial (PF + PJ, sem reserva)'), h('div', {}, d.saldo_inicial != null ? inNum(d, 'saldo_inicial') : h('span', { class: 'v' }, sg(R.saldoIni))),
    kv('(+) Entradas', R.entradas), kv('(+) A receber (empréstimo e outros)', R.receber), kv('(−) Contas da PJ', R.pj), kv('(−) Contas da PF', R.pf), kv('(−) Faturas · minha parte', R.fatMinha),
    kv('(−) Espaço p/ compras novas (PF + Bradesco)', R.espacoBrad), kv('(−) Débito pessoal (orçado ou gasto, o maior)', R.debCons),
    h('div', { class: 'k' }, '(−) Guardar na reserva'), h('div', {}, inNum(d, 'guardar')),
    kv('(=) Sobra do mês', R.sobra, true), kv('(=) Saldo final (folga)', R.saldoFim, true),
    h('div', { class: 'k' }, 'Reserva · início'), h('div', {}, d.reserva_inicial != null ? inNum(d, 'reserva_inicial') : h('span', { class: 'v' }, sg(R.resIni))),
    kv('Reserva · fim', R.resFim, true)));

  const pagos = d.acertos_pagos || (d.acertos_pagos = {});
  const acerto = (nome, k, v) => [h('div', { class: 'k' }, h('label', {}, h('input', { type: 'checkbox', style: 'width:auto;margin-right:6px', checked: pagos[k], onchange: e => setField(key, pagos, k, e.target.checked) }), nome, pagos[k] ? ' · pago' : '')), h('div', { class: 'v' + (pagos[k] ? ' muted' : '') }, sg(v))];
  const acRows = []; let acTotal = 0, acFalta = 0;
  for (const [p, nome] of PESSOAS) for (const c of CARDS) {
    const v = R.dev[p][c]; if (v < 0.005) continue;
    const kk = `${p}|${c}`; acTotal += v; if (!pagos[kk]) acFalta += v;
    acRows.push(...acerto(`${nome} · fatura ${CARD_NOME[c]}`, kk, v));
  }
  const PNOME = Object.fromEntries(PESSOAS);
  for (const x of d.receber || []) {
    const v = x.valor || 0; if (v < 0.005) continue;
    acTotal += v; if (!x.recebido) acFalta += v;
    acRows.push(h('div', { class: 'k' }, h('label', {}, h('input', { type: 'checkbox', style: 'width:auto;margin-right:6px', checked: x.recebido, onchange: e => setField(key, x, 'recebido', e.target.checked) }),
      `${PNOME[x.pessoa] || x.pessoa} · ${(x.descricao || 'a receber').split(' · ')[0]} (conta ${x.conta || 'PF'})`, x.recebido ? ' · pago' : '')), h('div', { class: 'v' + (x.recebido ? ' muted' : '') }, sg(v)));
  }
  const acertos = h('div', { class: 'card' }, h('h3', {}, 'Acertos · quanto me devem'), h('div', { class: 'kv' },
    acRows.length ? acRows : [h('div', { class: 'k' }, 'Ninguém deve nada neste mês.'), h('div', {})],
    kv('Total do mês', acTotal), kv('Falta receber', acFalta, true)),
    h('p', { class: 'muted', style: 'font-size:12px;margin:8px 0 0' }, 'Marque cada linha quando receber o valor.'));

  d.tetos = d.tetos || {};
  const limRow = (label, f, lk) => { const [t, u] = R.lim[lk]; const s = status(t, u); return h('tr', {}, h('td', {}, label), h('td', { style: 'width:110px' }, inNum(d.tetos, f, 'sem limite')), h('td', { class: 'calc' }, fmt(u)), h('td', { class: 'calc' }, t == null ? '—' : sg(t - u)), h('td', {}, h('span', { class: 'status ' + s.c }, s.t))); };
  const limites = h('div', { class: 'card' }, h('h3', {}, 'Limites'), h('table', { style: 'min-width:0' },
    h('thead', {}, h('tr', {}, ['', 'Teto', 'Usado', 'Resta', ''].map(x => h('th', {}, x)))),
    h('tbody', {}, limRow('Débito pessoal', 'debito', 'debito'), R.temCartoes ? limRow('Nubank PF + Bradesco · compras novas', 'cartoes', 'cartoes') : [limRow('Bradesco · compras novas', 'bradesco', 'bradesco'), limRow('Nubank PF · compras novas', 'pf', 'pf')], limRow('Nubank PJ · compras novas', 'pj', 'pj'))),
    h('p', { class: 'muted', style: 'font-size:12px;margin:8px 0 0' }, `Compras novas = sua parte em compras com data a partir de ${DATA_RESET.split('-').reverse().join('/')}, sem assinaturas. Teto vazio = sem limite.`));

  const porCartao = h('div', { class: 'card' }, h('h3', {}, 'Faturas por cartão'), h('table', { style: 'min-width:0' },
    h('thead', {}, h('tr', {}, ['Cartão', 'Total', 'Minha', 'Bia', 'Outros'].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
    h('tbody', {}, CARDS.map(c => { const C = R.cards[c]; return h('tr', {}, h('td', {}, c), [C.total, C.minha, C.bia, C.outros].map(v => h('td', { class: 'calc' }, fmt(v)))); }),
      h('tr', { class: 'tot' }, h('td', { class: 'lbl' }, 'Total'), ['total', 'minha', 'bia', 'outros'].map(f => h('td', { class: 'r' }, fmt(CARDS.reduce((s, c) => s + R.cards[c][f], 0))))))));

  return h('div', {},
    h('div', { class: 'sechead' }, h('h1', {}, d.titulo), h('span', { class: 'muted' }, 'Faturas pagas e contas do mês · cartões fecham dia 7 · salário cai dia 7 na conta PJ')),
    h('div', { class: 'grid' }, resumo, acertos, limites, porCartao),
    secEntradas(key, d), secContas(key, d, R), secReceber(key, d), CARDS.map(c => secCartao(key, d, c)), secDebito(key, d));
}

function addBtn(key, arr, proto, label) {
  return h('button', { type: 'button', class: 'ghost addrow', onclick: () => { arr.push({ id: uid(), ...proto }); markDirty(key); render(); } }, label || '+ Adicionar linha');
}
function secEntradas(key, d) {
  const total = d.entradas.reduce((s, x) => s + (x.valor || 0), 0);
  return h('section', { class: 'sec' }, h('h2', {}, 'Entradas'),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { style: 'width:90px' }, 'Dia'), h('th', {}, 'Descrição'), h('th', { style: 'width:90px' }, 'Conta'), h('th', { class: 'r', style: 'width:140px' }, 'Valor'), h('th', { style: 'width:36px' }, ''))),
      h('tbody', {}, d.entradas.map(it => h('tr', {}, h('td', {}, cellText(key, it, 'dia')), h('td', {}, cellText(key, it, 'descricao')), h('td', {}, cellSel(key, it, 'conta', CONTAS)), h('td', {}, cellNum(key, it, 'valor')), h('td', {}, delBtn(key, d.entradas, it)))),
        h('tr', { class: 'tot' }, h('td', { colspan: 3, class: 'lbl' }, 'Total'), h('td', { class: 'r' }, fmt(total)), h('td', {}))))),
    addBtn(key, d.entradas, { dia: '', descricao: '', conta: 'PF', valor: null }));
}
const FATURA_INFO = { 'NUBANK PF': { conta: 'PF', dia: '14' }, 'NUBANK PJ': { conta: 'PJ', dia: '14' }, 'BRADESCO': { conta: 'Bradesco', dia: '' } };
function secContas(key, d, R) {
  // Linhas automáticas: minha parte de cada fatura (vem das tabelas de fatura; só a marcação de pago e o dia ficam salvos aqui).
  const fp = d.faturas_pagas || (d.faturas_pagas = {});
  const info = c => fp[c] || (fp[c] = { pago: false, dia: FATURA_INFO[c].dia });
  const fats = CARDS.map(c => ({ c, v: R.cards[c].minha, i: info(c) })).filter(x => x.v > 0.005);
  const totC = d.contas.reduce((s, x) => s + (x.valor || 0), 0), totF = fats.reduce((s, x) => s + x.v, 0);
  const falta = d.contas.filter(x => !x.pago).reduce((s, x) => s + (x.valor || 0), 0) + fats.filter(x => !x.i.pago).reduce((s, x) => s + x.v, 0);
  return h('section', { class: 'sec' }, h('div', { class: 'sechead' }, h('h2', {}, 'Contas do mês'),
      h('span', { class: 'muted' }, 'Inclui a sua parte de cada fatura (calculada a partir das faturas abaixo).')),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { style: 'width:70px' }, 'Pago'), h('th', { style: 'width:90px' }, 'Dia'), h('th', {}, 'Descrição'), h('th', { style: 'width:90px' }, 'Conta'), h('th', { class: 'r', style: 'width:140px' }, 'Valor'), h('th', { style: 'width:36px' }, ''))),
      h('tbody', {}, d.contas.map(it => h('tr', { class: it.pago ? 'paid' : '' },
        h('td', {}, h('input', { type: 'checkbox', style: 'width:auto', checked: it.pago, onchange: e => setField(key, it, 'pago', e.target.checked) })),
        h('td', {}, cellText(key, it, 'dia')), h('td', {}, cellText(key, it, 'descricao')), h('td', {}, cellSel(key, it, 'conta', CONTAS)), h('td', {}, cellNum(key, it, 'valor')), h('td', {}, delBtn(key, d.contas, it)))),
        fats.map(x => h('tr', { class: 'fatrow' + (x.i.pago ? ' paid' : '') },
          h('td', {}, h('input', { type: 'checkbox', style: 'width:auto', checked: x.i.pago, onchange: e => setField(key, x.i, 'pago', e.target.checked) })),
          h('td', {}, cellText(key, x.i, 'dia')),
          h('td', { class: 'auto' }, `FATURA ${CARD_NOME[x.c].toUpperCase()} · MINHA PARTE`),
          h('td', { class: 'auto' }, FATURA_INFO[x.c].conta),
          h('td', { class: 'calc' }, fmt(x.v)), h('td', {}))),
        h('tr', { class: 'tot' }, h('td', { colspan: 4, class: 'lbl' }, `Total do mês · contas ${fmt(totC)} + minhas faturas ${fmt(totF)}`), h('td', { class: 'r' }, fmt(totC + totF)), h('td', {})),
        h('tr', { class: 'tot' }, h('td', { colspan: 4, class: 'lbl' }, 'Falta pagar'), h('td', { class: 'r' + (falta > 0.005 ? '' : ' muted') }, fmt(falta)), h('td', {}))))),
    addBtn(key, d.contas, { dia: '', descricao: '', conta: 'PF', valor: null, pago: false }));
}
function secReceber(key, d) {
  const arr = d.receber || (d.receber = []), total = arr.reduce((s, x) => s + (x.valor || 0), 0);
  return h('section', { class: 'sec' }, h('div', { class: 'sechead' }, h('h2', {}, 'A receber (fora das faturas)'),
      h('span', { class: 'muted' }, 'O que alguém te paga na conta, como a parte da Bia no empréstimo. Entra no saldo do mês e no quadro de acertos.')),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { style: 'width:80px' }, 'Recebido'), h('th', { style: 'width:120px' }, 'Quem paga'), h('th', {}, 'Descrição'), h('th', { style: 'width:90px' }, 'Conta'), h('th', { class: 'r', style: 'width:140px' }, 'Valor'), h('th', { style: 'width:36px' }, ''))),
      h('tbody', {}, arr.map(it => h('tr', { class: it.recebido ? 'paid' : '' },
        h('td', {}, h('input', { type: 'checkbox', style: 'width:auto', checked: it.recebido, onchange: e => setField(key, it, 'recebido', e.target.checked) })),
        h('td', {}, h('select', { onchange: e => setField(key, it, 'pessoa', e.target.value) }, PESSOAS.map(([v, n]) => h('option', { value: v, selected: it.pessoa === v ? 'selected' : null }, n)))),
        h('td', {}, cellText(key, it, 'descricao')), h('td', {}, cellSel(key, it, 'conta', CONTAS)), h('td', {}, cellNum(key, it, 'valor')), h('td', {}, delBtn(key, arr, it)))),
        h('tr', { class: 'tot' }, h('td', { colspan: 4, class: 'lbl' }, 'Total'), h('td', { class: 'r' }, fmt(total)), h('td', {}))))),
    addBtn(key, arr, { pessoa: 'BIA', descricao: '', conta: 'PF', valor: null, recebido: false }));
}
function secCartao(key, d, card) {
  const arr = d.faturas[card] || (d.faturas[card] = []);
  const fk = `${key}|${card}`, F = filters[fk] || (filters[fk] = { quem: '', tipo: '', q: '' });
  const visible = it => (!F.quem || it.quem === F.quem) && (!F.tipo || it.tipo === F.tipo) && (!F.q || (it.descricao || '').toLowerCase().includes(F.q.toLowerCase()));
  const sumBy = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const COLS = [
    { id: 'data', t: 'Data da compra', w: 110, v: it => it.data || null, dicas: ['mais antigo primeiro', 'mais recente primeiro'] },
    { id: 'descricao', t: 'Descrição', v: it => (it.descricao || '').trim() || null },
    { id: 'tipo', t: 'Tipo', w: 130, v: it => TIPO_NOME[it.tipo] || null },
    { id: 'parcelas', t: 'Parcelas', w: 170, v: it => { const p = parseParc(it.parcela); return p ? p.n * 100 + p.k : 1; } },
    { id: 'valor', t: 'Valor', w: 120, r: true, v: it => it.valor },
    { id: 'quem', t: 'Quem', w: 120, v: it => it.quem || null },
    { id: 'minha', t: 'Minha', r: true, v: it => shares(it).minha },
    { id: 'bia', t: 'Bia', r: true, v: it => shares(it).bia },
    { id: 'outros', t: 'Elder/Helys', r: true, v: it => shares(it).outros }];
  const O = ordem[card], OC = O && COLS.find(c => c.id === O.col);
  let vis = arr.filter(visible);
  if (OC) {
    const cmp = (a, b) => typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { sensitivity: 'base' });
    vis = vis.map((it, i) => ({ it, i, v: OC.v(it) })).sort((a, b) => {
      if (a.v == null || b.v == null) return a.v == null && b.v == null ? a.i - b.i : a.v == null ? 1 : -1; // vazios sempre no fim
      return cmp(a.v, b.v) * O.dir || a.i - b.i;
    }).map(x => x.it);
  }
  const th = c => {
    const on = OC && OC.id === c.id, seta = on ? (O.dir === 1 ? ' ▲' : ' ▼') : '';
    const prox = !on ? 1 : O.dir === 1 ? -1 : 0;
    const dica = prox === 0 ? 'Clique para voltar à ordem original' : 'Clique para ordenar: ' + (c.dicas ? c.dicas[prox === 1 ? 0 : 1] : prox === 1 ? 'crescente' : 'decrescente');
    return h('th', { class: (c.r ? 'r ' : '') + (on ? 'sorted' : ''), style: c.w ? `width:${c.w}px` : null, 'aria-sort': on ? (O.dir === 1 ? 'ascending' : 'descending') : 'none' },
      h('button', { type: 'button', class: 'sort', title: dica, onclick: () => setOrdem(card, c.id) }, c.t + seta));
  };
  const totRow = (label, list) => h('tr', { class: 'tot' }, h('td', { colspan: 4, class: 'lbl' }, label), h('td', { class: 'r' }, fmt(sumBy(list, x => x.valor || 0))), h('td', {}),
    h('td', { class: 'r' }, fmt(sumBy(list, x => shares(x).minha))), h('td', { class: 'r' }, fmt(sumBy(list, x => shares(x).bia))), h('td', { class: 'r' }, fmt(sumBy(list, x => shares(x).outros))), h('td', {}));
  const fsel = (f, opts, label, nomes = {}) => h('select', { 'aria-label': label, onchange: e => { F[f] = e.target.value; render(); } }, h('option', { value: '' }, label + ': todos'), opts.map(o => h('option', { value: o, selected: F[f] === o ? 'selected' : null }, nomes[o] || o)));
  return h('section', { class: 'sec' },
    h('div', { class: 'sechead' }, h('h2', {}, 'Fatura ' + card),
      h('div', { class: 'filters' }, fsel('quem', QUEM, 'Quem'), fsel('tipo', TIPOS, 'Tipo', TIPO_NOME),
        h('input', { placeholder: 'Buscar descrição', value: F.q, 'aria-label': 'Buscar descrição', onchange: e => { F.q = e.target.value; render(); } }),
        (F.quem || F.tipo || F.q) ? h('button', { type: 'button', class: 'link', onclick: () => { filters[fk] = { quem: '', tipo: '', q: '' }; render(); } }, 'Limpar filtros') : null)),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, COLS.map(th), h('th', { style: 'width:36px' }, ''))),
      h('tbody', {}, vis.map(it => { const s = shares(it); return h('tr', {},
          h('td', {}, cellDate(it.data, v => setItem(key, it, 'data', v))),
          h('td', {}, h('input', { value: it.descricao ?? '', onchange: e => setItem(key, it, 'descricao', e.target.value.trim()) })),
          h('td', {}, h('select', { onchange: e => setItem(key, it, 'tipo', e.target.value) }, TIPOS.map(o => h('option', { value: o, selected: it.tipo === o ? 'selected' : null }, TIPO_NOME[o])))),
          h('td', {}, cellParcela(key, card, it)),
          h('td', {}, h('input', { class: 'num', inputmode: 'decimal', value: numIn(it.valor), onchange: e => setItem(key, it, 'valor', parseNum(e.target.value)) })),
          h('td', {}, h('select', { onchange: e => setItem(key, it, 'quem', e.target.value) }, h('option', { value: '' }, '—'), QUEM.map(o => h('option', { value: o, selected: it.quem === o ? 'selected' : null }, o)))),
          h('td', { class: 'calc' }, fmt(s.minha)), h('td', { class: 'calc' }, fmt(s.bia)), h('td', { class: 'calc' }, fmt(s.outros)), h('td', {}, delItemBtn(key, arr, it))); }),
        totRow('Total da fatura', arr), (F.quem || F.tipo || F.q) ? totRow('Total filtrado', vis) : null))),
    addBtn(key, arr, { data: '', descricao: '', parcela: '', valor: null, quem: 'RAFAEL', tipo: 'COMPRA' }));
}
function secDebito(key, d) {
  const t = d.debito.reduce((s, x) => s + (x.valor || 0), 0), teto = (d.tetos || {}).debito;
  return h('section', { class: 'sec' }, h('div', { class: 'sechead' }, h('h2', {}, 'Débito pessoal'), h('span', { class: 'muted' }, teto != null ? `Gasto ${fmt(t)} de ${fmt(teto)} · resta ${sg(teto - t)}` : '')),
    h('div', { class: 'tw' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { style: 'width:110px' }, 'Data'), h('th', {}, 'Descrição'), h('th', { class: 'r', style: 'width:140px' }, 'Valor'), h('th', { style: 'width:36px' }, ''))),
      h('tbody', {}, d.debito.map(it => h('tr', {}, h('td', {}, cellDate(it.data, v => setField(key, it, 'data', v))), h('td', {}, cellText(key, it, 'descricao')), h('td', {}, cellNum(key, it, 'valor')), h('td', {}, delBtn(key, d.debito, it)))),
        h('tr', { class: 'tot' }, h('td', { colspan: 2, class: 'lbl' }, 'Total'), h('td', { class: 'r' }, fmt(t)), h('td', {}))))),
    addBtn(key, d.debito, { data: new Date().toISOString().slice(0, 10), descricao: '', valor: null }));
}

function viewConfig() {
  const c = { owner: cfg.owner || 'rodanrafael', repo: cfg.repo || 'financas-dados', token: cfg.token || '' };
  const f = h('form', { class: 'form', onsubmit: async e => {
    e.preventDefault();
    const next = { owner: f.owner.value.trim(), repo: f.repo.value.trim(), token: f.token.value.trim() };
    const old = cfg; cfg = next;
    try { await loadAll(); saveCfg(cfg); view = 'painel'; toast('Conectado.'); render(); }
    catch (err) { cfg = old; toast(err.status === 401 ? 'Token inválido ou expirado.' : err.status === 404 ? 'Repositório não encontrado, ou o token não tem acesso a ele.' : 'Não consegui conectar: ' + err.message, true); }
  } },
    h('h1', {}, 'Configurar acesso'),
    h('p', { class: 'muted' }, 'O site lê e grava os dados no seu repositório privado. O token fica salvo só neste navegador. Use apenas em computador seu.'),
    h('label', {}, 'Dono do repositório', h('input', { name: 'owner', value: c.owner, required: true })),
    h('label', {}, 'Repositório de dados', h('input', { name: 'repo', value: c.repo, required: true })),
    h('label', {}, 'Token do GitHub', h('input', { name: 'token', type: 'password', value: c.token, autocomplete: 'off', required: true })),
    h('ol', {}, h('li', {}, 'GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.'),
      h('li', {}, 'Repository access: Only select repositories → financas-dados.'), h('li', {}, 'Permissions → Repository permissions → Contents: Read and write.'), h('li', {}, 'Gere, copie e cole aqui.')),
    h('div', { style: 'display:flex;gap:8px' }, h('button', { type: 'submit' }, 'Conectar'),
      cfg.token ? h('button', { type: 'button', class: 'ghost', onclick: () => { if (anyDirty()) return toast('Salve ou descarte as alterações antes de sair.', true); cfg = {}; saveCfg(cfg); months = {}; render(); } }, 'Remover token deste navegador') : null));
  return f;
}

// ---------- próximo mês ----------
function nextKey(k) { let [y, m] = k.split('-').map(Number); m++; if (m > 12) { m = 1; y++; } return `${y}-${String(m).padStart(2, '0')}`; }
function bumpParcela(s) { const m = /(\d+)\s*\/\s*(\d+)/.exec(s || ''); if (!m) return { ok: true, s }; const a = +m[1], b = +m[2]; if (a >= b) return { ok: false }; return { ok: true, s: s.replace(m[0], `${a + 1}/${b}`) }; }
function criarProximoMes() {
  if (anyDirty()) return toast('Salve as alterações antes de criar um mês novo.', true);
  const last = keys().slice(-1)[0], nk = nextKey(last), d = months[last].data;
  const [y, m] = nk.split('-').map(Number);
  const n = { mes: nk, titulo: `${MESES[m - 1]} ${y}`, saldo_inicial: null, reserva_inicial: null, guardar: d.guardar || 0, tetos: { ...(d.tetos || {}) }, entradas: [], contas: [], faturas: {}, debito: [], acertos_pagos: {}, receber: [], faturas_pagas: Object.fromEntries(Object.entries(d.faturas_pagas || {}).map(([c, v]) => [c, { pago: false, dia: v.dia }])) };
  n.entradas = d.entradas.filter(e => /SAL[ÁA]RIO/i.test(e.descricao) && !/13/.test(e.descricao)).map(e => ({ ...e, id: uid() }));
  for (const c of d.contas) { const b = bumpParcela(c.descricao); if (b.ok) n.contas.push({ ...c, id: uid(), descricao: b.s, pago: false }); }
  for (const c of d.receber || []) { const b = bumpParcela(c.descricao); if (b.ok && parseParc(c.descricao)) n.receber.push({ ...c, id: uid(), descricao: b.s, recebido: false }); }
  for (const card of CARDS) {
    n.faturas[card] = [];
    for (const it of d.faturas[card] || []) {
      if (it.parcela) { const b = bumpParcela(it.parcela); if (b.ok) n.faturas[card].push({ ...it, id: uid(), parcela: b.s }); }
      else if (it.tipo === 'ASSINATURA') n.faturas[card].push({ ...it, id: uid(), data: '' });
    }
  }
  months[nk] = { data: n, sha: null, dirty: true }; normalize(); view = nk; updateSavebar(); render();
  toast(`${n.titulo} criado com salário, contas, assinaturas e próximas parcelas. Confira e salve.`);
}

// ---------- salvar / exportar ----------
const anyDirty = () => keys().some(k => months[k].dirty);
async function saveAll() {
  const btn = document.getElementById('btnSave'); btn.disabled = true; btn.textContent = 'Salvando…';
  try { for (const k of keys().filter(k => months[k].dirty)) await saveMonth(k); toast('Salvo no GitHub.'); }
  catch (e) { toast(e.status === 409 || e.status === 422 ? 'Este mês foi alterado no GitHub depois que você abriu o site. Clique em Descartar para recarregar e refaça a edição.' : 'Não consegui salvar: ' + e.message, true); }
  finally { btn.disabled = false; btn.textContent = 'Salvar no GitHub'; updateSavebar(); }
}
async function reload() { try { await loadAll(); updateSavebar(); render(); } catch (e) { toast('Não consegui carregar os dados: ' + e.message, true); } }
function exportXlsx() {
  if (typeof XLSX === 'undefined') return toast('A biblioteca de Excel não carregou.', true);
  const wb = XLSX.utils.book_new(), R = computeAll(), ks = keys();
  const met = [['Saldo inicial', 'saldoIni'], ['Entradas', 'entradas'], ['A receber', 'receber'], ['Contas PJ', 'pj'], ['Contas PF', 'pf'], ['Faturas (minha parte)', 'fatMinha'], ['Espaço compras novas (PF + Bradesco)', 'espacoBrad'], ['Compras novas PF + Bradesco', 'novasCartoes'], ['Débito pessoal', 'debCons'], ['Guardar', 'guardar'], ['Sobra do mês', 'sobra'], ['Saldo final', 'saldoFim'], ['Reserva no fim', 'resFim'], ['Bia me deve', 'bia'], ['Elder me deve', 'elder']];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['', ...ks.map(k => months[k].data.titulo)], ...met.map(([l, f]) => [l, ...ks.map(k => r2(R[k][f]))])]), 'PAINEL');
  for (const k of ks) {
    const d = months[k].data, rows = [[d.titulo], [], ['ENTRADAS'], ['Dia', 'Descrição', 'Conta', 'Valor'], ...d.entradas.map(x => [x.dia, x.descricao, x.conta, x.valor]), [],
      ['CONTAS'], ['Pago', 'Dia', 'Descrição', 'Conta', 'Valor'], ...d.contas.map(x => [x.pago ? 'x' : '', x.dia, x.descricao, x.conta, x.valor]),
      ...CARDS.map(c => [(d.faturas_pagas || {})[c]?.pago ? 'x' : '', (d.faturas_pagas || {})[c]?.dia || '', 'FATURA ' + c + ' · MINHA PARTE', FATURA_INFO[c].conta, r2(R[k].cards[c].minha)])];
    for (const c of CARDS) { rows.push([], ['FATURA ' + c], ['Data', 'Descrição', 'Parcela', 'Valor', 'Quem', 'Tipo', 'Minha', 'Bia', 'Elder/Helys']);
      for (const x of d.faturas[c] || []) { const s = shares(x); rows.push([x.data, x.descricao, x.parcela, x.valor, x.quem, x.tipo, r2(s.minha), r2(s.bia), r2(s.outros)]); } }
    rows.push([], ['A RECEBER (FORA DAS FATURAS)'], ['Recebido', 'Quem', 'Descrição', 'Conta', 'Valor'], ...(d.receber || []).map(x => [x.recebido ? 'x' : '', x.pessoa, x.descricao, x.conta, x.valor]));
    rows.push([], ['DÉBITO PESSOAL'], ['Data', 'Descrição', 'Valor'], ...d.debito.map(x => [x.data, x.descricao, x.valor]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), k);
  }
  XLSX.writeFile(wb, `controle-financeiro-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ---------- início ----------
document.getElementById('btnSave').addEventListener('click', saveAll);
document.getElementById('btnDiscard').addEventListener('click', () => reload());
document.getElementById('btnConfig').addEventListener('click', () => { view = 'config'; render(); });
document.getElementById('btnExport').addEventListener('click', exportXlsx);
window.addEventListener('beforeunload', e => { if (anyDirty()) { e.preventDefault(); e.returnValue = ''; } });
(async () => { if (cfg.token) await reload(); else render(); })();
