// Gera docs/antes-e-depois.png (1900x1240), a imagem do README. Todo o texto está aqui:
// editar e rodar "node demo/gerar-antes-e-depois.js" (usa o Chrome instalado).
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const destino = path.join(__dirname, '..', 'docs', 'antes-e-depois.png').replace(/\\/g, '/');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'antes-depois-')).replace(/\\/g, '/');
const escuro = '#17233B', cinza = '#5B6B82';
const cor = {
  det: { fundo: '#E3ECFD', borda: '#2563EB', forte: '#2563EB', tag: 'SEM IA' },
  ia: { fundo: '#EFE7FD', borda: '#7C3AED', forte: '#7C3AED', tag: 'IA' },
  humano: { fundo: '#DFF5EA', borda: '#12805C', forte: '#12805C', tag: 'HUMANO' },
  descarte: { fundo: '#FDECEA', borda: '#F2B3AD', forte: '#B42318' },
  entrada: { fundo: '#FFFFFF', borda: '#94A3B8' },
};
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const p = [];
const caixa = (x, y, w, h, fundo, borda, r = 16) => p.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fundo}" stroke="${borda}" stroke-width="2"/>`);
// max = largura que o texto pode ocupar; a conferência acusa o que passar.
const texto = (x, y, t, tam, c, { negrito, meio, max } = {}) => p.push(`<text x="${x}" y="${y}" font-size="${tam}" fill="${c}"${negrito ? ' font-weight="700"' : ''}${meio ? ' text-anchor="middle"' : ''}${max ? ` data-max="${max}"` : ''}>${esc(t)}</text>`);
const pilula = (x, y, w, h, fundo, t, c, tam) => { p.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fundo}"/>`); texto(x + w / 2, y + h / 2 + tam * 0.36, t, tam, c, { negrito: true, meio: true, max: w - 16 }); };
const seta = (pontos, c) => {
  const [a, b] = pontos.slice(-2), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const ponta = [b, [b[0] - 14 * Math.cos(ang - 0.6), b[1] - 14 * Math.sin(ang - 0.6)], [b[0] - 14 * Math.cos(ang + 0.6), b[1] - 14 * Math.sin(ang + 0.6)]];
  const linha = pontos.slice(0, -1).concat([[b[0] - 8 * Math.cos(ang), b[1] - 8 * Math.sin(ang)]]);
  p.push(`<polyline points="${linha.join(' ')}" fill="none" stroke="${c}" stroke-width="3"/><polygon points="${ponta.join(' ')}" fill="${c}"/>`);
};

p.push('<rect width="1900" height="1240" fill="#F8F9FA"/>');
texto(70, 98, 'Pipeline de vagas: antes e depois', 47, escuro, { negrito: true, max: 950 });
texto(72, 140, 'Código filtra  ·  IA enriquece  ·  humano decide', 26, cinza, { max: 900 });
[[1050, 258, cor.det, 'Determinístico (sem IA)'], [1325, 113, cor.ia, 'IA / LLM'], [1455, 116, cor.humano, 'Humano'], [1588, 119, cor.descarte, 'Descarte']]
  .forEach(([x, w, c, t]) => pilula(x, 58, w, 43, c.fundo, t, c.forte, 20));

// ANTES
caixa(71, 166, 479, 1004, '#FFFBF0', '#E3C878', 24);
texto(110, 230, 'ANTES', 33, '#B45309', { negrito: true });
texto(110, 262, 'manual, vaga a vaga', 22, cinza);
[['Alertas por e-mail', 'LinkedIn, um a um na caixa de entrada'], ['Leitura manual', 'abrir e interpretar cada vaga'],
  ['Decisão sem critério fixo', 'depende do dia e do cansaço'], ['Acompanhamento manual', 'procurar respostas na caixa de entrada']]
  .forEach(([t, s], i) => {
    const y = 300 + i * 170;
    caixa(116, y, 389, 118, '#FFFFFF', '#E0C690');
    texto(310, y + 53, t, 27, escuro, { negrito: true, meio: true, max: 370 });
    texto(310, y + 90, s, 20, cinza, { meio: true, max: 375 });
    if (i < 3) seta([[310, y + 124], [310, y + 166]], '#C9A44B');
  });
caixa(116, 990, 389, 135, cor.descarte.fundo, cor.descarte.borda);
texto(310, 1030, 'Custo do processo manual', 23, '#B42318', { negrito: true, meio: true, max: 370 });
texto(310, 1068, 'consome atenção · critério inconsistente', 20, '#7A2E28', { meio: true, max: 380 });
texto(310, 1100, 'vaga boa pode passar batida', 20, '#7A2E28', { meio: true, max: 375 });

// DEPOIS
caixa(611, 166, 1219, 1004, '#F2F6FF', '#B9CCF5', 24);
texto(660, 230, 'DEPOIS', 33, '#2563EB', { negrito: true });
texto(660, 262, 'automatizado, com a decisão final humana', 22, cinza);
[['entrada', 'Alertas do LinkedIn por e-mail', 'fonte de entrada (Gmail)'],
  ['det', 'Ingestão agendada', 'Apps Script lê e-mails novos e normaliza os campos'],
  ['det', 'Deduplicação + filtros eliminatórios', 'regras fixas, antes de gastar qualquer IA'],
  ['ia', 'Claude Haiku dá notas de 1 a 5', 'salário, fit, escopo e empresa, só no que passou no filtro'],
  ['det', 'Score ponderado por regras', 'planilha calcula, ordena e guarda o histórico'],
  ['humano', 'Revisão em tela única', 'eu decido onde aplicar'],
  ['ia', 'Acompanhamento automático', 'Claude Haiku lê os e-mails do processo e marca a próxima ação']]
  .forEach(([tipo, t, s], i) => {
    const y = 293 + i * 107, c = cor[tipo];
    caixa(681, y, 619, 80, c.fundo, c.borda);
    texto(708, y + 41, t, 26, escuro, { negrito: true, max: c.tag ? 478 : 580 });
    texto(708, y + 69, s, 20, cinza, { max: 578 });
    if (c.tag) { const w = c.tag === 'HUMANO' ? 110 : c.tag === 'IA' ? 48 : 87; pilula(1283 - w, y + 11, w, 33, '#FFFFFF', c.tag, c.forte, 17); }
    if (i < 6) seta([[990, y + 83], [990, y + 104]], '#94A3B8');
  });

// Saída do filtro
caixa(1421, 485, 359, 123, cor.descarte.fundo, cor.descarte.borda);
texto(1600, 527, 'Descarta antes da IA', 23, '#B42318', { negrito: true, meio: true, max: 340 });
texto(1600, 562, 'duplicada ou fora do critério', 20, '#7A2E28', { meio: true, max: 345 });
texto(1600, 592, 'não consome IA nem meu tempo', 20, '#7A2E28', { meio: true, max: 345 });
seta([[1308, 546], [1414, 546]], '#B42318');
texto(1361, 520, 'não passa', 20, '#B42318', { negrito: true, meio: true, max: 110 });

// A volta: colar a descrição refaz a nota
caixa(1421, 700, 359, 128, cor.ia.fundo, cor.ia.borda);
pilula(1719, 711, 48, 30, '#FFFFFF', 'IA', cor.ia.forte, 16);
texto(1583, 742, 'Aprofundar a vaga', 22, cor.ia.forte, { negrito: true, meio: true, max: 260 });
texto(1600, 778, 'o Claude relê com a descrição', 20, cinza, { meio: true, max: 345 });
texto(1600, 808, 'e a nota se refaz na hora', 20, cinza, { meio: true, max: 345 });
seta([[1300, 868], [1600, 868], [1600, 832]], cor.humano.forte);
texto(1455, 896, 'eu colo a descrição', 20, cor.humano.forte, { negrito: true, meio: true, max: 280 });
seta([[1421, 742], [1360, 742], [1360, 654], [1304, 654]], cor.ia.forte);
texto(1374, 680, 'nota nova', 20, cor.ia.forte, { negrito: true, max: 120 });

caixa(660, 1062, 1121, 71, escuro, escuro);
texto(1220, 1106, 'A IA só entra depois do filtro: menos tokens, critério consistente, decisão final humana.', 23, '#FFFFFF', { negrito: true, meio: true, max: 1080 });

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1900" height="1240" viewBox="0 0 1900 1240" font-family="'Noto Sans','Open Sans','Segoe UI',sans-serif">${p.join('\n')}</svg>`;
const pagina = temp + '/pagina.html';
fs.writeFileSync(pagina, `<!doctype html><meta charset="utf-8"><body style="margin:0">${svg}<script>
const fora = [...document.querySelectorAll('text[data-max]')].filter(t => t.getComputedTextLength() > +t.dataset.max).map(t => t.textContent + ' (' + Math.round(t.getComputedTextLength()) + '>' + t.dataset.max + ')');
document.title = 'CONF' + 'ERE ' + document.querySelectorAll('text').length + ' textos, fora: ' + (fora.join(' | ') || 'nenhum');</script>`);
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
const comum = ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${temp}/chrome-perfil`, '--window-size=1900,1240'];
const dom = execFileSync(chrome, [...comum, '--dump-dom', 'file:///' + pagina], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
console.log((dom.match(/CONFERE [^<]*/) || ['sem conferência']).pop());
execFileSync(chrome, [...comum, `--screenshot=${destino}`, 'file:///' + pagina], { stdio: 'ignore' });
console.log('Imagem:', destino, Math.round(fs.statSync(destino).size / 1024), 'KB');
