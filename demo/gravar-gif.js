// Grava o GIF do README a partir da demonstração (dados fictícios), com um ponteiro que clica de verdade.
// Uso:  node demo/montar.js && node demo/gravar-gif.js      -> docs/demo.gif
// Precisa do Node 22 ou mais novo, do Google Chrome e do ffmpeg.
// Se o Chrome não estiver no lugar padrão, informe o caminho na variável CHROME.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const raiz = path.join(__dirname, '..');
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const trabalho = fs.mkdtempSync(path.join(os.tmpdir(), 'gif-demo-'));
const LARGURA = 1280, ALTURA = 860, TOPO = 84;   // TOPO = altura das duas faixas de cima
const esperar = ms => new Promise(r => setTimeout(r, ms));

// ---- Conversa com o Chrome (protocolo DevTools, sem biblioteca externa) ----

async function abrirChrome() {
  const perfil = path.join(trabalho, 'perfil');
  const processo = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + perfil, 'about:blank'], { stdio: 'ignore' });
  const arquivo = path.join(perfil, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(arquivo); i++) await esperar(100);
  const porta = fs.readFileSync(arquivo, 'utf8').split('\n')[0];
  const alvos = await (await fetch('http://127.0.0.1:' + porta + '/json/list')).json();
  const conexao = new WebSocket(alvos.find(a => a.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, erro) => { conexao.onopen = ok; conexao.onerror = erro; });
  const pendentes = new Map();
  let numero = 0;
  conexao.onmessage = m => {
    const r = JSON.parse(m.data);
    const p = pendentes.get(r.id);
    if (!p) return;
    pendentes.delete(r.id);
    r.error ? p.erro(new Error(r.error.message)) : p.ok(r.result);
  };
  const enviar = (method, params = {}) => new Promise((ok, erro) => {
    pendentes.set(++numero, { ok, erro });
    conexao.send(JSON.stringify({ id: numero, method, params }));
  });
  return { enviar, fechar: () => { conexao.close(); processo.kill(); } };
}

// ---- Gravação ----

const quadros = [];   // { arquivo, segundos }
let navegador, ponteiro = { x: LARGURA * 0.6, y: ALTURA * 0.55 };

async function naPagina(expressao) {
  const r = await navegador.enviar('Runtime.evaluate', { expression: expressao, returnByValue: true });
  if (r.exceptionDetails) throw new Error('Falhou na página: ' + expressao + '\n' + r.exceptionDetails.text);
  return r.result.value;
}

async function fotografar(segundos) {
  const { data } = await navegador.enviar('Page.captureScreenshot', { format: 'png' });
  const arquivo = path.join(trabalho, 'q' + String(quadros.length).padStart(4, '0') + '.png');
  fs.writeFileSync(arquivo, Buffer.from(data, 'base64'));
  quadros.push({ arquivo, segundos });
}

const legenda = texto => naPagina('gif.legenda(' + JSON.stringify(texto) + ')');

// Leva o ponteiro até o elemento, mostra o clique e clica.
async function clicar(expressao) {
  const alvo = await naPagina(`(() => {
    const e = ${expressao};
    if (!e) return null;
    let r = e.getBoundingClientRect();
    if (!e.closest('.toast') && (r.top < ${TOPO + 20} || r.bottom > innerHeight - 40)) { window.scrollBy(0, r.top - 320); r = e.getBoundingClientRect(); }
    return { x: r.left + Math.min(r.width / 2, 120), y: r.top + r.height / 2 };
  })()`);
  if (!alvo) throw new Error('Não achei o que clicar: ' + expressao);
  const inicio = ponteiro, passos = 8;
  for (let i = 1; i <= passos; i++) {
    const t = i / passos, s = t * t * (3 - 2 * t);   // começa e termina devagar
    ponteiro = { x: inicio.x + (alvo.x - inicio.x) * s, y: inicio.y + (alvo.y - inicio.y) * s };
    await naPagina(`gif.ponteiro(${ponteiro.x}, ${ponteiro.y})`);
    await navegador.enviar('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ponteiro.x, y: ponteiro.y });
    await fotografar(i === passos ? 0.25 : 0.05);
  }
  for (const raio of [12, 22, 30]) {
    await naPagina(`gif.clique(${ponteiro.x}, ${ponteiro.y}, ${raio})`);
    await fotografar(0.08);
  }
  await naPagina('gif.clique(0, 0, 0)');
  const botao = { x: ponteiro.x, y: ponteiro.y, button: 'left', clickCount: 1 };
  await navegador.enviar('Input.dispatchMouseEvent', { type: 'mousePressed', ...botao });
  await navegador.enviar('Input.dispatchMouseEvent', { type: 'mouseReleased', ...botao });
  await esperar(350);
}

async function digitar(expressao, texto) {
  const pedacos = 10;
  for (let i = 1; i <= pedacos; i++) {
    const parte = texto.slice(0, Math.round(texto.length * i / pedacos));
    await naPagina(`(() => { const e = ${expressao}; e.value = ${JSON.stringify(parte)};
      e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await fotografar(0.12);
  }
}

// O que é desenhado por cima da página: aviso fixo de dados fictícios, legenda, ponteiro e anel do clique.
// As duas faixas ocupam um espaço próprio no topo, para não cobrir a tela.
const SOBREPOSTOS = `window.gif = (() => {
  const novo = css => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; document.body.appendChild(e); return e; };
  const estilo = document.createElement('style');
  estilo.textContent = '.faixa-demo{display:none!important}body{padding-top:${TOPO}px}nav{top:${TOPO}px!important;height:calc(100vh - ${TOPO}px)!important}';
  document.head.appendChild(estilo);
  const aviso = novo('left:0;right:0;top:0;height:36px;line-height:36px;text-align:center;font:700 17px system-ui,sans-serif;letter-spacing:.02em;color:#1f2937;background:#facc15');
  aviso.textContent = 'DADOS FICTÍCIOS · empresas, vagas e números são inventados';
  const faixa = novo('left:0;right:0;top:36px;height:${TOPO - 36}px;display:flex;gap:16px;align-items:center;justify-content:center;font:600 20px system-ui,sans-serif;color:#fff;background:#1e3a8a');
  const selo = document.createElement('span');
  selo.textContent = '▶ ANIMAÇÃO';
  selo.style.cssText = 'font-size:14px;padding:3px 10px;border:1.5px solid #fff;border-radius:6px';
  const texto = document.createElement('span');
  faixa.append(selo, texto);
  const anel = novo('border:3px solid #2563eb;border-radius:50%;background:rgba(37,99,235,.18);display:none');
  const seta = novo('width:28px;height:36px');
  seta.innerHTML = '<svg width="28" height="36" viewBox="0 0 14 18"><path d="M1 1v13.5l3.4-3.2 2.2 5.2 2.4-1-2.2-5.1h4.7z" fill="#111" stroke="#fff" stroke-width="1.2"/></svg>';
  return {
    legenda: t => { texto.textContent = t; },
    cartao: (titulo, sub) => {
      let c = document.getElementById('gif-cartao');
      if (!titulo) { if (c) c.remove(); return; }
      c = novo('left:0;right:0;top:${TOPO}px;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(15,23,42,.88);color:#fff;font-family:system-ui,sans-serif');
      c.id = 'gif-cartao';
      for (const [t, css] of [[titulo, 'font-size:44px;font-weight:700'], [sub, 'font-size:22px']]) { const p = document.createElement('div'); p.textContent = t; p.style.cssText = css; c.appendChild(p); }
    },
    ponteiro: (x, y) => { seta.style.left = (x - 2) + 'px'; seta.style.top = (y - 2) + 'px'; },
    clique: (x, y, r) => { anel.style.display = r ? 'block' : 'none'; Object.assign(anel.style, { left: (x - r) + 'px', top: (y - r) + 'px', width: 2 * r + 'px', height: 2 * r + 'px' }); },
  };
})();`;

// ---- Roteiro: três vagas, três decisões ----

// Acha a vaga pelo texto da linha (a ordem da lista muda quando a nota muda).
const vaga = (empresa, cargo) => `[...document.querySelectorAll('tr.vaga')].find(t => t.textContent.includes('${empresa}') && t.textContent.includes('${cargo}'))`;
const tela = nome => `document.querySelector('button.item[data-tela="${nome}"]')`;
const botaoCom = (onde, texto) => `[...document.querySelectorAll('${onde}')].find(b => b.textContent.trim().startsWith('${texto}'))`;
const campo = "document.querySelector('tr.detalhe textarea')";
const semAvisos = () => naPagina("document.getElementById('toast').hidden = true");

// Rola a página aos poucos até o elemento ficar logo abaixo do cabeçalho.
async function rolarPara(expressao, folga = 90) {
  const delta = await naPagina(`(${expressao}).getBoundingClientRect().top - ${TOPO + folga}`);
  const inicio = await naPagina('scrollY');
  const fim = Math.max(0, inicio + delta);
  if (Math.abs(fim - inicio) < 30) return;
  for (let i = 1; i <= 4; i++) {
    const t = i / 4, s = t * t * (3 - 2 * t);
    await naPagina(`window.scrollTo(0, ${inicio + (fim - inicio) * s})`);
    await fotografar(0.05);
  }
}
const aoTopo = async () => { await rolarPara('document.body', -TOPO); await naPagina('window.scrollTo(0, 0)'); };

// Abre ou fecha o detalhe da vaga, só se ainda não estiver como pedido.
async function detalhe(linha, abrir) {
  const aberto = await naPagina(`(${linha}).querySelector('.abrir').getAttribute('aria-expanded') === 'true'`);
  if (aberto !== abrir) await clicar(`(${linha}).querySelector('.abrir')`);
}

async function seguir(linha) {
  await clicar(`(${linha}).querySelector('.status')`);
  await fotografar(0.6);
  await clicar("document.querySelector('tr.decisao [data-acao=\"seguir\"]')");
  await fotografar(2);
  await semAvisos();
}

// Clica em Atualizar nota, mostra a espera e a vaga já com a nota nova.
async function atualizarNota(linha, caso) {
  await clicar(botaoCom('tr.detalhe button', 'Atualizar nota'));
  await legenda(caso + ' · A IA relê a vaga na hora');
  await fotografar(1.6);
  await esperar(1600);
  await rolarPara(linha);
}

async function roteiro() {
  await legenda('Visão geral: o que pede a sua atenção hoje');
  await naPagina(`gif.ponteiro(${ponteiro.x}, ${ponteiro.y})`);
  await fotografar(2);
  await clicar(tela('vagas'));
  await legenda('Vagas novas, com notas de 1 a 5 e o score');
  await fotografar(1.8);

  // Caso 1: a vaga já tem descrição.
  const um = vaga('Lumiar Educação', 'Program Manager, Expansão');
  await legenda('Caso 1 de 3 · Vaga que já tem a descrição');
  await rolarPara(um);
  await detalhe(um, true);
  await fotografar(3.2);
  await legenda('Caso 1 de 3 · A nota convence: seguir');
  await seguir(um);
  await detalhe(um, false);

  // Caso 2: colar a descrição, a nota sobe, seguir.
  const dois = vaga('Maré Alta Logística', 'Product Operations Sênior');
  await aoTopo();
  await legenda('Caso 2 de 3 · Nota só pelo título: colar a descrição');
  await rolarPara(dois);
  await detalhe(dois, true);
  await rolarPara("document.querySelector('tr.detalhe .desc-caixa')", 120);
  await clicar(campo);
  await digitar(campo, 'Responsabilidades: ser a pessoa dona dos processos de operação de produto e dos indicadores, sem time direto. Requisitos: inglês e gestão de stakeholders.');
  await atualizarNota(dois, 'Caso 2 de 3');

  await legenda('Caso 2 de 3 · A nota subiu, e a tela diz por quê');
  await detalhe(dois, true);
  await fotografar(3.8);
  await legenda('Caso 2 de 3 · Seguir');
  await seguir(dois);
  await detalhe(dois, false);

  // Caso 3: colar a descrição, o nível é alto demais, descartar.
  const tres = vaga('Umbu Cloud', 'Program Manager');
  await aoTopo();
  await legenda('Caso 3 de 3 · Outra vaga só com título: colar a descrição');
  await rolarPara(tres);
  await detalhe(tres, true);
  await rolarPara("document.querySelector('tr.detalhe .desc-caixa')", 120);
  await clicar(campo);
  await digitar(campo, 'Responsabilidades: liderar um time de seis Program Managers, cuidar das carreiras e do orçamento da área. Requisitos: experiência em gestão de pessoas.');
  await atualizarNota(tres, 'Caso 3 de 3');

  await legenda('Caso 3 de 3 · É cargo de liderança: a nota caiu');
  await detalhe(tres, true);
  await fotografar(3.8);
  await legenda('Caso 3 de 3 · Não seguir, por nível');
  await clicar(`(${tres}).querySelector('.status')`);
  await clicar("document.querySelector('tr.decisao [data-acao=\"descartar\"]')");
  await clicar(botaoCom('tr.decisao button', 'nível'));
  await fotografar(1.2);
  await clicar(botaoCom('tr.decisao button', 'Salvar descarte'));
  await fotografar(2.2);
  await semAvisos();

  await aoTopo();
  await clicar(tela('apl'));
  await legenda('Aplicações: o acompanhamento pelos e-mails que chegam');
  await fotografar(2.5);
  await clicar(tela('ind'));
  await legenda('Indicadores: da vaga lida à resposta da empresa');
  await fotografar(3);
}

(async () => {
  navegador = await abrirChrome();
  try {
    await navegador.enviar('Emulation.setDeviceMetricsOverride', { width: LARGURA, height: ALTURA, deviceScaleFactor: 1, mobile: false });
    await navegador.enviar('Page.navigate', { url: pathToFileURL(path.join(raiz, 'demo', 'dist', 'index.html')).href });
    await esperar(2000);
    await naPagina(SOBREPOSTOS);
    await roteiro();
  } finally {
    navegador.fechar();
  }

  // Lista de quadros para o ffmpeg, cada um com a sua duração (o último repete, como o ffmpeg pede).
  const citar = f => "file '" + f.replace(/\\/g, '/') + "'";
  const lista = path.join(trabalho, 'lista.txt');
  fs.writeFileSync(lista, quadros.map(q => citar(q.arquivo) + '\nduration ' + q.segundos + '\n').join('') +
    citar(quadros[quadros.length - 1].arquivo) + '\n');
  const destino = path.join(raiz, 'docs', 'demo.gif');
  execFileSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', lista, '-fps_mode', 'vfr',
    '-vf', 'scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    '-loop', '0', destino], { stdio: 'ignore' });
  const total = quadros.reduce((s, q) => s + q.segundos, 0);
  console.log('GIF: ' + destino + ' (' + Math.round(fs.statSync(destino).size / 1024) + ' KB, ' +
    quadros.length + ' quadros, ' + Math.round(total) + ' s)');
  console.log('Quadros para conferir: ' + trabalho);
  console.log('Pausas: ' + quadros.map((q, i) => q.segundos >= 0.8 ? i : -1).filter(i => i >= 0).join(','));
})().catch(e => { console.error(e.message); process.exit(1); });
