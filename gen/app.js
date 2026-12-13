{
'use strict';
const $ = id => document.getElementById('gn' + id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arr = v => Array.isArray(v) ? v : (v == null || v === '' ? [] : [v]);
const DEF = { root: '1s5svnlI5Aqg2vBPpnsQuFXl7khsSjj-4', fallback: '1USyAe6ChifSjHr2JIsTQ1DHX0FEne565', sheet: '1PmX5yaGWdZuWK02mViSNAdg8b0WRkV45zUpubonvlMM' };
const S = { data: null, method: '', sample: null, mcp: null, dl: null, db: null, cfg: Object.assign({}, DEF), run: null, files: null, ctl: null, history: [] };

/* ---------------- encrypted book pack ---------------- */
const b64u8 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
let KEY = null;
async function dec(path) {
  const r = await fetch('gen/pack/' + path, { cache: 'force-cache' }); if (!r.ok) throw new Error(path);
  const j = await r.json();
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u8(j.iv) }, KEY, b64u8(j.d)));
}
const unitCache = {};
async function loadUnit(n, pk) { pk = pk == null ? (S.data && S.data.prefix || '') : pk; const k = pk + n; return unitCache[k] || (unitCache[k] = JSON.parse(new TextDecoder().decode(await dec(pk + 'unit' + n + '.json')))); }
const pageCache = {};
async function pageBlob(n, pk) { pk = pk == null ? (S.pk != null ? S.pk : (S.data && S.data.prefix || '')) : pk; const k = pk + n; return pageCache[k] || (pageCache[k] = new Blob([await dec(pk + 'sb/p' + String(n).padStart(3, '0') + '.json')], { type: 'image/jpeg' })); }
const bookOf = name => (S.books || []).find(b => b.book === name) || S.data;
const prefixOf = name => (bookOf(name) || {}).prefix || '';
async function fetchAny(p) {
  const m = /^sb\/p(\d{3})\.jpg$/.exec(p);
  if (m) return pageBlob(Number(m[1]));
  const r = await fetch('gen/' + p); if (!r.ok) throw new Error(p); return r.blob();
}
async function init() {
  if (!window.claude || !claude.use) { $('status').innerHTML = 'O gerador funciona no Hub aberto pelo claude.ai: <a href="https://claude.ai/artifact/NQvr9T8HwPBLsFXCgd8csi" target="_blank" rel="noopener">abrir o Hub no claude.ai</a>.'; $('status').dataset.kind = 'warn'; $('go').disabled = true; return; }
  const use = n => claude.use(n).catch(() => null);
  S.db = await use('db');
  if (!S.db) { note('Entre no claude.ai para usar o gerador.', 'warn'); $('go').disabled = true; return; }
  try {
    const sn = await S.db.doc('gencfg/key').get();
    if (!sn.exists) throw new Error('k');
    KEY = await crypto.subtle.importKey('raw', b64u8(sn.data().k), 'AES-GCM', false, ['decrypt']);
    const M = JSON.parse(new TextDecoder().decode(await dec('meta.json')));
    S.method = M.method;
    S.books = M.books || [Object.assign({ prefix: '' }, M)];
    S.data = S.books.find(b => b.book === 'Yteen 3') || S.books[0];
    $('book').innerHTML = S.books.map((b, i) => `<option value="${i}">${esc(b.book)} (${esc(b.age)} anos · ${esc(b.level)})</option>`).join('');
    $('book').value = String(S.books.indexOf(S.data));
    $('book').addEventListener('change', () => { S.data = S.books[Number($('book').value)]; S.pk = null; fillUnits(); onClassChange(); });
  } catch (e) { note('O gerador é só da coordenação (dono do Hub no claude.ai).', 'warn'); $('go').disabled = true; return; }
  fillUnits();
  try { $('creator').value = localStorage.getItem('gen_creator') || 'Hélio'; } catch (e) { $('creator').value = 'Hélio'; }
  $('creator').addEventListener('change', () => { try { localStorage.setItem('gen_creator', $('creator').value); } catch (e) {} });
  $('unit').addEventListener('change', () => { fillClasses(); onClassChange(); });
  $('cls').addEventListener('change', onClassChange);
  $('adjGo').addEventListener('click', adjust);
  $('approve').addEventListener('click', approve);
  $('dlAll').addEventListener('click', () => downloadAll(S.files));
  $('del').addEventListener('click', async () => { if (!S.run) return; if (!S.run.saved) { S.run = null; $('result').hidden = true; return; } if (armDelete($('del'))) await deleteDraft(S.run.saved); });
  document.querySelectorAll('#pane-gerar .gn-pvtabs button').forEach(b => b.addEventListener('click', () => { pvTab = b.dataset.pv; renderPreview(); }));
  $('theme').addEventListener('change', () => { $('themeOther').hidden = $('theme').value !== '__other'; });
  $('go').addEventListener('click', () => isAll() ? generateUnit() : generate());
  $('stop').addEventListener('click', () => { unitStop = true; S.ctl && S.ctl.abort(); });
  $('retry').addEventListener('click', () => generate(true));
  // capabilities
  S.sample = await use('sample'); if (!S.sample) note('A geração com Claude só funciona com o Hub aberto no claude.ai.', 'warn');
  use('mcp').then(m => { S.mcp = m; });
  use('downloads').then(d => { S.dl = d; });
  await loadCfg(); await loadHistory(); await loadUses(); onClassChange();
}
function fillUnits() {
  $('unit').innerHTML = S.data.units.map(u => `<option value="${u.n}">Unit ${u.n} · ${esc(u.title)}</option>`).join('');
  $('unit').value = String(S.data.units[0].n); fillClasses();
}
const unit = () => S.data.units.find(u => u.n === Number($('unit').value));
const klass = () => unit().classes.find(c => c.n === Number($('cls').value));
function fillClasses() {
  $('cls').innerHTML = unit().classes.map(c => `<option value="${c.n}">Class ${c.n} · ${c.pages[0] === c.pages[1] ? 'p. ' + c.pages[0] : 'pp. ' + c.pages[0] + '-' + c.pages[1]}</option>`).join('') + '<option value="all">Unidade inteira (Classes 1 a 6)</option>';
  if (!isAll()) showClass();
}
function showClass() {
  const c = klass();
  $('clsInfo').textContent = c.sections.join(' · ') + '  |  Homework: ' + c.homework;
}
function note(t, kind) { const el = $('status'); el.textContent = t; el.dataset.kind = kind || ''; }

/* ---------------- db ---------------- */
async function loadCfg() {
  try { const sn = await S.db.doc('gencfg/main').get(); if (sn.exists) Object.assign(S.cfg, sn.data()); } catch (e) {}
}
async function saveCfg() { try { await S.db.doc('gencfg/main').set(Object.assign({}, S.cfg)); } catch (e) {} }
async function loadHistory() {
  try {
    const q = await S.db.collection('genlessons').orderBy('createdAt', 'desc').limit(60).get();
    S.history = q.docs.map(d => Object.assign({ id: d.id }, d.data()));
    renderHistory();
  } catch (e) { $('hist').textContent = 'Histórico indisponível.'; }
}
function renderHistory() {
  if (!S.history.length) { $('hist').innerHTML = '<p class="muted">Nenhuma aula gerada ainda.</p>'; return; }
  $('hist').innerHTML = S.history.map((h, i) => {
    const m = h.meta || {};
    const link = h.drive && /^https:\/\//.test(h.drive.url || '') ? `<a href="${esc(h.drive.url)}" target="_blank" rel="noopener">Pasta no Drive</a>` : '<span class="muted">sem Drive</span>';
    return `<div class="hrow"><div><b>${esc(m.book)}, Unit ${esc(m.unit)}, Class ${esc(m.cls)}</b> · ${esc(m.theme)}<br><span class="muted">${esc(m.creator)} · ${esc(new Date(h.createdAt).toLocaleString('pt-BR'))} · ${h.status === 'hub' ? 'no Hub' : 'rascunho (não aprovado)'}</span></div>
      <div class="hact">${link}<button data-i="${i}" data-a="open">${h.status === 'hub' ? 'Ver e baixar' : 'Abrir para revisar'}</button>${h.status === 'hub' ? '' : `<button data-i="${i}" data-a="del" class="gn-del">Excluir</button>`}</div></div>`;
  }).join('');
  $('hist').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
    const h = S.history[Number(b.dataset.i)];
    if (b.dataset.a === 'del') { if (armDelete(b)) await deleteDraft(h.id); return; }
    if (!h.slides) { note('Esta aula foi salva sem o conteúdo completo.', 'warn'); return; }
    b.disabled = true;
    try {
      S.run = { meta: h.meta, plan: h.plan, material: h.material, slides: h.slides, drive: h.drive || null, sheet: !!h.sheet, saved: h.id, approved: h.status === 'hub', log: h.log || [], createdAt: h.createdAt };
      S.files = await buildFiles(specOf(S.run));
      $('progress').hidden = false; initSteps(); [0, 1, 2, 3].forEach(k => setStep(k, 'ok', '')); if (S.run.approved) { setStep(4, 'ok', ''); setStep(5, 'ok', ''); }
      await showReview(S.run);
      $('result').scrollIntoView({ behavior: 'smooth' });
    } catch (e) { note('Erro: ' + (e.message || e.code || e), 'err'); }
    b.disabled = false;
  }));
}

/* ---------------- context for Claude ---------------- */
function buildContext(meta, c) {
  const D = bookOf(meta.book), u = D.units.find(x => x.n === meta.unit), U = S.U || { sb: {}, tb: {}, scripts: {} };
  const sb = []; for (let p = c.pages[0]; p <= c.pages[1]; p++) sb.push(`--- SB p. ${p} ---\n${U.sb[p] || ''}`);
  const tb = []; for (let p = u.tb[0]; p <= u.tb[1]; p++) tb.push(`--- TB p. ${p} ---\n${U.tb[p] || ''}`);
  const scripts = c.sections.some(s => /Life Scenes|Hangout|Diving/.test(s)) ? Object.keys(U.scripts || {}).map(p => `--- SB p. ${p} (audio scripts) ---\n${U.scripts[p] || ''}`).join('\n') : '';
  const prev = S.history.find(h => h.meta && h.meta.book === meta.book && h.meta.unit === meta.unit && h.meta.cls === meta.cls - 1 && h.plan);
  const prevTxt = prev ? arr(prev.plan.stages).map(s => `${s.name}: ${s.activity}`).join('; ') : 'não disponível (escolha formatos variados)';
  return `${S.method.replace(/\{BOOK\}/g, meta.book).replace(/\{AGE\}/g, D.age).replace(/\{LEVEL\}/g, D.level)}

=== AULA PEDIDA ===
Livro: ${meta.book} (${D.age} anos, ${D.level}) · Unit ${meta.unit} "${meta.unitTitle}" · Class ${meta.cls} · Student's Book pp. ${c.pages[0]}-${c.pages[1]}
Seções desta aula (unit at a glance do TB): ${c.sections.join(', ')}
Homework do TB: ${c.homework}
Tema cultural escolhido: ${meta.theme}
Cenas sugeridas para a unidade (documento Yázigi): ${u.scenes}
Formatos usados na aula anterior (não repetir): ${prevTxt}
Observações do professor: ${meta.notes || '-'}

=== STUDENT'S BOOK (OCR das páginas da aula; as imagens das páginas vão anexadas) ===
${sb.join('\n')}

=== TEACHER'S BOOK DA UNIDADE (OCR; procedimentos e respostas) ===
${tb.join('\n')}
${scripts ? '\n=== AUDIO SCRIPTS (fim do Student\'s Book) ===\n' + scripts : ''}`;
}

const SCHEMA_PLAN = `Responda SOMENTE com um objeto JSON (sem texto fora dele) neste formato:
{"lesson_type":"Lexical|Metalinguística|Special class|Revisão","thread":"fio condutor curto, ligando tema e unidade","theme_choice":"cena/trecho do tema usado e como (1 frase)",
"tq":["**1. Qual é o tema?** ...","**2. Qual é o objetivo linguístico?** ...","**3. O tema cria situações reais para usar o objetivo?** ..."],
"cover_emojis":["4 emojis genéricos ligados ao tema da unidade (sem personagens)"],
"can_dos":["I can ... (do TB)"],
"config":[["Turma","..."],["Tipo de aula","... (e a ordem das etapas, explicando qualquer reordenação)"],["Seções e páginas","..."],["Áudios","..."],["Objetivos (TB)","..."],["Can-dos","..."],["Competência comunicativa","..."],["Tema motivador","..."],["Chunks","..."],["Vocabulário","..."],["Gramática","..."],["Homework","..."],["Tarefa final","..."]],
"stages":[{"name":"Warm-up","minutes":5,"activity":"nome EXATO de um tipo da lista fechada desta etapa","theme":"como o tema aparece","objective":"objetivo da etapa","prep":["passos (citar TB: quando vier do livro)"],"perf":["..."],"acc":["..."],"roles":"papéis do professor","materials":["M1"]}],
"parents":"resumo para o grupo de pais (pt, 1 parágrafo)",
"materials":[{"id":"M1","title":"nome do material impresso criado","stage":"etapa","how":"quantas cópias / como preparar"}],
"variety_note":"como os formatos diferem da aula anterior",
"assumptions":"o que assumi, o que criei, se o homework vem do guia ou é sugestão, e o que não pude verificar (áudio, gabarito ilegível etc.)",
"insira":"descrição exata da cena do tema para o quadro INSIRA AQUI (com minuto, se souber)"}
Regras: os minutos das etapas somam exatamente 50; inclua a etapa final de fechamento (Class accountability do TB) se houver; materiais só para o que NÃO está no livro.`;

const SCHEMA_MAT = `Responda SOMENTE com um objeto JSON:
{"sections":[{"id":"M1","title":"...","stage":"...","copies":"1 por time","instructions":"instruções para os alunos (inglês)","kind":"cards|worksheet|table|text",
"cols":3,"cards":["texto de cada cartão (para recortar)"],"items":["linhas numeradas da ficha"],"table":{"headers":["..."],"rows":[["..."]]},"text":"texto corrido (ex.: texto adaptado, um por grupo)"}],
"answer_key":[{"title":"Etapa / atividade (TB p. X)","items":["resposta"]}]}
Crie uma seção para CADA material listado no plano (mesmo id), completa e pronta para imprimir (todas as cartas, todas as perguntas exatamente como os alunos devem falar, com follow-ups). O answer_key traz as respostas das atividades criadas e das tasks do livro usadas na aula (do TB; nunca invente).`;

const SCHEMA_SLIDES = `Responda SOMENTE com um array JSON de slides, na ordem da aula (sem capa, sem slide de can-dos, sem homework: o sistema cria). Cada slide:
{"section":"nome da etapa exatamente como no plano (ex.: Warm-up, Opening, Life Scenes 1, Words Alive 1, Diving In 1, Spot On)","title":"título curto","subtitle":"instrução curta ou fonte (Student's Book, p. X / Teacher's Book, p. X)",
"layout":"cards|options|table|answers|list|big","timer_min":0,
"cards":[{"title":"...","lines":["..."]}],"options":["A ...","B ...","C ...","D ..."],"table":{"headers":["Ask","Answer","Follow-up questions"],"rows":[["..."]]},"items":["..."],
"image":{"kind":"book","page":24,"part":"full|top|bottom"} ou {"kind":"material","id":"M1"} ou {"kind":"emoji","chars":["🌍","🗑️"]} ou {"kind":"insira","text":"cena exata"} ou null,
"band":"frase de rodapé (regra do jogo / pontos) ou vazio"}
Regras: 1) timer_min (minutos) no primeiro slide de cada etapa cronometrada; 2) cada item de warm-up/jogo em um slide; 3) slide com task do livro usa image kind book com a página certa e vem seguido de um slide layout answers com as respostas do TB (itens; use "#" no início para subtítulos) — exceto open answers, que levam o Useful Language no próprio slide (cards Ask/Answer); 4) respostas de jogos criados também no slide seguinte; 5) quando a atividade usa material impresso, image kind material com o id; 6) Diving In/Find Someone Who: tabela com as perguntas exatas e follow-ups; 7) gamificação em tudo (times, pontos, opções A-D); 8) layout answers: "items"; layout options: "options"; layout table: "table"; layout list/big: "items"; layout cards: "cards" (1 a 3); 9) textos curtos, legíveis no projetor: title até 60 caracteres, subtitle até 110, cada linha de card até 90 caracteres e no máximo 6 linhas por card, opções A-D até 45 caracteres, band até 90, tabela até 7 linhas com células curtas, answers até 10 itens (divida em dois slides se passar disso); 10) entre 18 e 40 slides.`;

/* ---------------- images for Claude ---------------- */
const imgCache = {};
const fetchBlob = p => fetchAny(p);
async function pageImages(c) {
  let lim = null; try { lim = await S.sample.limits(); } catch (e) {}
  if (!lim || !lim.images) return [];
  const max = Math.min(lim.images.maxCount || 4, 6);
  const pages = []; for (let p = c.pages[0]; p <= c.pages[1]; p++) pages.push(p);
  let pick = pages;
  if (pages.length > max) { pick = []; for (let i = 0; i < max; i++) pick.push(pages[Math.round(i * (pages.length - 1) / (max - 1))]); }
  const out = [];
  for (const p of pick) { try { out.push(await pageBlob(p, S.data.prefix || '')); } catch (e) {} }
  return out;
}

/* ---------------- generation ---------------- */
const STEPS = ['Plano de aula', 'Material', 'Slides', 'Arquivos e prévia', 'Link do Drive', 'Planilha do Hub'];
function setStep(i, st, extra) {
  const li = $('steps').children[i]; if (!li) return;
  li.dataset.st = st; li.querySelector('.ex').textContent = extra || '';
}
async function ask(prompt, images, i, label) {
  S.ctl = new AbortController();
  setStep(i, 'run', (label || '') + 'pensando…');
  const v = await S.sample.json(prompt, { modelTier: 'complex', images: images && images.length ? images : undefined, signal: S.ctl.signal, cache: false,
    onText: ({ text }) => setStep(i, 'run', (label || '') + 'escrevendo… ' + Math.round(text.length / 100) / 10 + 'k caracteres') });
  return v;
}
function errMsg(e) {
  const code = e && e.code;
  return code === 'cancelled' ? 'Interrompido.' : code === 'rate_limited' ? 'Limite de uso do Claude atingido. Tente mais tarde.' :
    code === 'not_granted' ? 'É preciso permitir que o Hub use o Claude.' : code === 'invalid_json' ? 'A resposta veio fora do formato. Tente de novo.' :
    code === 'server_not_connected' ? `Conecte o ${e.server || 'conector'} em Configurações › Conectores do claude.ai.` : code === 'needs_reauth' ? `Reconecte o ${e.server || 'conector'} em Configurações › Conectores.` :
    (e && (e.message || e.code)) || String(e);
}
const specOf = R => ({ meta: R.meta, plan: R.plan, material: R.material, slides: R.slides });
function busy(on) { ['go', 'adjGo', 'approve'].forEach(k => { const b = $(k); if (b) b.disabled = on; }); $('stop').hidden = !on; }
function initSteps() {
  $('steps').innerHTML = STEPS.map(s => `<li data-st="wait"><span class="dot"></span><span>${s}</span><span class="ex"></span></li>`).join('');
}
async function generate(isRetry) {
  if (!S.sample) { note('Abra o Hub pelo claude.ai para gerar (a geração usa o seu plano Claude).', 'warn'); return; }
  const u = unit(), c = klass();
  const theme = currentTheme();
  if (!theme) { note('Escolha um tema cultural.', 'warn'); return; }
  const cnt = themeUses(u.n, theme, c.n);
  if (cnt >= 2) { note(`"${theme}" já foi usado em 2 aulas desta unidade. Escolha outro tema.`, 'warn'); return; }
  const creator = $('creator').value.trim() || 'Não informado';
  const hw = c.homework.split('·').map(x => x.trim()).filter(Boolean).map(x => { const k = x.indexOf(':'); return k > 0 ? [x.slice(0, k).trim(), x.slice(k + 1).trim()] : ['Homework', x]; });
  const meta = { book: S.data.book, unit: u.n, unitTitle: u.title, cls: c.n, pages: c.pages, sections: c.sections, theme, creator, notes: $('notes').value.trim(), homework_items: hw, sheetTab: S.data.sheet_tab };
  const same = isRetry === true && S.run && S.run.meta.unit === meta.unit && S.run.meta.cls === meta.cls && S.run.meta.theme === meta.theme && !S.run.approved;
  if (!same) S.run = { meta, plan: null, material: null, slides: null, drive: null, sheet: false, saved: false, approved: false, log: [] };
  const R = S.run; R.meta.creator = creator;
  busy(true); $('retry').hidden = true; $('result').hidden = true; $('progress').hidden = false;
  initSteps();
  note('Gerando a aula. Leva alguns minutos; pode deixar esta aba aberta.', '');
  let i = 0;
  try {
    S.U = await loadUnit(u.n);
    const ctxTxt = buildContext(meta, c);
    const imgs = await pageImages(c);
    if (!R.plan) { R.plan = await ask(ctxTxt + '\n\n=== TAREFA 1: PLANO ===\n' + SCHEMA_PLAN, imgs, 0); }
    if (!R.plan || !Array.isArray(R.plan.stages)) throw new Error('O plano veio incompleto. Tente de novo.');
    await enforcePlan(R, ctxTxt, 0);
    setStep(0, 'ok', R.plan.lesson_type || ''); i = 1;
    if (!R.material) R.material = await ask(ctxTxt + '\n\n=== PLANO JÁ DEFINIDO ===\n' + JSON.stringify(R.plan) + '\n\n=== TAREFA 2: MATERIAL IMPRIMÍVEL ===\n' + SCHEMA_MAT, null, 1);
    setStep(1, 'ok', arr(R.material.sections).length + ' itens'); i = 2;
    if (!R.slides) {
      const mats = arr(R.material.sections).map(s => s.id + ': ' + s.title).join('; ');
      let sl = await ask(ctxTxt + '\n\n=== PLANO JÁ DEFINIDO ===\n' + JSON.stringify(R.plan) + '\n\n=== MATERIAIS IMPRESSOS (ids) ===\n' + mats + '\n\n=== TAREFA 3: SLIDES ===\n' + SCHEMA_SLIDES, imgs, 2);
      if (sl && !Array.isArray(sl) && Array.isArray(sl.slides)) sl = sl.slides;
      if (!Array.isArray(sl)) throw new Error('Os slides vieram num formato inesperado. Tente de novo.');
      R.slides = sl;
    }
    setStep(2, 'ok', R.slides.length + 3 + ' slides'); i = 3;
    setStep(3, 'run', 'montando PDF e PowerPoint…');
    S.files = await buildFiles(specOf(R));
    setStep(3, 'ok', 'confira abaixo');
    setStep(4, 'wait', 'depois da aprovação'); setStep(5, 'wait', 'depois da aprovação');
    await showReview(R);
    note('Confira a pré-visualização. Peça ajustes se precisar e, quando estiver bom, clique em "Aprovar e adicionar ao Hub".', 'ok');
  } catch (e) {
    const msg = errMsg(e);
    setStep(i, 'err', msg); note(msg, 'err'); $('retry').hidden = false;
  } finally {
    busy(false);
    if (R.plan && R.slides) await saveLesson(R);
  }
}
async function adjust() {
  const R = S.run; if (!R || !R.slides) return;
  const req = $('adj').value.trim();
  if (!req) { note('Escreva o ajuste que você quer.', 'warn'); return; }
  const parts = [['plan', 'aPlan', 'plano', SCHEMA_PLAN], ['material', 'aMat', 'material', SCHEMA_MAT], ['slides', 'aSl', 'slides', SCHEMA_SLIDES]].filter(p => $(p[1]).checked);
  if (!parts.length) { note('Marque o que deve ser ajustado: plano, material ou slides.', 'warn'); return; }
  busy(true); $('progress').hidden = false;
  note('Aplicando os ajustes…', '');
  const u = unit(), c = R.meta;
  try {
    S.U = await loadUnit(c.unit, prefixOf(c.book));
    const cls = bookOf(c.book).units.find(x => x.n === c.unit).classes.find(x => x.n === c.cls);
    const ctxTxt = buildContext(R.meta, cls);
    for (const [key, , label, schema] of parts) {
      const idx = key === 'plan' ? 0 : key === 'material' ? 1 : 2;
      const cur = { plano: R.plan, material: R.material, slides: R.slides };
      let v = await ask(ctxTxt + '\n\n=== AULA JÁ GERADA (JSON atual) ===\n' + JSON.stringify(cur) +
        '\n\n=== PEDIDO DE AJUSTE DO PROFESSOR ===\n' + req +
        `\n\n=== TAREFA: devolva a versão COMPLETA e revisada do(a) ${label}, aplicando o pedido e mantendo tudo o que não foi pedido para mudar (e a coerência com as outras partes). ===\n` + schema, null, idx, 'ajuste: ');
      if (key === 'slides' && v && !Array.isArray(v) && Array.isArray(v.slides)) v = v.slides;
      if (key === 'slides' && !Array.isArray(v)) throw new Error('Os slides ajustados vieram num formato inesperado.');
      if (key === 'plan' && !(v && Array.isArray(v.stages))) throw new Error('O plano ajustado veio incompleto.');
      R[key] = v; if (key === 'plan') await enforcePlan(R, ctxTxt, 0); setStep(idx, 'ok', 'ajustado');
    }
    setStep(3, 'run', 'montando de novo…');
    S.files = await buildFiles(specOf(R)); setStep(3, 'ok', 'confira abaixo');
    R.log = (R.log || []).concat([{ t: Date.now(), req, parts: parts.map(p => p[2]) }]);
    $('adj').value = '';
    await showReview(R);
    await saveLesson(R);
    note('Ajustes aplicados. Confira de novo a pré-visualização.', 'ok');
  } catch (e) { note(errMsg(e), 'err'); }
  finally { busy(false); }
}
const DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\/\S+$/;
async function downloadAll(files) {
  if (!files) return;
  if (!S.dl) { note('Download indisponível nesta visualização.', 'warn'); return; }
  for (const f of files) {
    try { await S.dl.save({ filename: f.name, data: f.blob }); }
    catch (e) { if (e && e.code === 'cancelled') return; note('Download recusado ou indisponível.', 'warn'); return; }
  }
}
async function approve() {
  const R = S.run; if (!R || !S.files) return;
  const link = $('link').value.trim();
  if (!DRIVE_RE.test(link)) { note('Cole o link da pasta (ou do arquivo) no Drive antes de registrar. Ele começa com https://drive.google.com/', 'warn'); $('link').focus(); return; }
  busy(true); $('progress').hidden = false;
  let i = 4;
  try {
    const spec = specOf(R);
    if (!R.drive || R.drive.url !== link) { R.drive = { url: link, manual: true }; R.sheet = false; }
    setStep(4, 'ok', 'informado'); i = 5;
    if (!R.sheet) { setStep(5, 'run', 'registrando…'); await appendSheet(spec, R.drive.url); R.sheet = true; }
    setStep(5, 'ok', 'aba ' + R.meta.sheetTab);
    R.approved = true; R.hubSync = false;
    await recordTheme(R.meta);
    await saveLesson(R);
    showFiles(spec, S.files);
    $('review').hidden = true;
    note('Aula registrada na planilha (aba ' + R.meta.sheetTab + '). Ela aparece em Aulas semi-prontas na próxima atualização do Hub.', 'ok');
    fillThemes(); if (S.unitRuns) renderUnitList();
  } catch (e) { setStep(i, 'err', errMsg(e)); note(errMsg(e) + ' Clique em Registrar de novo para tentar.', 'err'); }
  finally { busy(false); }
}
async function saveLesson(R) {
  if (!S.db) return;
  const id = R.saved || ('L' + Date.now());
  const doc = { meta: R.meta, plan: R.plan, material: R.material, slides: R.slides, drive: R.drive || null, sheet: !!R.sheet, hubSync: R.hubSync === true, status: R.approved ? 'hub' : 'rascunho', log: R.log || [], createdAt: R.createdAt || (R.createdAt = Date.now()) };
  try { await S.db.doc('genlessons/' + id).set(JSON.parse(JSON.stringify(doc))); R.saved = id; }
  catch (e) { try { await S.db.doc('genlessons/' + id).set({ meta: R.meta, plan: { stages: arr(R.plan.stages).map(s => ({ name: s.name, activity: s.activity })) }, drive: R.drive || null, sheet: !!R.sheet, status: doc.status, createdAt: doc.createdAt }); R.saved = id; } catch (e2) {} }
  await loadHistory();
}

/* ---------------- preview ---------------- */
let pdfjs = null;
async function getPdfjs() {
  if (pdfjs) return pdfjs;
  const m = await import(new URL('gen/libs/pdf.min.js', location.href).href);
  m.GlobalWorkerOptions.workerSrc = new URL('gen/libs/pdf.worker.min.js', location.href).href;
  return (pdfjs = m);
}
async function previewPdf(blob, box) {
  box.innerHTML = '<p class="muted">Carregando a prévia…</p>';
  try {
    const lib = await getPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    box.innerHTML = '';
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n); const vp = pg.getViewport({ scale: 1.4 });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp, canvas: cv }).promise;
      box.appendChild(cv);
    }
  } catch (e) { box.innerHTML = '<p class="muted">Não consegui mostrar a prévia deste PDF aqui. Baixe o arquivo abaixo para conferir.</p>'; }
}
const pageURLs = {};
async function pageURL(n) { const k = (S.pk || '') + n; if (!pageURLs[k]) pageURLs[k] = URL.createObjectURL(await pageBlob(n)); return pageURLs[k]; }
const pc = v => (v * 100).toFixed(2) + '%';
function at(x, y, w, h) { return `left:${pc(x / 13.333)};top:${pc(y / 7.5)};width:${pc(w / 13.333)};height:${pc(h / 7.5)}`; }
async function slideHTML(spec) {
  const m = spec.meta, P = spec.plan || {}, out = [];
  const foot = esc(`${m.book}, Unit ${m.unit}, Class ${m.cls}  |  ${m.unitTitle}  ·  ${m.theme}`);
  const logo = '<img src="gen/img/logo.png" alt="" style="' + at(11.55, 0.28, 1.35, 0.46) + '">';
  const sec = {}; let n = 0;
  const C = YEngine.clean;
  const cardsH = (cards, x, y, w, h) => { const k = cards.length; if (!k) return ''; const vert = w < 8 && k > 1; return cards.map((c, i) => { const fills = ['#F3EEF9', '#E8F7FB', '#F4F8DC']; const pos = vert ? at(x, y + i * (h / k), w, h / k - 0.15) : at(x + i * (w / k), y, w / k - 0.2, h); return `<div class="bx" style="${pos};background:${fills[i % 3]}">${c.title ? '<b>' + esc(C(c.title)) + '</b>' : ''}${arr(c.lines).map(l => esc(C(l))).join('<br>')}</div>`; }).join(''); };
  out.push(`<div class="gn-sl cover"><div class="t" style="${at(0.7, 2.2, 8.4, 1.1)};color:#fff;font-size:4.2cqw">${esc(m.book + ', Unit ' + m.unit + ', Class ' + m.cls)}</div><div class="t" style="${at(0.7, 3.3, 8.4, 0.7)};color:#BDD142;font-size:2.8cqw">${esc(m.unitTitle)}</div><div class="st" style="${at(0.7, 4.1, 8.4, 0.9)};color:#fff;font-style:italic;font-size:2cqw">${esc(C(P.thread) || m.theme)}</div><div style="${at(9.3, 0.9, 3.6, 4.1)};background:#fff;border-radius:2cqw" class="em">${arr(P.cover_emojis).slice(0, 4).map(esc).join(' ')}</div><div style="${at(0.7, 0.6, 3.3, 1.1)};background:#fff;border-radius:1.5cqw;display:flex;align-items:center;justify-content:center"><img src="gen/img/logo.png" alt="" style="position:static;width:90%"></div></div>`);
  n++;
  out.push(`<div class="gn-sl">${logo}<div class="t" style="${at(0.5, 0.88, 10.8, 0.8)}">${esc(C(P.thread) || m.theme)}</div>${arr(P.can_dos).slice(0, 4).map((t, i) => `<div class="bx" style="${at(0.5, 2.3 + i * 1.1, 7.8, 0.9)};background:${['#F4F8DC', '#E8F7FB', '#F3EEF9', '#F4F8DC'][i]}">✓ ${esc(C(t))}</div>`).join('')}<div class="ins" style="${at(8.7, 2.2, 4.15, 4.3)}"><b>INSIRA AQUI</b>${esc(C(P.insira))}</div><div class="ft" style="${at(0.5, 7.02, 10, 0.3)}">${foot}</div></div>`);
  n++;
  for (const sl of arr(spec.slides)) {
    if (!sl || /homework/i.test(String(sl.section))) continue;
    n++; const s = C(sl.section) || 'Activity'; sec[s] = (sec[s] || 0) + 1;
    const lab = `Class ${String(m.cls).padStart(2, '0')}, ${s}, slide ${String(sec[s]).padStart(2, '0')}`;
    let h = `<div class="gn-sl">${logo}<div class="chip" style="${at(0.5, 0.35, Math.max(2.6, 0.105 * lab.length + 0.6), 0.42)}">${esc(lab)}</div><div class="t" style="${at(0.5, 0.88, sl.timer_min ? 10.2 : 10.8, 0.8)}">${esc(C(sl.title))}</div>`;
    if (sl.subtitle) h += `<div class="st" style="${at(0.5, 1.62, 10.2, 0.45)}">${esc(C(sl.subtitle))}</div>`;
    if (Number(sl.timer_min)) h += `<div class="tm" style="${at(11.0, 0.95, 1.83, 0.98)}">⏱ ${Number(sl.timer_min)}:00</div>`;
    const y0 = 2.15, h0 = (sl.band ? 6.1 : 6.85) - y0; let x = 0.5, w = 12.33;
    const im = sl.image;
    const has = arr(sl.cards).length || arr(sl.items).length || arr(sl.options).length || (sl.table && arr(sl.table.headers).length);
    if (im && im.kind) {
      const iw = sl.layout === 'answers' ? 4.6 : (im.kind === 'book' ? 6.2 : 5.4), W = has ? iw : 12.33;
      if (im.kind === 'book') { try { h += `<img src="${await pageURL(Number(im.page))}" alt="SB p. ${esc(im.page)}" style="${at(0.5, y0, W, h0)}">`; } catch (e) {} }
      else if (im.kind === 'material') { const sec2 = arr(spec.material && spec.material.sections).find(q => q.id === im.id); h += `<div class="ins" style="${at(0.5, y0, W, h0)};border-style:solid;background:#F3EEF9"><b>Material ${esc(im.id)}</b>${esc(sec2 ? sec2.title : '')}</div>`; }
      else if (im.kind === 'emoji') h += `<div class="em" style="${at(0.5, y0, W, h0)}">${arr(im.chars).slice(0, 4).map(esc).join(' ')}</div>`;
      else if (im.kind === 'insira') h += `<div class="ins" style="${at(0.5, y0, W, h0)}"><b>INSIRA AQUI</b>${esc(C(im.text))}</div>`;
      if (has) { x = 0.5 + iw + 0.3; w = 12.33 - iw - 0.3; }
    }
    const L = sl.layout;
    if (L === 'options' && arr(sl.options).length) { const ops = arr(sl.options).slice(0, 4); h += cardsH(ops.map(o => ({ title: '', lines: [o] })), x, y0, w, h0).replace(/class="bx"/g, 'class="bx" data-o'); }
    else if (L === 'table' && sl.table && arr(sl.table.headers).length) h += `<div style="${at(x, y0, w, h0)};overflow:hidden"><table><tr>${arr(sl.table.headers).map(t => '<th>' + esc(C(t)) + '</th>').join('')}</tr>${arr(sl.table.rows).map((r, ri) => '<tr>' + arr(sl.table.headers).map((_, j) => `<td style="background:${['#F3EEF9', '#E8F7FB', '#F4F8DC'][j % 3]}">${esc(C(arr(r)[j]))}</td>`).join('') + '</tr>').join('')}</table></div>`;
    else if (L === 'answers') h += `<div class="bx" style="${at(x, y0, w, h0)};background:#F4F8DC">${arr(sl.items).map(t => String(t).startsWith('#') ? '<b>' + esc(C(String(t).slice(1))) + '</b>' : '✓ ' + esc(C(t))).join('<br>')}</div>`;
    else if (L === 'big') h += `<div class="bx" style="${at(x, y0, w, h0)};background:#E8F7FB;display:flex;align-items:center;justify-content:center;text-align:center;font-size:3.4cqw;font-weight:700;color:#5C358C">${arr(sl.items).map(t => esc(C(t))).join('<br>')}</div>`;
    else if (L === 'list' || (!arr(sl.cards).length && arr(sl.items).length)) h += `<div class="bx" style="${at(x, y0, w, h0)};background:#F3EEF9">${arr(sl.items).map(t => '• ' + esc(C(t))).join('<br>')}</div>`;
    else h += cardsH(arr(sl.cards).slice(0, 4), x, y0, w, h0);
    if (sl.band) h += `<div class="band" style="${at(0.5, 6.25, 12.33, 0.6)}">${esc(C(sl.band))}</div>`;
    h += `<div class="ft" style="${at(0.5, 7.02, 10, 0.3)}">${foot}</div><div class="ft" style="${at(12.2, 7.02, 0.7, 0.3)};text-align:right">${n}</div></div>`;
    out.push(h);
  }
  n++;
  out.push(`<div class="gn-sl">${logo}<div class="t" style="${at(0.5, 0.88, 10.8, 0.8)}">Homework</div>${cardsH(arr(m.homework_items).map(x => ({ title: x[0], lines: [x[1]] })), 0.5, 2.6, 12.33, 3)}</div>`);
  return out.join('');
}
let pvTab = 'slides';
async function renderPreview() {
  const box = $('pv'); if (!S.run) return;
  document.querySelectorAll('#pane-gerar .gn-pvtabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pv === pvTab)));
  if (pvTab === 'slides') { box.innerHTML = '<p class="muted">Montando a prévia dos slides…</p>'; box.innerHTML = await slideHTML(specOf(S.run)); }
  else await previewPdf(S.files[pvTab === 'plano' ? 0 : 2].blob, box);
}
async function showReview(R) {
  S.pk = prefixOf(R.meta.book);
  showFiles(specOf(R), S.files);
  $('review').hidden = !!R.approved;
  $('adjLog').innerHTML = arr(R.log).map(l => `<li>${esc(new Date(l.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))} · ${esc(l.parts.join(', '))}: ${esc(l.req)}</li>`).join('');
  await renderPreview();
}

/* ---------------- smart theme ---------------- */
S.uses = [];
async function loadUses() {
  const list = [];
  try { const sn = await S.db.doc('gencfg/themes').get(); if (sn.exists) list.push(...arr(sn.data().uses)); } catch (e) {}
  for (const h of S.history) if (h.status === 'hub' && h.meta) list.push({ book: h.meta.book, unit: h.meta.unit, cls: h.meta.cls, theme: h.meta.theme });
  S.uses = list;
}
const norm = t => String(t || '').trim().toLowerCase();
function themeClasses(u, theme) { const s = new Set(); for (const x of S.uses) if (x.book === S.data.book && x.unit === u && norm(x.theme) === norm(theme)) s.add(Number(x.cls)); return s; }
function themeUses(u, theme, cls) { const s = themeClasses(u, theme); s.delete(Number(cls)); return s.size; }
function currentTheme() { return $('theme').value === '__other' ? $('themeOther').value.trim() : $('theme').value; }
async function recordTheme(meta) {
  try {
    const ref = S.db.doc('gencfg/themes'); const sn = await ref.get();
    const uses = sn.exists ? arr(sn.data().uses).filter(x => !(x.book === meta.book && x.unit === meta.unit && Number(x.cls) === meta.cls)) : [];
    uses.push({ book: meta.book, unit: meta.unit, cls: meta.cls, theme: meta.theme });
    await ref.set({ uses }); await loadUses();
  } catch (e) {}
}
let recSeq = 0;
function fillThemes(rec) {
  if (isAll()) return;
  const u = unit(), c = klass();
  const opts = u.themes.map(t => ({ t, n: themeUses(u.n, t, c.n), mine: themeClasses(u.n, t).has(c.n) }));
  const used = [...new Set(S.uses.filter(x => x.book === S.data.book && x.unit === u.n).map(x => x.theme))].filter(t => !u.themes.some(z => norm(z) === norm(t)));
  used.forEach(t => opts.push({ t, n: themeUses(u.n, t, c.n), mine: themeClasses(u.n, t).has(c.n) }));
  if (rec) opts.sort((a, b) => (norm(b.t) === norm(rec) ? 1 : 0) - (norm(a.t) === norm(rec) ? 1 : 0));
  const prev = $('theme').value;
  $('theme').innerHTML = opts.map(o => {
    const full = o.n >= 2, star = rec && norm(o.t) === norm(rec);
    const tag = full ? ' — já usado em 2 aulas' : o.n === 1 ? ' — usado em 1 aula' : '';
    return `<option value="${esc(o.t)}"${full ? ' disabled' : ''}>${star ? '★ ' : ''}${esc(o.t)}${tag}${o.mine ? ' (nesta aula)' : ''}</option>`;
  }).join('') + '<option value="__other">Outro tema…</option>';
  const pick = rec && opts.find(o => norm(o.t) === norm(rec) && o.n < 2) ? opts.find(o => norm(o.t) === norm(rec)).t : (opts.find(o => o.t === prev && o.n < 2) || opts.find(o => o.n < 2) || {}).t;
  if (pick) $('theme').value = pick;
  $('themeOther').hidden = $('theme').value !== '__other';
}
async function suggestTheme() {
  if (isAll()) return;
  const seq = ++recSeq, u = unit(), c = klass(), tip = $('themeTip');
  fillThemes();
  // continuity: the pair 1-2, 3-4, 5-6 shares the theme
  if (c.n % 2 === 0) {
    const prev = S.uses.find(x => x.book === S.data.book && x.unit === u.n && Number(x.cls) === c.n - 1);
    if (prev && themeUses(u.n, prev.theme, c.n) < 2) {
      fillThemes(prev.theme);
      tip.hidden = false; tip.innerHTML = `<b>★ Sugestão: ${esc(prev.theme)}</b><br>Continua o tema da Class ${c.n - 1}: cada tema fica em 2 aulas seguidas.`;
      return;
    }
  }
  const avail = u.themes.filter(t => themeUses(u.n, t, c.n) === 0);
  const used = u.themes.filter(t => themeUses(u.n, t, c.n) > 0);
  if (!S.sample || !avail.length) { tip.hidden = !avail.length ? false : true; if (!avail.length) tip.textContent = 'Todos os temas sugeridos já foram usados nesta unidade. Use "Outro tema…".'; return; }
  tip.hidden = false; tip.textContent = 'Escolhendo o tema mais adequado para esta aula…';
  try {
    const U = await loadUnit(u.n);
    let sbt = ''; for (let p = c.pages[0]; p <= c.pages[1]; p++) sbt += `\n[p. ${p}] ` + String(U.sb[p] || '').slice(0, 900);
    const r = await S.sample.json(`Você ajuda a escolher o tema cultural (filme, série, jogo, livro) de uma aula de inglês do Yázigi para adolescentes de ${S.data.age} anos (${S.data.level}).
Livro ${S.data.book}, Unit ${u.n} "${u.title}", Class ${c.n}. Seções: ${c.sections.join(', ')}.
Conteúdo das páginas da aula (OCR):${sbt.slice(0, 5000)}
Cenas sugeridas pelo Yázigi para a unidade: ${u.scenes}
Temas DISPONÍVEIS (use exatamente estes nomes): ${JSON.stringify(avail)}
Já usados nesta unidade (evite): ${JSON.stringify(used)}
Escolha o tema que cria as situações mais naturais para o conteúdo e o objetivo linguístico DESTA aula (e que renda também a aula seguinte, já que cada tema cobre 2 aulas). Responda só com JSON: {"ranking":[{"theme":"nome exato","why":"1 frase em português ligando o tema ao conteúdo da aula"}]} com os 3 melhores.`,
      { modelTier: 'quick', cache: { gcTime: 86400000 } });
    if (seq !== recSeq) return;
    const top = arr(r && r.ranking).filter(x => avail.some(t => norm(t) === norm(x.theme)));
    if (!top.length) { tip.hidden = true; return; }
    const best = avail.find(t => norm(t) === norm(top[0].theme));
    fillThemes(best);
    tip.innerHTML = `<b>★ Sugestão: ${esc(best)}</b><br>${esc(top[0].why)}` + (top[1] ? `<br><span class="muted">Outras boas opções: ${top.slice(1, 3).map(x => esc(x.theme)).join(', ')}</span>` : '');
  } catch (e) { if (seq === recSeq) tip.hidden = true; }
}



/* ---------------- closed activity lists (Aula Lexical / Aula Metalinguística) ---------------- */
const ALLOWED = {
  warm: ['Tic-tac-toe', 'Quiz', 'Matching', 'This or that', 'Mystery blurry image', 'Emoji Decoder', 'Collaborative Storytelling', 'Spin the Wheel', 'Spot the Difference'],
  prels: ['Word Prediction', 'Image Sequencing', 'Emoji Storyboarding', 'Key Word', 'False Rumors', 'Pre-vocabulary', 'Order', 'Word Bingo', 'First and Last'],
  ls: ['Global comprehension', 'Specific information', 'Language awareness', 'Gallery walk', 'Scavenger Hunt', 'Running Dictation', 'Jigsaw', 'Role-playing', 'Role play', 'Comic Strip', 'Interviewer Challenge', "What's Next", 'What’s Next'],
  prewa: ['Categorization Challenge', 'Odd one out', 'Word cloud race', 'Meme matching', 'Word Ranking'],
  wa: ['Visual scaffolding', 'Chunks in context', 'Analyse', 'Analyze', 'Game', 'Wordwall', "Student's book", 'Student’s book'],
  predi: ['Taboo', 'Photo Prompt', "What's the Story", 'Expert Interview', 'Sentence Starters', 'Opinion Lineup', 'Keyword Dice'],
  di: ['Information Gap', 'Digital Twin', 'Role-playing', 'Role play', 'Problem-solving', 'Mingle', 'Gallery Walk', 'Speed dating', 'Wheel of names', 'Find Someone Who'],
  so: ['Pattern Detectives', 'Sentence Auction', 'Broken', 'Concept Checking', 'Mystery Box', 'Human Sentence', "Student's book", 'Student’s book']
};
const BANNED = ['simon says', 'simone says', 'hot potato', 'pictionary', 'charades', 'hangman', 'musical chairs', 'telephone game', 'chinese whispers', 'heads up', 'duck duck'];
function stageKind(name) {
  const n = String(name || '').toLowerCase();
  if (/pre-?\s*task.*life/.test(n)) return 'prels';
  if (/pre-?\s*task.*words/.test(n)) return 'prewa';
  if (/pre-?\s*task.*diving/.test(n)) return 'predi';
  if (/warm/.test(n)) return 'warm';
  if (/life scenes/.test(n)) return 'ls';
  if (/words alive/.test(n)) return 'wa';
  if (/diving in/.test(n)) return 'di';
  if (/spot on/.test(n)) return 'so';
  return null;
}
function badStages(plan) {
  const bad = [];
  for (const st of arr(plan && plan.stages)) {
    const act = String(st.activity || ''), low = act.toLowerCase(), k = stageKind(st.name);
    const all = [act, ...arr(st.prep), ...arr(st.perf), ...arr(st.acc)].join(' ').toLowerCase();
    const banned = BANNED.find(b => all.includes(b));
    if (banned) { bad.push(`${st.name}: "${banned}" não faz parte da metodologia`); continue; }
    if (k && !ALLOWED[k].some(a => low.includes(a.toLowerCase()))) bad.push(`${st.name}: "${act}" não está na lista desta etapa (${ALLOWED[k].join(', ')})`);
  }
  return bad;
}
async function enforcePlan(R, ctxTxt, idx) {
  for (let t = 0; t < 2; t++) {
    const bad = badStages(R.plan); if (!bad.length) return;
    setStep(idx, 'run', 'corrigindo atividades fora da metodologia…');
    const v = await ask(ctxTxt + '\n\n=== PLANO ATUAL ===\n' + JSON.stringify(R.plan) + '\n\n=== CORREÇÃO OBRIGATÓRIA ===\nEstas etapas usam atividades que NÃO são da metodologia Yázigi:\n- ' + bad.join('\n- ') +
      '\nTroque cada uma por um tipo da lista fechada daquela etapa (nome exato), ajustando os passos, sem mudar o resto do plano. Não use Simon Says, Hot Potato, Pictionary, Charades, Hangman nem nada fora das listas.\n\n' + SCHEMA_PLAN, null, idx, 'correção: ');
    if (v && Array.isArray(v.stages)) R.plan = v;
  }
}

/* ---------------- whole unit ---------------- */
const isAll = () => $('cls').value === 'all';
const PAIRS = [[1, 2], [3, 4], [5, 6]];
function pairOf(n) { return PAIRS.findIndex(p => p.includes(n)); }
function unitThemeSelects() { return [0, 1, 2].map(i => $('ut' + i)); }
function fillUnitThemes(recs) {
  const u = unit();
  const box = $('unitThemes');
  box.innerHTML = PAIRS.map((p, i) => {
    const fixed = S.uses.find(x => x.book === S.data.book && x.unit === u.n && p.includes(Number(x.cls)));
    const opts = u.themes.map(t => {
      const n = [...themeClasses(u.n, t)].filter(c => !p.includes(c)).length;
      return `<option value="${esc(t)}"${n >= 1 && !(fixed && norm(fixed.theme) === norm(t)) ? ' disabled' : ''}>${esc(t)}${n >= 1 && !(fixed && norm(fixed.theme) === norm(t)) ? ' — já usado nesta unidade' : ''}</option>`;
    }).join('');
    return `<label class="gl" for="gnut${i}">Classes ${p[0]} e ${p[1]}${fixed ? ' (já aprovada com este tema)' : ''}</label><select id="gnut${i}">${opts}</select>`;
  }).join('') + '<div id="gnutTip" class="gn-tip" hidden></div>';
  unitThemeSelects().forEach((sel, i) => {
    const fixed = S.uses.find(x => x.book === S.data.book && x.unit === u.n && PAIRS[i].includes(Number(x.cls)));
    const want = fixed ? fixed.theme : (recs && recs[i]);
    const o = [...sel.options].find(o => !o.disabled && (!want || norm(o.value) === norm(want)));
    const fallback = [...sel.options].find(o => !o.disabled && !unitThemeSelects().slice(0, i).some(s => s.value === o.value));
    sel.value = (o && want ? o : fallback || sel.options[0]).value;
  });
}
async function suggestUnitThemes() {
  const seq = ++recSeq, u = unit();
  fillUnitThemes();
  const tip = $('utTip'); if (!S.sample) return;
  const fixed = PAIRS.map(p => S.uses.find(x => x.book === S.data.book && x.unit === u.n && p.includes(Number(x.cls))));
  if (fixed.every(Boolean)) return;
  const avail = u.themes.filter(t => themeClasses(u.n, t).size === 0);
  if (avail.length < fixed.filter(f => !f).length) { tip.hidden = false; tip.textContent = 'Faltam temas sugeridos livres nesta unidade; ajuste os seletores.'; return; }
  tip.hidden = false; tip.textContent = 'Escolhendo os temas mais adequados para cada par de aulas…';
  try {
    const U = await loadUnit(u.n);
    const desc = u.classes.map(c => { let t = ''; for (let p = c.pages[0]; p <= c.pages[1] && t.length < 700; p++) t += ' ' + String(U.sb[p] || '').slice(0, 350); return `Class ${c.n} (${c.sections.join(', ')}):${t.replace(/\s+/g, ' ')}`; }).join('\n');
    const r = await S.sample.json(`Você escolhe os temas culturais de uma unidade de inglês do Yázigi (${S.data.book}, ${S.data.age} anos, ${S.data.level}), Unit ${u.n} "${u.title}". Cada tema cobre 2 aulas seguidas: Classes 1-2, 3-4 e 5-6; os 3 temas devem ser diferentes.
Conteúdo das aulas (OCR resumido):
${desc.slice(0, 7000)}
Cenas sugeridas pelo Yázigi: ${u.scenes}
Temas DISPONÍVEIS (use exatamente estes nomes): ${JSON.stringify(avail)}
${fixed.map((f, i) => f ? `Par ${i + 1} já tem o tema "${f.theme}" (não mude).` : '').join(' ')}
Responda só com JSON: {"pairs":[{"classes":"1-2","theme":"nome exato","why":"1 frase"},{"classes":"3-4",...},{"classes":"5-6",...}]}`, { modelTier: 'quick', cache: { gcTime: 86400000 } });
    if (seq !== recSeq) return;
    const ps = arr(r && r.pairs);
    const recs = PAIRS.map((p, i) => fixed[i] ? fixed[i].theme : ((ps[i] && avail.find(t => norm(t) === norm(ps[i].theme))) || null));
    fillUnitThemes(recs);
    const t2 = $('utTip'); t2.hidden = false;
    t2.innerHTML = '<b>★ Sugestão para a unidade</b><br>' + PAIRS.map((p, i) => `Classes ${p[0]}-${p[1]}: <b>${esc(recs[i] || '-')}</b>${!fixed[i] && ps[i] ? ' · ' + esc(ps[i].why) : ''}`).join('<br>');
  } catch (e) { if (seq === recSeq) $('utTip').hidden = true; }
}
function onClassChange() {
  const all = isAll();
  $('theme').closest('.gn-single').hidden = all; $('unitThemes').hidden = !all;
  $('go').textContent = all ? 'Gerar a unidade inteira' : 'Gerar aula';
  if (all) { $('clsInfo').textContent = 'Gera as 6 aulas em sequência, cada uma com o próprio plano, material e slides. Você revisa e aprova cada aula (ou todas de uma vez).'; suggestUnitThemes(); }
  else { showClass(); suggestTheme(); }
}
async function buildRun(R, c) {
  const meta = R.meta;
  S.U = await loadUnit(meta.unit, prefixOf(meta.book));
  const ctxTxt = buildContext(meta, c);
  const imgs = await pageImages(c);
  if (!R.plan) R.plan = await ask(ctxTxt + '\n\n=== TAREFA 1: PLANO ===\n' + SCHEMA_PLAN, imgs, 0);
  if (!R.plan || !Array.isArray(R.plan.stages)) throw new Error('O plano veio incompleto.');
  await enforcePlan(R, ctxTxt, 0);
  setStep(0, 'ok', R.plan.lesson_type || '');
  if (!R.material) R.material = await ask(ctxTxt + '\n\n=== PLANO JÁ DEFINIDO ===\n' + JSON.stringify(R.plan) + '\n\n=== TAREFA 2: MATERIAL IMPRIMÍVEL ===\n' + SCHEMA_MAT, null, 1);
  setStep(1, 'ok', arr(R.material.sections).length + ' itens');
  if (!R.slides) {
    const mats = arr(R.material.sections).map(s => s.id + ': ' + s.title).join('; ');
    let sl = await ask(ctxTxt + '\n\n=== PLANO JÁ DEFINIDO ===\n' + JSON.stringify(R.plan) + '\n\n=== MATERIAIS IMPRESSOS (ids) ===\n' + mats + '\n\n=== TAREFA 3: SLIDES ===\n' + SCHEMA_SLIDES, imgs, 2);
    if (sl && !Array.isArray(sl) && Array.isArray(sl.slides)) sl = sl.slides;
    if (!Array.isArray(sl)) throw new Error('Os slides vieram num formato inesperado.');
    R.slides = sl;
  }
  setStep(2, 'ok', R.slides.length + 3 + ' slides');
}
function metaFor(u, c, theme) {
  const hw = c.homework.split('·').map(x => x.trim()).filter(Boolean).map(x => { const k = x.indexOf(':'); return k > 0 ? [x.slice(0, k).trim(), x.slice(k + 1).trim()] : ['Homework', x]; });
  return { book: S.data.book, unit: u.n, unitTitle: u.title, cls: c.n, pages: c.pages, sections: c.sections, theme, creator: $('creator').value.trim() || 'Não informado', notes: $('notes').value.trim(), homework_items: hw, sheetTab: S.data.sheet_tab };
}
S.unitRuns = null; let unitStop = false;
function renderUnitList() {
  const L = S.unitRuns; if (!L) { $('unitList').hidden = true; return; }
  $('unitList').hidden = false;
  const pend = L.filter(r => r.R && r.R.slides && !r.R.approved).length;
  $('unitList').innerHTML = '<h3 class="gn-h3">Aulas da unidade</h3>' + L.map((r, i) => {
    const st = r.st === 'ok' ? (r.R.approved ? 'no Hub' : 'pronta para revisar') : r.st === 'run' ? 'gerando…' : r.st === 'err' ? (r.err === 'excluída' ? 'rascunho excluído' : 'erro: ' + r.err) : 'na fila';
    return `<div class="gn-urow" data-st="${r.R && r.R.approved ? 'hub' : r.st}"><span class="dot"></span><div><b>Class ${r.c.n}</b> · ${esc(r.theme)}<br><span class="muted">${esc(st)}</span></div><div class="hact">${r.st === 'ok' ? `<button class="gn-sec" data-u="${i}" data-a="open">Revisar</button>` : ''}${r.st === 'err' ? `<button class="gn-sec" data-u="${i}" data-a="redo">Gerar de novo</button>` : ''}</div></div>`;
  }).join('') + (pend ? `<div class="gn-drive" style="margin-top:12px"><p class="muted" style="margin:0 0 8px">Em cada aula, use Revisar para baixar os 3 arquivos. Coloque tudo na pasta da unidade no Drive e cole o link aqui.</p><label class="gn-lbl" for="gnunitLink">Link da pasta da unidade no Drive</label><input id="gnunitLink" type="url" inputmode="url" placeholder="https://drive.google.com/drive/folders/..."></div><button class="gn-go gn-ok" id="gnapproveAll" style="margin-top:12px">Registrar todas (${pend}) na planilha e no Hub</button>` : '');
  $('unitList').querySelectorAll('button[data-u]').forEach(b => b.addEventListener('click', async () => {
    const r = L[Number(b.dataset.u)];
    if (b.dataset.a === 'open') { S.run = r.R; S.files = await buildFiles(specOf(r.R)); $('result').hidden = false; await showReview(r.R); $('result').scrollIntoView({ behavior: 'smooth' }); }
    else { r.R = { meta: metaFor(unit(), r.c, r.theme), plan: null, material: null, slides: null, log: [] }; await runUnitItems([r]); }
  }));
  const ap = $('approveAll'); if (ap) ap.addEventListener('click', approveAll);
}
async function runUnitItems(items) {
  busy(true); unitStop = false; $('progress').hidden = false;
  for (const r of items) {
    if (unitStop) break;
    r.st = 'run'; renderUnitList(); initSteps(); setStep(3, 'wait', ''); setStep(4, 'wait', 'depois da aprovação'); setStep(5, 'wait', 'depois da aprovação');
    note(`Gerando a Class ${r.c.n} (${items.indexOf(r) + 1} de ${items.length})…`, '');
    try {
      await buildRun(r.R, r.c);
      setStep(3, 'run', 'montando…'); await buildFiles(specOf(r.R)); setStep(3, 'ok', 'pronta');
      r.st = 'ok'; await saveLesson(r.R);
    } catch (e) { r.st = 'err'; r.err = errMsg(e); if (e && e.code === 'cancelled') unitStop = true; if (e && (e.code === 'rate_limited' || e.code === 'not_granted')) unitStop = true; }
    renderUnitList();
  }
  busy(false);
  const ok = S.unitRuns.filter(r => r.st === 'ok').length;
  note(unitStop ? `Parado. ${ok} de ${S.unitRuns.length} aulas prontas. Você pode revisar as prontas e gerar de novo as que faltam.` : `${ok} de ${S.unitRuns.length} aulas prontas. Revise cada uma (pré-visualização e ajustes) e aprove.`, ok === S.unitRuns.length ? 'ok' : 'warn');
}
async function generateUnit() {
  if (!S.sample) { note('Abra o Hub pelo claude.ai para gerar.', 'warn'); return; }
  const u = unit(); const themes = unitThemeSelects().map(s => s.value);
  if (new Set(themes).size < 3) { note('Escolha 3 temas diferentes, um para cada par de aulas.', 'warn'); return; }
  S.unitRuns = u.classes.map(c => { const theme = themes[pairOf(c.n)] || themes[2]; return { c, theme, st: 'wait', R: { meta: metaFor(u, c, theme), plan: null, material: null, slides: null, log: [] } }; });
  $('result').hidden = true; $('retry').hidden = true;
  renderUnitList();
  await runUnitItems(S.unitRuns);
}
async function approveAll() {
  const L = S.unitRuns.filter(r => r.st === 'ok' && !r.R.approved);
  const link = ($('unitLink') && $('unitLink').value.trim()) || '';
  if (!DRIVE_RE.test(link)) { note('Cole o link da pasta da unidade no Drive antes de registrar.', 'warn'); if ($('unitLink')) $('unitLink').focus(); return; }
  busy(true); const ap = $('approveAll'); if (ap) ap.disabled = true;
  let done = 0;
  for (const r of L) {
    note(`Registrando a Class ${r.c.n} na planilha…`, '');
    try {
      const spec = specOf(r.R);
      if (!r.R.drive || r.R.drive.url !== link) { r.R.drive = { url: link, manual: true }; r.R.sheet = false; }
      if (!r.R.sheet) { await appendSheet(spec, r.R.drive.url); r.R.sheet = true; }
      r.R.approved = true; r.R.hubSync = false; await recordTheme(r.R.meta); await saveLesson(r.R); done++;
    } catch (e) { note(`Erro na Class ${r.c.n}: ${errMsg(e)}`, 'err'); break; }
    renderUnitList();
  }
  busy(false); renderUnitList();
  if (done === L.length) note(`${done} aulas registradas na planilha. Elas aparecem em Aulas semi-prontas na próxima atualização do Hub.`, 'ok');
}

/* ---------------- delete drafts ---------------- */
function armDelete(b) {
  if (b.dataset.armed === '1') return true;
  b.dataset.armed = '1'; const t = b.textContent; b.textContent = 'Confirmar exclusão';
  setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = t; } }, 4000);
  return false;
}
async function deleteDraft(id) {
  const h = S.history.find(x => x.id === id);
  if (!h || h.status === 'hub') { note('Aulas já aprovadas não podem ser excluídas por aqui.', 'warn'); return; }
  try { await S.db.doc('genlessons/' + id).delete(); }
  catch (e) { note('Não consegui excluir agora. Tente de novo.', 'err'); return; }
  if (S.run && S.run.saved === id) { S.run = null; S.files = null; $('result').hidden = true; $('progress').hidden = true; }
  if (S.unitRuns) for (const r of S.unitRuns) if (r.R && r.R.saved === id) { r.st = 'err'; r.err = 'excluída'; r.R = { meta: r.R.meta, plan: null, material: null, slides: null, log: [] }; }
  await loadHistory(); if (S.unitRuns) renderUnitList();
  note('Rascunho excluído. Você pode gerar essa aula de novo.', 'ok');
}

/* ---------------- render files ---------------- */
function dataURL(blob) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); }); }
function loadImg(src) { return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; }); }
async function buildFiles(spec) {
  S.pk = prefixOf(spec.meta.book);
  const cacheURL = {}, timers = {};
  const url = async p => cacheURL[p] || (cacheURL[p] = await dataURL(await fetchBlob(p)));
  for (const sl of arr(spec.slides)) if (sl && Number(sl.timer_min)) { const f = YEngine.timerFile(sl.timer_min); if (!timers[f]) timers[f] = await url(f); }
  const logoImg = await loadImg(await url('img/logo.png'));
  const ctx = {
    PptxGenJS: window.PptxGenJS, PDFLib: window.PDFLib,
    img: url, timer: f => timers[f],
    bytes: async p => { try { return new Uint8Array(await (await fetchBlob(p)).arrayBuffer()); } catch (e) { return null; } },
    bookPage: async (n, part) => {
      if (!(n >= 1 && n <= 96)) return null;
      const src = await url('sb/p' + String(n).padStart(3, '0') + '.jpg'); const im = await loadImg(src);
      if (part !== 'top' && part !== 'bottom') return { data: src, w: im.naturalWidth, h: im.naturalHeight };
      const h = Math.round(im.naturalHeight / 2), top = part === 'top' ? 0 : im.naturalHeight - h;
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = h; cv.getContext('2d').drawImage(im, 0, top, cv.width, h, 0, 0, cv.width, h);
      return { data: cv.toDataURL('image/jpeg', 0.85), w: cv.width, h };
    },
    materialThumb: async id => {
      const sec = arr(spec.material && spec.material.sections).find(s => s.id === id); if (!sec) return null;
      const cv = YEngine.materialThumbCanvas(sec, logoImg, document);
      return { data: cv.toDataURL('image/png'), w: cv.width, h: cv.height, title: sec.title };
    },
    emoji: async ch => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 160; const g = cv.getContext('2d');
      g.font = '128px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(ch), 80, 90);
      const d = g.getImageData(0, 0, 160, 160).data; let any = false; for (let k = 3; k < d.length; k += 16) if (d[k]) { any = true; break; }
      return any ? cv.toDataURL('image/png') : null;
    }
  };
  const base = YEngine.fileBase(spec.meta);
  const sl = await YEngine.renderSlides(spec, ctx);
  // O conector do Drive recebe PDF só em base64, com limite de 1 MiB por envio:
  // cada PDF precisa ficar abaixo de ~680 KB. Se passar, refaz com as páginas do livro menores.
  const MAXPDF = 680 * 1024;
  const shrink = async (p, W, Q) => {
    const im = await loadImg(await url(p)); const r = Math.min(1, W / im.naturalWidth);
    const cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * r); cv.height = Math.round(im.naturalHeight * r);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
    const b = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', Q)); return new Uint8Array(await b.arrayBuffer());
  };
  const fitPdf = async render => {
    let out = await render(ctx);
    for (const [W, Q] of [[820, 0.7], [640, 0.6], [500, 0.5], [380, 0.45]]) {
      if (out.data.length <= MAXPDF) break;
      const c2 = Object.assign({}, ctx, { bytes: async p => /^sb\//.test(p) ? shrink(p, W, Q).catch(() => null) : ctx.bytes(p) });
      out = await render(c2);
    }
    return out;
  };
  const pl = await fitPdf(c => YEngine.renderPlan(spec, c));
  const mt = await fitPdf(c => YEngine.renderMaterial(spec, c));
  return [
    { kind: 'plano', name: base + ', plano de aula.pdf', blob: new Blob([pl.data], { type: 'application/pdf' }), mime: 'application/pdf' },
    { kind: 'slides', name: base + ', slides.pptx', blob: sl.data, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
    { kind: 'material', name: base + ', material.pdf', blob: new Blob([mt.data], { type: 'application/pdf' }), mime: 'application/pdf' }
  ];
}
function showFiles(spec, files) {
  const P = spec.plan || {};
  $('result').hidden = false;
  $('rTitle').textContent = YEngine.fileBase(spec.meta);
  $('rSub').textContent = (P.lesson_type || '') + ' · Tema: ' + spec.meta.theme + ' · Criado por ' + spec.meta.creator;
  $('rStages').innerHTML = arr(P.stages).map(s => `<div class="bar" style="flex:${Number(s.minutes) || 1}"><b>${esc(s.name)}</b><span>${esc(s.minutes)} min · ${esc(s.activity)}</span></div>`).join('');
  $('rFiles').innerHTML = files.map((f, i) => `<button class="file" data-i="${i}"><span class="ft">${f.kind === 'slides' ? 'PPTX' : 'PDF'}</span>${esc(f.name)}</button>`).join('');
  $('rFiles').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
    const f = files[Number(b.dataset.i)];
    if (!S.dl) { note('Download indisponível nesta visualização. Use a pasta do Drive.', 'warn'); return; }
    try { await S.dl.save({ filename: f.name, data: f.blob }); } catch (e) { if (e && e.code !== 'cancelled') note('Download recusado ou indisponível.', 'warn'); }
  }));
  const R = S.run;
  $('rDrive').innerHTML = R && R.drive && /^https:\/\//.test(R.drive.url) ? `<a href="${esc(R.drive.url)}" target="_blank" rel="noopener">Abrir a pasta da aula no Drive</a>` + (R.drive.fallback ? `<p class="warn">O conector do Drive não tem permissão para criar pastas em "Hub de Aulas". A aula foi para a pasta <a href="https://drive.google.com/drive/folders/${esc(S.cfg.fallback)}" target="_blank" rel="noopener">Aulas geradas pelo Hub</a>. Mova essa pasta uma vez para dentro de "Hub de Aulas" no Drive: as próximas aulas continuam caindo nela, já no lugar certo.</p>` : '') : '';
  $('rAssume').textContent = P.assumptions || '';
}

/* ---------------- Drive + Sheets ---------------- */
async function tool(server, name, input) { const r = await S.mcp.callTool(server, name, input); return r.payload; }
const qesc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
async function findFolder(parent, title) {
  const p = await tool('Google Drive', 'search_files', { query: `parentId = '${qesc(parent)}' and title = '${qesc(title)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, excludeContentSnippets: true, pageSize: 5 });
  const f = p && arr(p.files)[0]; return f ? f.id : null;
}
async function mkFolder(parent, title) {
  const p = await tool('Google Drive', 'create_file', { title, contentMimeType: 'application/vnd.google-apps.folder', parentId: parent });
  if (!p || !p.id) throw new Error('Não consegui criar a pasta ' + title);
  return p.id;
}
async function ensure(parent, title) { return (await findFolder(parent, title)) || mkFolder(parent, title); }
function b64(blob) { return dataURL(blob).then(u => u.slice(u.indexOf(',') + 1)); }
async function saveDrive(spec, files, host) {
  if (!S.mcp) throw new Error('Conectores indisponíveis nesta visualização.');
  const m = spec.meta;
  const clsTitle = `Class ${m.cls} – ${m.theme} (${m.creator}, ${new Date().toLocaleDateString('pt-BR')})`;
  const H = host || spec; const D = H._drive || (H._drive = { done: {} });
  let fallback = !!D.fallback, unitId, clsId = D.clsId;
  if (!clsId) {
    try {
      unitId = await ensure((bookOf(m.book) || {}).root || S.cfg.root, 'Unit ' + m.unit);
      clsId = await mkFolder(unitId, clsTitle);
    } catch (e) {
      if (e && (e.code === 'server_not_connected' || e.code === 'needs_reauth' || e.code === 'not_in_manifest')) throw e;
      fallback = true;
      const bookId = await ensure(S.cfg.fallback, m.book);
      unitId = await ensure(bookId, 'Unit ' + m.unit);
      clsId = await mkFolder(unitId, clsTitle);
    }
    D.clsId = clsId; D.fallback = fallback;
  }
  let fileArgs = false; try { fileArgs = !!(await S.mcp.listTools()).fileArgs; } catch (e) {}
  // O envio de arquivo ($file) do conector só aceita pptx/docx/xlsx; PDF vai em base64.
  const FILE_OK = /presentationml|wordprocessingml|spreadsheetml/;
  for (const f of files) {
    if (D.done[f.name]) continue;
    const ext = f.kind === 'slides' ? 'pptx' : 'pdf';
    const args = c => ({ title: f.name, parentId: clsId, base64Content: c, contentMimeType: f.mime, disableConversionToGoogleType: true });
    if (fileArgs && FILE_OK.test(f.mime)) {
      try { await tool('Google Drive', 'create_file', args({ $file: { data: f.blob, name: f.kind + '.' + ext, type: f.mime } })); }
      catch (e) { if (e && (e.code === 'server_not_connected' || e.code === 'needs_reauth')) throw e; await tool('Google Drive', 'create_file', args(await b64(f.blob))); }
    } else {
      await tool('Google Drive', 'create_file', args(await b64(f.blob)));
    }
    D.done[f.name] = true;
  }
  return { url: 'https://drive.google.com/drive/folders/' + clsId, id: clsId, fallback };
}
async function appendSheet(spec, url) {
  const m = spec.meta;
  const pg = m.pages[0] === m.pages[1] ? 'p. ' + m.pages[0] : 'pp. ' + m.pages[0] + '-' + m.pages[1];
  const row = ['Unit ' + m.unit, `Class ${m.cls} (${pg}): ${m.theme} · slides + plano de aula + material`, 'link drive', m.creator, `=HYPERLINK("${url}";"Abrir ↗")`, url];
  await tool('Google Sheets', 'append_values', { spreadsheetId: S.cfg.sheet, range: `'${m.sheetTab}'!A5:F5`, values: [row] });
}

let started = false;
const addScript = src => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.body.appendChild(e); });
window.loadGen = async () => {
  if (started) return; started = true;
  if (!window.claude || !claude.use) { init(); return; }
  try { if (!window.PptxGenJS) await addScript('gen/libs/pptxgen.bundle.js'); if (!window.PDFLib) await addScript('gen/libs/pdf-lib.min.js'); if (!window.YEngine) await addScript('gen/engine.js'); }
  catch (e) { note('Não consegui carregar o gerador. Recarregue a página.', 'err'); return; }
  init();
};
}
