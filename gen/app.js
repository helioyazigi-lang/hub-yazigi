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
async function loadUnit(n) { return unitCache[n] || (unitCache[n] = JSON.parse(new TextDecoder().decode(await dec('unit' + n + '.json')))); }
const pageCache = {};
async function pageBlob(n) { return pageCache[n] || (pageCache[n] = new Blob([await dec('sb/p' + String(n).padStart(3, '0') + '.json')], { type: 'image/jpeg' })); }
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
    S.data = JSON.parse(new TextDecoder().decode(await dec('meta.json')));
    S.method = S.data.method;
  } catch (e) { note('O gerador é só da coordenação (dono do Hub no claude.ai).', 'warn'); $('go').disabled = true; return; }
  fillUnits();
  try { $('creator').value = localStorage.getItem('gen_creator') || 'Hélio'; } catch (e) { $('creator').value = 'Hélio'; }
  $('creator').addEventListener('change', () => { try { localStorage.setItem('gen_creator', $('creator').value); } catch (e) {} });
  $('unit').addEventListener('change', () => { fillClasses(); fillThemes(); });
  $('cls').addEventListener('change', showClass);
  $('theme').addEventListener('change', () => { $('themeOther').hidden = $('theme').value !== '__other'; });
  $('go').addEventListener('click', generate);
  $('stop').addEventListener('click', () => S.ctl && S.ctl.abort());
  $('retry').addEventListener('click', () => generate(true));
  // capabilities
  use('sample').then(s => { S.sample = s; if (!s) note('A geração com Claude só funciona com o artefato aberto no claude.ai.', 'warn'); });
  use('mcp').then(m => { S.mcp = m; });
  use('downloads').then(d => { S.dl = d; });
  await loadCfg(); loadHistory();
}
function fillUnits() {
  $('unit').innerHTML = S.data.units.map(u => `<option value="${u.n}">Unit ${u.n} · ${esc(u.title)}</option>`).join('');
  $('unit').value = '2'; fillClasses(); fillThemes();
}
const unit = () => S.data.units.find(u => u.n === Number($('unit').value));
const klass = () => unit().classes.find(c => c.n === Number($('cls').value));
function fillClasses() {
  $('cls').innerHTML = unit().classes.map(c => `<option value="${c.n}">Class ${c.n} · ${c.pages[0] === c.pages[1] ? 'p. ' + c.pages[0] : 'pp. ' + c.pages[0] + '-' + c.pages[1]}</option>`).join('');
  showClass();
}
function fillThemes() {
  $('theme').innerHTML = unit().themes.map(t => `<option>${esc(t)}</option>`).join('') + '<option value="__other">Outro tema…</option>';
  $('themeOther').hidden = true;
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
    return `<div class="hrow"><div><b>${esc(m.book)}, Unit ${esc(m.unit)}, Class ${esc(m.cls)}</b> · ${esc(m.theme)}<br><span class="muted">${esc(m.creator)} · ${esc(new Date(h.createdAt).toLocaleString('pt-BR'))} · ${h.sheet ? 'na planilha' : 'fora da planilha'}</span></div>
      <div class="hact">${link}<button data-i="${i}" data-a="dl">Baixar de novo</button>${h.drive && h.drive.url ? '' : `<button data-i="${i}" data-a="save">Salvar no Drive</button>`}</div></div>`;
  }).join('');
  $('hist').querySelectorAll('button').forEach(b => b.addEventListener('click', async () => {
    const h = S.history[Number(b.dataset.i)]; if (!h.slides) { note('Esta aula foi salva sem o conteúdo completo.', 'warn'); return; }
    const spec = { meta: h.meta, plan: h.plan, material: h.material, slides: h.slides };
    b.disabled = true;
    try {
      const files = await buildFiles(spec);
      if (b.dataset.a === 'dl') showFiles(spec, files);
      else { const r = await saveDrive(spec, files); await appendSheet(spec, r.url); await S.db.doc('genlessons/' + h.id).update({ drive: r, sheet: true }); loadHistory(); }
    } catch (e) { note('Erro: ' + (e.message || e.code || e), 'err'); }
    b.disabled = false;
  }));
}

/* ---------------- context for Claude ---------------- */
function buildContext(meta, c) {
  const D = S.data, u = unit(), U = S.U || { sb: {}, tb: {}, scripts: {} };
  const sb = []; for (let p = c.pages[0]; p <= c.pages[1]; p++) sb.push(`--- SB p. ${p} ---\n${U.sb[p] || ''}`);
  const tb = []; for (let p = u.tb[0]; p <= u.tb[1]; p++) tb.push(`--- TB p. ${p} ---\n${U.tb[p] || ''}`);
  const scripts = c.sections.some(s => /Life Scenes|Hangout|Diving/.test(s)) ? [90, 91, 92, 93, 94, 95, 96].map(p => `--- SB p. ${p} (audio scripts) ---\n${U.scripts[p] || ''}`).join('\n') : '';
  const prev = S.history.find(h => h.meta && h.meta.unit === meta.unit && h.meta.cls === meta.cls - 1 && h.plan);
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
"stages":[{"name":"Warm-up","minutes":5,"activity":"tipo de atividade da metodologia","theme":"como o tema aparece","objective":"objetivo da etapa","prep":["passos (citar TB: quando vier do livro)"],"perf":["..."],"acc":["..."],"roles":"papéis do professor","materials":["M1"]}],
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
Regras: 1) timer_min (minutos) no primeiro slide de cada etapa cronometrada; 2) cada item de warm-up/jogo em um slide; 3) slide com task do livro usa image kind book com a página certa e vem seguido de um slide layout answers com as respostas do TB (itens; use "#" no início para subtítulos) — exceto open answers, que levam o Useful Language no próprio slide (cards Ask/Answer); 4) respostas de jogos criados também no slide seguinte; 5) quando a atividade usa material impresso, image kind material com o id; 6) Diving In/Find Someone Who: tabela com as perguntas exatas e follow-ups; 7) gamificação em tudo (times, pontos, opções A-D); 8) layout answers: "items"; layout options: "options"; layout table: "table"; layout list/big: "items"; layout cards: "cards" (1 a 3); 9) textos curtos, legíveis no projetor; 10) entre 18 e 40 slides.`;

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
  for (const p of pick) { try { out.push(await fetchBlob('sb/p' + String(p).padStart(3, '0') + '.jpg')); } catch (e) {} }
  return out;
}

/* ---------------- generation ---------------- */
const STEPS = ['Plano de aula', 'Material', 'Slides', 'Arquivos', 'Google Drive', 'Planilha do Hub'];
function setStep(i, st, extra) {
  const li = $('steps').children[i]; if (!li) return;
  li.dataset.st = st; li.querySelector('.ex').textContent = extra || '';
}
async function ask(prompt, images, i) {
  S.ctl = new AbortController();
  setStep(i, 'run', 'pensando…');
  const v = await S.sample.json(prompt, { modelTier: 'complex', images: images && images.length ? images : undefined, signal: S.ctl.signal, cache: false,
    onText: ({ text }) => setStep(i, 'run', 'escrevendo… ' + Math.round(text.length / 100) / 10 + 'k caracteres') });
  return v;
}
async function generate(isRetry) {
  if (!S.sample) { note('Abra este artefato no claude.ai para gerar (a geração usa o seu plano Claude).', 'warn'); return; }
  const u = unit(), c = klass();
  const theme = $('theme').value === '__other' ? $('themeOther').value.trim() : $('theme').value;
  if (!theme) { note('Escolha um tema cultural.', 'warn'); return; }
  const creator = $('creator').value.trim() || 'Não informado';
  const hw = c.homework.split('·').map(x => x.trim()).filter(Boolean).map(x => { const k = x.indexOf(':'); return k > 0 ? [x.slice(0, k).trim(), x.slice(k + 1).trim()] : ['Homework', x]; });
  const meta = { book: S.data.book, unit: u.n, unitTitle: u.title, cls: c.n, pages: c.pages, sections: c.sections, theme, creator, notes: $('notes').value.trim(), homework_items: hw, sheetTab: S.data.sheet_tab };
  const same = isRetry === true && S.run && S.run.meta.unit === meta.unit && S.run.meta.cls === meta.cls && S.run.meta.theme === meta.theme;
  if (!same) S.run = { meta, plan: null, material: null, slides: null, drive: null, sheet: false, saved: false };
  const R = S.run; R.meta.creator = creator;
  $('go').disabled = true; $('stop').hidden = false; $('retry').hidden = true; $('result').hidden = true; $('progress').hidden = false;
  $('steps').innerHTML = STEPS.map(s => `<li data-st="wait"><span class="dot"></span><span>${s}</span><span class="ex"></span></li>`).join('');
  note('Gerando a aula. Leva alguns minutos; pode deixar esta aba aberta.', '');
  let i = 0;
  try {
    S.U = await loadUnit(u.n);
    const ctxTxt = buildContext(meta, c);
    const imgs = await pageImages(c);
    if (!R.plan) { R.plan = await ask(ctxTxt + '\n\n=== TAREFA 1: PLANO ===\n' + SCHEMA_PLAN, imgs, 0); }
    if (!R.plan || !Array.isArray(R.plan.stages)) throw new Error('O plano veio incompleto. Tente de novo.');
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
    setStep(2, 'ok', R.slides.length + 2 + ' slides'); i = 3;
    const spec = { meta: R.meta, plan: R.plan, material: R.material, slides: R.slides };
    setStep(3, 'run', 'montando PDF e PowerPoint…');
    S.files = await buildFiles(spec);
    setStep(3, 'ok', '3 arquivos'); i = 4;
    showFiles(spec, S.files);
    if (!R.drive) { setStep(4, 'run', 'enviando…'); R.drive = await saveDrive(spec, S.files); }
    setStep(4, 'ok', R.drive.fallback ? 'pasta reserva' : 'salvo'); i = 5;
    if (!R.sheet) { setStep(5, 'run', 'registrando…'); await appendSheet(spec, R.drive.url); R.sheet = true; }
    setStep(5, 'ok', "aba " + S.data.sheet_tab);
    showFiles(spec, S.files);
    note(R.drive.fallback ? 'Aula salva na pasta reserva "Aulas geradas pelo Hub" (o conector não tem acesso à pasta Hub de Aulas). Veja o aviso abaixo.' : 'Aula pronta, salva no Drive e registrada na planilha.', R.drive.fallback ? 'warn' : 'ok');
  } catch (e) {
    const code = e && e.code;
    const msg = code === 'cancelled' ? 'Geração interrompida.' : code === 'rate_limited' ? 'Limite de uso do Claude atingido. Tente mais tarde.' :
      code === 'not_granted' ? 'É preciso permitir que o artefato use o Claude.' : code === 'invalid_json' ? 'A resposta veio fora do formato. Clique em Continuar.' :
      code === 'server_not_connected' ? `Conecte o ${e.server || 'conector'} em Configurações › Conectores do claude.ai.` : code === 'needs_reauth' ? `Reconecte o ${e.server || 'conector'} em Configurações › Conectores.` :
      (e && (e.message || e.code)) || String(e);
    setStep(i, 'err', msg);
    note(msg + (i >= 4 ? ' Os arquivos já podem ser baixados.' : ''), 'err');
    $('retry').hidden = false;
  } finally {
    $('go').disabled = false; $('stop').hidden = true;
    if (R.plan && R.slides && !R.saved) await saveLesson(R);
  }
}
async function saveLesson(R) {
  if (!S.db) return;
  const id = 'L' + Date.now();
  const doc = { meta: R.meta, plan: R.plan, material: R.material, slides: R.slides, drive: R.drive, sheet: R.sheet, createdAt: Date.now() };
  try { await S.db.doc('genlessons/' + id).set(JSON.parse(JSON.stringify(doc))); R.saved = id; }
  catch (e) { try { await S.db.doc('genlessons/' + id).set({ meta: R.meta, plan: { stages: arr(R.plan.stages).map(s => ({ name: s.name, activity: s.activity })) }, drive: R.drive || null, sheet: R.sheet, createdAt: Date.now() }); R.saved = id; } catch (e2) {} }
  loadHistory();
}

/* ---------------- render files ---------------- */
function dataURL(blob) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); }); }
function loadImg(src) { return new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; }); }
async function buildFiles(spec) {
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
  const pl = await YEngine.renderPlan(spec, ctx);
  const mt = await YEngine.renderMaterial(spec, ctx);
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
async function saveDrive(spec, files) {
  if (!S.mcp) throw new Error('Conectores indisponíveis nesta visualização.');
  const m = spec.meta;
  const clsTitle = `Class ${m.cls} – ${m.theme} (${m.creator}, ${new Date().toLocaleDateString('pt-BR')})`;
  let fallback = false, unitId, clsId;
  try {
    unitId = await ensure(S.cfg.root, 'Unit ' + m.unit);
    clsId = await mkFolder(unitId, clsTitle);
  } catch (e) {
    if (e && (e.code === 'server_not_connected' || e.code === 'needs_reauth' || e.code === 'not_in_manifest')) throw e;
    fallback = true;
    const bookId = await ensure(S.cfg.fallback, m.book);
    unitId = await ensure(bookId, 'Unit ' + m.unit);
    clsId = await mkFolder(unitId, clsTitle);
  }
  let fileArgs = false; try { fileArgs = !!(await S.mcp.listTools()).fileArgs; } catch (e) {}
  for (const f of files) {
    const ext = f.kind === 'slides' ? 'pptx' : 'pdf';
    const content = fileArgs ? { $file: { data: f.blob, name: f.kind + '.' + ext, type: f.mime } } : await b64(f.blob);
    await tool('Google Drive', 'create_file', { title: f.name, parentId: clsId, base64Content: content, contentMimeType: f.mime, disableConversionToGoogleType: true });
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
