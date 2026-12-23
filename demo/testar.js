// TESTES do servidor falso e dos dados fictícios (sem navegador).
// Uso:  node demo/testar.js
const assert = require('assert');
const Dados = require('./dados-ficticios.js');
const Servidor = require('./servidor-falso.js');

let n = 0;
function teste(nome, f) {
  try { f(); n++; console.log('ok   ' + nome); } catch (e) { console.error('FALHOU ' + nome + '\n  ' + e.message); process.exitCode = 1; }
}
const HOJE = new Date(2026, 11, 21);
const novo = () => Servidor.criar(HOJE);
const erroDe = (f) => { try { f(); } catch (e) { return e.message; } return null; };

teste('score: média ponderada com os pesos e sem a nota de Empresa reescala', () => {
  const p = Dados.PESOS_INICIAIS, t = Dados.TETOS_INICIAIS;
  assert.strictEqual(Dados.calcularScore({ fit: 5, esc: 5, emp: 5 }, p, t), 5);
  assert.strictEqual(Dados.calcularScore({ fit: 4, esc: 4, emp: 4 }, p, t), 4);
  assert.strictEqual(Dados.calcularScore({ fit: 5, esc: 4, emp: 3 }, p, t), 4.15); // (2,0 + 1,4 + 0,75) / 1
  assert.strictEqual(Dados.calcularScore({ fit: 5, esc: 4, emp: null }, p, t), 4.53); // (2,0 + 1,4) / 0,75
  assert.strictEqual(Dados.calcularScore({ fit: null, esc: 4, emp: 3 }, p, t), null);
});
teste('score: tetos de nível e de fit baixo limitam', () => {
  const p = Dados.PESOS_INICIAIS, t = Dados.TETOS_INICIAIS;
  assert.strictEqual(Dados.calcularScore({ fit: 5, esc: 1, emp: 5 }, p, t), 2.5);
  assert.strictEqual(Dados.calcularScore({ fit: 5, esc: 2, emp: 5 }, p, t), 3);
  assert.strictEqual(Dados.calcularScore({ fit: 5, esc: 3, emp: 5 }, p, t), 3.5);
  assert.strictEqual(Dados.calcularScore({ fit: 2, esc: 5, emp: 5 }, p, t), 3);
});

teste('dados: ids únicos, status válidos, notas de 1 a 5, aplicações com e-mail', () => {
  const { estado } = novo();
  const ids = new Set(estado.vagas.map(v => v.id));
  assert.strictEqual(ids.size, estado.vagas.length);
  const validos = ['Nova', 'Seguir', 'Descartada', 'Aplicada', 'Em processo', 'Oferta', 'Não passou', 'Encerrada'];
  estado.vagas.forEach(v => {
    assert(validos.includes(v.status), v.id + ' status ' + v.status);
    ['fit', 'esc', 'emp'].forEach(k => assert(v[k] === null || (v[k] >= 1 && v[k] <= 5), v.id + ' ' + k));
  });
  Object.keys(estado.eventos).forEach(id => assert(ids.has(id), 'evento de vaga inexistente ' + id));
  ['Aplicada', 'Em processo', 'Oferta', 'Não passou'].forEach(s => assert(estado.vagas.some(v => v.status === s), 'falta status ' + s));
});
teste('dados: mistura de notas altas e baixas, com e sem descrição', () => {
  const { funcoes } = novo();
  const vagas = funcoes.dadosDoWebApp().vagas;
  const scores = vagas.map(v => v.score).filter(s => s !== null);
  assert(Math.max.apply(null, scores) >= 4.8 && Math.min.apply(null, scores) <= 2, 'faixa de scores');
  assert(vagas.some(v => v.score === null), 'uma vaga sem score');
  assert(vagas.some(v => v.descricao && v.base === 'Descrição' && v.queMudou), 'reavaliada pela descrição, com "O que mudou"');
  assert(vagas.some(v => v.descricao && v.base === 'Título'), 'descrição salva, nota ainda pelo título');
  assert(vagas.some(v => !v.descricao && v.base === 'Título' && (v.status === 'Nova' || v.status === 'Seguir')), 'sem descrição (caixa de colar)');
  assert(vagas.some(v => v.base === 'Descrição falhou'), 'descrição falhou');
});
teste('dados: o Log bate com as vagas (gravadas do dia = vagas que entraram) e tem um dia com erro e dias sem rodada', () => {
  const { estado } = novo();
  estado.log.forEach(l => assert.strictEqual(l.gravadas, estado.vagas.filter(v => v.entrou === l.dia).length, l.dia));
  assert(estado.log.some(l => l.comErro > 0));
  assert(estado.log.length < 46);
});

teste('dadosDoWebApp: nada de Salário, e o score vem calculado', () => {
  const d = novo().funcoes.dadosDoWebApp();
  const texto = JSON.stringify(d);
  assert(!/sal[aá]rio|curr[ií]culo/i.test(texto));
  assert.deepStrictEqual(d.guia.pesos.map(p => p.nome), ['Fit', 'Escopo', 'Empresa']);
  assert.strictEqual(d.guia.criterios.length, 3);
  assert.deepStrictEqual(d.guia.trilhas.map(t => t.nome), ['Alvo', 'Próximo do alvo', 'Plano B', 'Fora do alvo']);
});

teste('mudar status: seguir, apliquei (data obrigatória), descartar (motivo), desfazer', () => {
  const { funcoes, estado } = novo();
  const v = estado.vagas.find(x => x.status === 'Nova' && !x.descricao);
  let r = funcoes.mudarStatusDaVaga({ id: v.id, acao: 'seguir' });
  assert.strictEqual(r.status, 'Seguir');
  assert(erroDe(() => funcoes.mudarStatusDaVaga({ id: v.id, acao: 'apliquei', data: '' })).includes('data da aplicação'));
  assert(erroDe(() => funcoes.mudarStatusDaVaga({ id: v.id, acao: 'apliquei', data: '2026-02-31' })).includes('data da aplicação'));
  r = funcoes.mudarStatusDaVaga({ id: v.id, acao: 'apliquei', data: '2026-12-20' });
  assert.strictEqual(r.status, 'Aplicada'); assert.strictEqual(r.aplicadaEm, '2026-12-20');
  const volta = funcoes.desfazerStatusDaVaga({ id: v.id, statusGravado: 'Aplicada', anterior: r.anterior });
  assert.strictEqual(volta.status, 'Seguir'); assert.strictEqual(volta.aplicadaEm, '');
  r = funcoes.mudarStatusDaVaga({ id: v.id, acao: 'descartar', motivo: 'nível' });
  assert.strictEqual(r.motivoDecisao, 'nível');
  r = funcoes.mudarStatusDaVaga({ id: v.id, acao: 'seguir' }); // sai de Descartada: limpa o motivo
  assert.strictEqual(r.motivoDecisao, '');
  assert(erroDe(() => funcoes.desfazerStatusDaVaga({ id: v.id, statusGravado: 'Aplicada', anterior: r.anterior })).includes('mudou depois'));
  assert(erroDe(() => funcoes.mudarStatusDaVaga({ id: 'nao-existe', acao: 'seguir' })).includes('Não achei'));
  assert(erroDe(() => funcoes.mudarStatusDaVaga({ id: v.id, acao: 'xis' })).includes('Ação desconhecida'));
});

teste('colar descrição: curta recusa, falhada volta à fila, já avaliada recusa, status fora recusa', () => {
  const { funcoes, estado } = novo();
  const texto = 'Responsabilidades: conduzir programas de operações com times de produto e engenharia. '.repeat(3);
  const sem = estado.vagas.find(x => x.status === 'Nova' && !x.descricao && x.base === 'Título');
  assert(erroDe(() => funcoes.salvarDescricaoDaVaga({ id: sem.id, descricao: 'curta' })).includes('curta demais'));
  let r = funcoes.salvarDescricaoDaVaga({ id: sem.id, descricao: texto });
  assert.strictEqual(r.descricao, true); assert.strictEqual(r.nova, false);
  assert.strictEqual(estado.vagas.find(x => x.id === sem.id).descricao, true);
  assert.strictEqual(r.base, 'Descrição'); // a nota muda no clique
  const outra = estado.vagas.find(x => x.status === 'Nova' && !x.descricao && x.base === 'Título' && x.esc === 4);
  const lider = funcoes.salvarDescricaoDaVaga({ id: outra.id, descricao: 'Responsabilidades: liderar um time de seis pessoas e cuidar do orçamento. '.repeat(2) });
  assert.strictEqual(lider.vaga.esc, 2); assert(lider.vaga.score <= 3); assert(lider.vaga.queMudou.includes('Escopo 4 → 2'));
  const falhou = estado.vagas.find(x => x.base === 'Descrição falhou');
  r = funcoes.salvarDescricaoDaVaga({ id: falhou.id, descricao: texto });
  assert.strictEqual(r.nova, true); assert.strictEqual(r.base, 'Descrição');
  const avaliada = estado.vagas.find(x => x.base === 'Descrição' && (x.status === 'Nova' || x.status === 'Seguir'));
  assert(erroDe(() => funcoes.salvarDescricaoDaVaga({ id: avaliada.id, descricao: texto })).includes('já foi avaliada'));
  const descartada = estado.vagas.find(x => x.status === 'Descartada');
  assert(erroDe(() => funcoes.salvarDescricaoDaVaga({ id: descartada.id, descricao: texto })).includes('Só dá para colar'));
});

teste('pesos e tetos: soma 100, faixas, e o score de todas as vagas muda', () => {
  const { funcoes } = novo();
  const antes = funcoes.dadosDoWebApp().vagas;
  const tetos = { nivel1: 2.5, nivel2: 3, nivel3: 3.5, fitBaixo: 3 };
  assert(erroDe(() => funcoes.salvarPontuacao({ pesos: { Fit: 50, Escopo: 35, Empresa: 25 }, tetos })).includes('somam 110%'));
  assert(erroDe(() => funcoes.salvarPontuacao({ pesos: { Fit: 50, Escopo: 25, Empresa: -5 }, tetos })).includes('0 a 100'));
  assert(erroDe(() => funcoes.salvarPontuacao({ pesos: { Fit: 40, Escopo: 35, Empresa: 25 }, tetos: { nivel1: 9, nivel2: 3, nivel3: 3.5, fitBaixo: 3 } })).includes('1 a 5'));
  const r = funcoes.salvarPontuacao({ pesos: { Fit: 20, Escopo: 20, Empresa: 60 }, tetos: Object.assign({}, tetos, { nivel3: null }) });
  assert.deepStrictEqual(r.alterados, ['Config · peso Fit', 'Config · peso Escopo', 'Config · peso Empresa', 'Config · escopo 3 (pede 8 anos ou mais)']);
  assert.strictEqual(r.guia.pesos[2].pct, 60);
  const depois = funcoes.dadosDoWebApp().vagas;
  assert(depois.some((v, i) => v.score !== antes[i].score));
});

teste('trilhas, listas e perfil: validam e gravam', () => {
  const { funcoes } = novo();
  const c = funcoes.configDoWebApp();
  const trilhas = {}; c.trilhas.forEach(t => { trilhas[t.nome] = t.quando; });
  trilhas['Alvo'] = 'Texto novo da trilha Alvo.';
  assert.deepStrictEqual(funcoes.salvarTrilhas({ trilhas }).alterados, ['Config · trilha "Alvo"']);
  assert(erroDe(() => funcoes.salvarTrilhas({ trilhas: Object.assign({}, trilhas, { 'Inventada': 'x' }) })).includes('não existe'));
  assert(erroDe(() => funcoes.salvarTrilhas({ trilhas: Object.assign({}, trilhas, { 'Alvo': '' }) })).includes('Preencha'));

  let r = funcoes.salvarListas({ palavras: ['Estágio', 'estagio', 'sênior demais'], locais: ['São Paulo'] });
  assert.deepStrictEqual(r.config.listas.palavras, ['Estágio', 'sênior demais']); // repetida (sem acento e maiúscula) sai
  assert.deepStrictEqual(r.config.listas.locais, ['São Paulo']);
  assert(erroDe(() => funcoes.salvarListas({ palavras: ['x'.repeat(61)], locais: [] })).includes('máximo é 60'));

  const p = funcoes.perfilDoWebApp();
  const textos = {}; p.campos.forEach(x => { textos[x.campo] = x.texto; });
  assert.strictEqual(p.campos.some(x => x.campo === 'Faixas salariais'), false);
  assert.deepStrictEqual(funcoes.salvarPerfil({ textos }).alterados, []); // salvar sem mexer não muda nada
  assert(erroDe(() => funcoes.salvarPerfil({ textos: Object.assign({}, textos, { 'Nota de fit': 'fale com ana@exemplo.com' }) })).includes('e-mail'));
  assert(erroDe(() => funcoes.salvarPerfil({ textos: Object.assign({}, textos, { 'Quem você é': '   ' }) })).includes('Preencha'));
  assert(erroDe(() => funcoes.salvarPerfil({ textos: Object.assign({}, textos, { 'Resumo do perfil': '=SOMA(1)' }) })).includes('não pode começar'));
  r = funcoes.salvarPerfil({ textos: Object.assign({}, textos, { 'Regras próprias': '' }) }); // campo opcional pode ficar vazio
  assert.deepStrictEqual(r.alterados, ['Regras próprias']);
});

teste("google.script.run falso: encadeia handlers e entrega erro ao handler de falha", () => {
  const janela = { console: { error() {} } };
  Servidor.instalar(janela, HOJE);
  const resultados = [];
  janela.google.script.run.withFailureHandler(e => resultados.push('falha:' + e.message)).withSuccessHandler(() => resultados.push('ok')).mudarStatusDaVaga({ id: 'x', acao: 'seguir' });
  janela.google.script.run.withSuccessHandler(d => resultados.push('ok:' + d.vagas.length)).dadosDoWebApp();
  setTimeout(() => {
    assert(resultados.some(r => r.startsWith('falha:Não achei')), JSON.stringify(resultados));
    assert(resultados.some(r => /^ok:\d+$/.test(r)), JSON.stringify(resultados));
    console.log('ok   google.script.run falso (assíncrono)');
  }, 600);
});

console.log('\n' + n + ' teste(s) síncrono(s) passaram.');
