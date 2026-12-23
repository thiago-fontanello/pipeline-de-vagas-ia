// DADOS FICTÍCIOS da demonstração pública do Pipeline de Vagas.
// Nada aqui é real: empresas, vagas, e-mails, textos de perfil e números do Log foram inventados.
// Os dados são montados a cada vez que a página abre, a partir de HOJE (as datas são "há X dias"),
// e são sempre os mesmos: o sorteio abaixo usa uma semente fixa. Mexer na tela só muda a memória
// da página; ao recarregar tudo volta ao começo.
// Funciona no navegador (variável DadosFicticios) e no Node (module.exports), para os testes.

var DadosFicticios = (function () {
  'use strict';

  // ---- Regras do score (as mesmas da fórmula da planilha, sem a nota de Salário) ----
  // Média ponderada de Fit, Escopo (nível) e Empresa; sem a nota de Empresa, reescala os outros pesos;
  // depois os tetos: nível 1/2/3 e fit baixo limitam o resultado.
  var PESOS_INICIAIS = [{ nome: 'Fit', pct: 40 }, { nome: 'Escopo', pct: 35 }, { nome: 'Empresa', pct: 25 }];
  var TETOS_INICIAIS = [
    { chave: 'nivel1', nome: 'Escopo 1 (diretor ou head)', valor: 2.5, ajuda: 'Score máximo de vaga de diretor ou head. Vazio = sem limite.' },
    { chave: 'nivel2', nome: 'Escopo 2 (lead, coordenação, gestão de pessoas)', valor: 3, ajuda: '' },
    { chave: 'nivel3', nome: 'Escopo 3 (pede 8 anos ou mais)', valor: 3.5, ajuda: '' },
    { chave: 'fitBaixo', nome: 'Fit 1 ou 2 (pouco encaixe)', valor: 3, ajuda: '' }
  ];

  function pesoDe(pesos, nome) {
    var p = pesos.filter(function (x) { return x.nome === nome; })[0];
    return p ? p.pct : 0;
  }
  function tetoDe(tetos, chave) {
    var t = tetos.filter(function (x) { return x.chave === chave; })[0];
    return t && typeof t.valor === 'number' ? t.valor : null;
  }

  // Score de uma vaga, com duas casas, ou null se faltar Fit ou Escopo.
  function calcularScore(v, pesos, tetos) {
    if (typeof v.fit !== 'number' || typeof v.esc !== 'number') return null;
    var wf = pesoDe(pesos, 'Fit'), we = pesoDe(pesos, 'Escopo'), wp = pesoDe(pesos, 'Empresa');
    var temEmp = typeof v.emp === 'number';
    var soma = v.fit * wf + v.esc * we + (temEmp ? v.emp * wp : 0);
    var total = wf + we + (temEmp ? wp : 0);
    if (total <= 0) return null;
    var score = Math.round(soma / total * 100) / 100;
    var limites = [];
    if (v.esc === 1 && tetoDe(tetos, 'nivel1') !== null) limites.push(tetoDe(tetos, 'nivel1'));
    if (v.esc === 2 && tetoDe(tetos, 'nivel2') !== null) limites.push(tetoDe(tetos, 'nivel2'));
    if (v.esc === 3 && tetoDe(tetos, 'nivel3') !== null) limites.push(tetoDe(tetos, 'nivel3'));
    if (v.fit <= 2 && tetoDe(tetos, 'fitBaixo') !== null) limites.push(tetoDe(tetos, 'fitBaixo'));
    return Math.min.apply(null, [score].concat(limites));
  }

  // ---- Datas ----
  function doisDigitos(n) { return (n < 10 ? '0' : '') + n; }
  function paraIso(d) { return d.getFullYear() + '-' + doisDigitos(d.getMonth() + 1) + '-' + doisDigitos(d.getDate()); }
  function diasAtras(hoje, n) { return new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - n); }
  function iso(hoje, n) { return paraIso(diasAtras(hoje, n)); }
  // "dd/MM" de uma data que está n dias à frente de hoje (n negativo = no passado).
  function ddmm(hoje, n) { var d = diasAtras(hoje, -n); return doisDigitos(d.getDate()) + '/' + doisDigitos(d.getMonth() + 1); }

  // Sorteio com semente fixa: a mesma sequência toda vez.
  function sorteador(semente) {
    var s = semente;
    return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  }

  var TRILHAS = [
    { nome: 'Alvo', quando: 'O cargo que eu busco, no nível certo: Program Manager, Product Ops ou Excelência Operacional, sênior ou pleno sem gestão de pessoas.' },
    { nome: 'Próximo do alvo', quando: 'Um passo ao lado do alvo: área vizinha ou nível um pouco diferente. Serve, mas exige adaptar a história.' },
    { nome: 'Plano B', quando: 'Cargo certo, em empresa ou contexto menos atraente. Fica como reserva.' },
    { nome: 'Fora do alvo', quando: 'Função ou área sem relação com a busca.' }
  ];

  var PERFIL = [
    { campo: 'Quem você é', obrigatorio: true, texto: 'uma pessoa de operações e produto, com experiência em programas grandes e em melhoria de processos',
      ajuda: 'Poucas palavras. Completa a frase "Você faz a triagem de vagas de emprego para ...".' },
    { campo: 'Resumo do perfil', obrigatorio: true,
      texto: 'Perfil fictício para esta demonstração. Nove anos conduzindo programas de operações e produto em empresas de tecnologia e serviços financeiros. Forte em desenhar processos, medir resultado e levar times diferentes a entregar junto. Aprendendo a montar automações com IA. Inglês fluente. Busca vagas em São Paulo ou remotas.',
      ajuda: 'Experiência, pontos fortes, resultados, idiomas e onde aceita trabalhar. Este texto vai para a API.' },
    { campo: 'Cargos-alvo e níveis', obrigatorio: true,
      texto: 'Program Manager, Product Operations, Excelência Operacional e PM de plataforma interna. Nível sênior, ou pleno sem gestão de pessoas.',
      ajuda: 'Que cargos você procura e em quais níveis.' },
    { campo: 'Nota de fit', obrigatorio: true,
      texto: '5 = usa as duas metades do perfil (excelência operacional e tecnologia/IA). 4 = usa uma metade por inteiro. 3 = área vizinha. 1 a 2 = fora do que a pessoa faz.',
      ajuda: 'O quanto o trabalho combina com você.' },
    { campo: 'Nota de escopo', obrigatorio: true,
      texto: 'Neste projeto o escopo mede o NÍVEL da vaga. 5 = sênior ou especialista sem gestão de pessoas. 4 = pleno ou sênior com pouca gestão. 3 = pede 8 anos ou mais. 2 = lead ou coordenação. 1 = diretor ou head.',
      ajuda: 'Mede o nível da vaga, não o tamanho da empresa.' },
    { campo: 'Nota de empresa', obrigatorio: true,
      texto: '5 = referência no mercado e boa cultura de produto. 3 = empresa mediana. 1 = pouco conhecida ou com sinais ruins.',
      ajuda: 'Que tipo de empresa você valoriza.' },
    { campo: 'Regras próprias', obrigatorio: false,
      texto: 'Vaga que exige gestão direta de pessoas pontua baixo em escopo.\nVaga de projeto pontual, sem dono do resultado, pontua baixo em fit.',
      ajuda: 'Uma regra por linha. Pode ficar vazio.' }
  ];

  var LISTAS = {
    palavras: ['estágio', 'estagiário', 'júnior', 'trainee', 'jovem aprendiz', 'obra'],
    locais: ['São Paulo', 'Remoto', 'Brasil'],
    faltando: false
  };

  // ---- Vagas escritas à mão: cada uma mostra uma função da tela ----
  // dia = há quantos dias entrou; ap = há quantos dias aplicou; px/pd = próxima ação e dias até ela.
  // desc: true = tem descrição colada. base: de onde veio a nota (Título, Descrição, Descrição falhou).
  // mudou = { campo, de, para, texto }: o que a reavaliação mudou (calcula o score antigo sozinho).
  var A = 'Alvo', P = 'Próximo do alvo', B = 'Plano B', F = 'Fora do alvo';
  var ESCRITAS = [
    // Vagas boas, decididas ou em andamento
    { e: 'Quilha Fintech', c: 'Program Manager, Operações com IA', l: 'Remoto', t: A, fit: 5, esc: 5, emp: 4, st: 'Seguir', dia: 1, base: 'Descrição', desc: true,
      mudou: { campo: 'esc', de: 4, texto: 'Escopo 4 → 5: a descrição mostra que a pessoa é dona do programa e não gerencia pessoas.' },
      m: 'Programa de ponta a ponta em operações com IA, no centro do que a pessoa busca. Risco: empresa em crescimento rápido, prioridades podem mudar.' },
    { e: 'Maré Alta Logística', c: 'Product Operations Sênior', l: 'São Paulo, SP (híbrido)', t: A, fit: 5, esc: 4, emp: 5, st: 'Nova', dia: 0, base: 'Título', desc: false,
      m: 'Product Ops sênior, cargo-alvo. Risco: só o título foi lido, falta saber se há gestão de pessoas.' },
    { e: 'Cedral Saúde Digital', c: 'Gerente de Excelência Operacional', l: 'São Paulo, SP', t: A, fit: 5, esc: 2, emp: 4, st: 'Nova', dia: 2, base: 'Título', desc: true,
      m: 'Excelência operacional, mas o cargo é de gerente com time: nível 2, o teto segura o score. Risco: gestão direta de pessoas.' },
    { e: 'Pavio Energia', c: 'Sr Program Manager, Transformação', l: 'São Paulo, SP', t: A, fit: 4, esc: 4, emp: 5, st: 'Seguir', dia: 3, base: 'Descrição', desc: true,
      mudou: { campo: 'fit', de: 5, texto: 'Fit 5 → 4: metade do trabalho é obra e engenharia, longe de tecnologia e IA.' },
      m: 'Programa de transformação em empresa grande. Risco: parte técnica é de engenharia civil, não de tecnologia.' },
    { e: 'Tarrafa Pagamentos', c: 'Product Ops Pleno', l: 'Remoto', t: A, fit: 5, esc: 5, emp: 5, st: 'Em processo', dia: 16, ap: 14, base: 'Descrição', desc: true,
      m: 'Cargo-alvo no nível certo, em empresa de referência. Risco: processo longo, com várias etapas.',
      px: 'AGIR até {pd}: responder o convite para a entrevista com a liderança', pd: 2 },
    { e: 'Bússola Seguros', c: 'Program Manager Sr', l: 'São Paulo, SP', t: A, fit: 5, esc: 4, emp: 4, st: 'Oferta', dia: 33, ap: 30, base: 'Descrição', desc: true,
      m: 'Programa de modernização de operações, sênior, sem gestão direta. Risco: ritmo de empresa tradicional.',
      px: 'AGIR até {pd}: responder a proposta', pd: 3 },
    { e: 'Ipê Varejo', c: 'Excelência Operacional Sr', l: 'São Paulo, SP', t: A, fit: 5, esc: 4, emp: 4, st: 'Aplicada', dia: 10, ap: 8, base: 'Título', desc: false,
      m: 'Melhoria contínua em operação de varejo. Risco: foco em loja física, pouca tecnologia.', px: 'Aguardar retorno', pd: 0 },
    { e: 'Gaivota Mobilidade', c: 'Technical Program Manager', l: 'Remoto', t: P, fit: 4, esc: 4, emp: 4, st: 'Aplicada', dia: 15, ap: 12, base: 'Descrição', desc: true,
      m: 'TPM com times de engenharia. Risco: pede conhecimento técnico mais fundo do que a pessoa tem.', px: 'AGIR: sem resposta há 12 dias; vale um follow-up', pd: 0 },
    { e: 'Nimbo Cloud', c: 'PM de Plataforma Interna', l: 'Remoto', t: A, fit: 4, esc: 4, emp: 5, st: 'Não passou', dia: 45, ap: 40, base: 'Descrição', desc: true,
      m: 'Plataforma interna para times de produto. Risco: pede experiência prévia como PM técnico.' },
    { e: 'Vértice Telecom', c: 'Program Manager', l: 'São Paulo, SP', t: A, fit: 4, esc: 4, emp: 3, st: 'Encerrada', dia: 28, ap: 25, base: 'Título', desc: false,
      m: 'Program Manager em telecom. Risco: empresa em reestruturação.' },
    { e: 'Lumiar Educação', c: 'Melhoria Contínua Pleno', l: 'Remoto', t: P, fit: 4, esc: 4, emp: 3, st: 'Em processo', dia: 22, ap: 20, base: 'Título', desc: false,
      m: 'Melhoria contínua em empresa de educação. Risco: pouca tecnologia no dia a dia.', px: 'Aguardar retorno da etapa técnica', pd: 5 },
    { e: 'Onda Verde Alimentos', c: 'Analista de Processos Sr', l: 'Campinas, SP', t: B, fit: 3, esc: 4, emp: 3, st: 'Encerrada', dia: 35, base: 'Título', desc: false,
      m: 'Processos em indústria de alimentos. Risco: local fora de São Paulo.' },
    { e: 'Cedral Saúde Digital', c: 'Program Manager Pleno', l: 'Remoto', t: A, fit: 4, esc: 5, emp: 4, st: 'Aplicada', dia: 5, ap: 3, base: 'Título', desc: false,
      m: 'Program Manager pleno sem gestão de pessoas. Risco: só o título foi lido.',
      px: 'AGIR até {pd}: completar o formulário da empresa | Anotei: pedir indicação a um ex-colega', pd: 1 },
    // Notas variadas: médias, baixas, tetos e vagas sem empresa avaliada
    { e: 'Arco-Íris Consultoria', c: 'Diretor de Operações', l: 'São Paulo, SP', t: F, fit: 4, esc: 1, emp: 3, st: 'Descartada', dia: 12, base: 'Título', desc: false, mot: 'nível',
      m: 'Cargo de diretoria, nível 1: o teto limita o score. Risco: gestão de áreas inteiras.' },
    { e: 'Farol Bank', c: 'Product Manager, Cartões', l: 'São Paulo, SP', t: P, fit: 2, esc: 4, emp: 5, st: 'Descartada', dia: 9, base: 'Título', desc: false, mot: 'função',
      m: 'PM de produto para cliente final: fit baixo, o teto limita o score. Risco: pede visão de produto, não de operação.' },
    { e: 'Vento Sul Seguros', c: 'Coordenador de Operações', l: 'Porto Alegre, RS', t: F, fit: 3, esc: 2, emp: 3, st: 'Descartada', dia: 17, base: 'Título', desc: false, mot: 'local',
      m: 'Coordenação com equipe, em outra cidade. Risco: local e gestão de pessoas.' },
    { e: 'Pinheiral Educação', c: 'Analista de Dados Pleno', l: 'Remoto', t: F, fit: 2, esc: 3, emp: 3, st: 'Descartada', dia: 21, base: 'Título', desc: false, mot: 'função',
      m: 'Análise de dados, longe de programas e operações.' },
    { e: 'Cobre & Cia Tecnologia', c: 'Gerente de Projetos Sênior', l: 'São Paulo, SP', t: B, fit: 3, esc: 3, emp: null, st: 'Nova', dia: 4, base: 'Título', desc: false,
      m: 'Gestão de projetos de TI. Empresa ainda sem nota (pouca informação). Risco: pede 8 anos ou mais em gestão de projetos.' },
    { e: 'Recife Digital', c: 'Analista de Excelência Operacional', l: 'Remoto', t: B, fit: 4, esc: 3, emp: 2, st: 'Nova', dia: 6, base: 'Descrição falhou', desc: true,
      m: 'Excelência operacional em empresa pouco conhecida. Risco: a última leitura da descrição falhou.' },
    { e: 'Quilha Fintech', c: 'Estagiário de Operações', l: 'São Paulo, SP', t: F, fit: 1, esc: 1, emp: 4, st: 'Descartada', dia: 11, base: 'Título', desc: false, mot: 'nível',
      m: 'Vaga de entrada, abaixo do nível buscado.' },
    { e: 'Maré Alta Logística', c: 'Analista de Planejamento Pleno', l: 'Santos, SP', t: B, fit: 3, esc: 4, emp: 5, st: 'Seguir', dia: 7, base: 'Título', desc: false,
      m: 'Planejamento de operações logísticas. Risco: Santos, longe de São Paulo.' },
    { e: 'Lumiar Educação', c: 'Program Manager, Expansão', l: 'Remoto', t: A, fit: 5, esc: 5, emp: 3, st: 'Nova', dia: 1, base: 'Descrição', desc: true,
      mudou: { campo: 'emp', de: 2, texto: 'Empresa 2 → 3: a descrição cita rodada de investimento e time de produto estruturado.' },
      m: 'Programa de expansão, dono do resultado. Risco: empresa pequena, pouca estrutura.' },
    { e: 'Tarrafa Pagamentos', c: 'Líder de Programas', l: 'São Paulo, SP', t: P, fit: 4, esc: 2, emp: 5, st: 'Nova', dia: 3, base: 'Descrição', desc: true,
      mudou: { campo: 'esc', de: 3, texto: 'Escopo 3 → 2: a descrição pede gestão direta de oito pessoas.' },
      m: 'Liderança de programas com time direto. Risco: gestão de pessoas, o teto segura o score.' },
    { e: 'Bússola Seguros', c: 'Product Ops, Plataforma de Dados', l: 'Remoto', t: A, fit: 5, esc: 4, emp: null, st: 'Nova', dia: 0, base: '', desc: false, semNotas: true,
      m: '' }
  ];

  var EMPRESAS_EXTRAS = ['Aurora Digital Seguros', 'Brisa Mobilidade', 'Cais do Porto Logística', 'Duna Energia', 'Estaleiro Tech', 'Fio de Prata Joalheria',
    'Gávea Pagamentos', 'Horizonte Saúde', 'Ilha Bela Turismo', 'Jangada Software', 'Lagoa Serviços Financeiros', 'Mirante Educação', 'Nascente Alimentos',
    'Oásis Telecom', 'Pampa Agro', 'Raiz Varejo', 'Sertão Energia', 'Trama Têxtil', 'Umbu Cloud', 'Veleiro Marketplace'];
  var CARGOS_EXTRAS = [
    ['Program Manager', A], ['Product Operations Pleno', A], ['Excelência Operacional Sr', A], ['PM de Plataforma Interna', A], ['Technical Program Manager', P],
    ['Analista de Processos Sr', P], ['Gerente de Projetos', B], ['Coordenador de Melhoria Contínua', B], ['Product Manager, Pagamentos', P],
    ['Analista de Operações Pleno', B], ['Business Analyst Sênior', F], ['Gerente Comercial', F], ['Analista de Marketing', F], ['Engenheiro de Dados', F],
    ['Head de Operações', F], ['Analista de Planejamento Sr', B], ['Especialista em Automação de Processos', A], ['Scrum Master', P]
  ];
  var LOCAIS = ['Remoto', 'São Paulo, SP', 'São Paulo, SP (híbrido)', 'Remoto', 'Campinas, SP', 'Rio de Janeiro, RJ'];
  var MOTIVOS_DE_DESCARTE = ['nível', 'local', 'função', 'experiência', 'empresa', 'outro'];

  // Vagas de preenchimento (sorteadas): dão volume à lista e variam as notas de 1 a 5.
  function vagasDePreenchimento(sorteio, dias) {
    var lista = [];
    for (var i = 0; i < 70; i++) {
      var cargo = CARGOS_EXTRAS[Math.floor(sorteio() * CARGOS_EXTRAS.length)];
      var nivelBase = cargo[1] === A ? 3.6 : cargo[1] === P ? 3.1 : cargo[1] === B ? 2.7 : 1.8;
      var fit = Math.max(1, Math.min(5, Math.round(nivelBase + (sorteio() - 0.5) * 3)));
      var esc = /Head|Gerente|Líder|Diretor/.test(cargo[0]) ? (sorteio() < 0.5 ? 1 : 2) : Math.max(2, Math.min(5, Math.round(3.2 + (sorteio() - 0.4) * 3)));
      var emp = sorteio() < 0.08 ? null : Math.max(1, Math.min(5, Math.round(3.0 + (sorteio() - 0.4) * 3.2)));
      var dia = dias[Math.floor(sorteio() * dias.length)];
      lista.push({
        e: EMPRESAS_EXTRAS[Math.floor(sorteio() * EMPRESAS_EXTRAS.length)], c: cargo[0], l: LOCAIS[Math.floor(sorteio() * LOCAIS.length)],
        t: cargo[1], fit: fit, esc: esc, emp: emp, dia: dia, base: 'Título', desc: false, sorteio: sorteio()
      });
    }
    return lista;
  }

  // Frase curta de motivo para as vagas de preenchimento.
  function motivoDeExemplo(v) {
    var abre = v.t === A ? 'Cargo-alvo.' : v.t === P ? 'Área vizinha do alvo.' : v.t === B ? 'Cargo certo em empresa menos atraente.' : 'Função sem relação com a busca.';
    var risco = v.esc <= 2 ? 'Risco: nível alto ou gestão de pessoas.' : v.fit <= 2 ? 'Risco: pouco encaixe com o perfil.' : v.emp === null ? 'Risco: empresa sem informação.' : 'Risco: só o título foi lido.';
    return abre + ' ' + risco;
  }

  function virgula(n) { return n.toFixed(2).replace('.', ','); }

  // Monta tudo a partir de "hoje". Devolve o estado que o servidor falso guarda em memória.
  function criar(hoje) {
    hoje = hoje || new Date();
    var sorteio = sorteador(20261221);
    var pesos = PESOS_INICIAIS.map(function (p) { return { nome: p.nome, pct: p.pct }; });
    var tetos = TETOS_INICIAIS.map(function (t) { return { chave: t.chave, nome: t.nome, valor: t.valor, ajuda: t.ajuda }; });

    // Dias em que o pipeline rodou: de 45 dias atrás até hoje, menos dois dias sem execução.
    var diasSemRodar = { 13: true, 24: true };
    var diasComRodada = [];
    for (var d = 45; d >= 0; d--) if (!diasSemRodar[d]) diasComRodada.push(d);

    var brutas = ESCRITAS.concat(vagasDePreenchimento(sorteio, diasComRodada.filter(function (x) { return x > 0; })));
    var vagas = brutas.map(function (b, i) {
      var v = {
        id: 'demo-' + ('000' + (i + 1)).slice(-4), empresa: b.e, cargo: b.c, local: b.l, faixa: '', link: 'https://exemplo.com.br/vagas/' + (i + 1),
        trilha: b.t, fit: b.semNotas ? null : b.fit, esc: b.semNotas ? null : b.esc, emp: b.semNotas ? null : b.emp,
        base: b.base, status: b.st || 'Nova', entrou: iso(hoje, b.dia), motivoDecisao: '', aplicadaEm: b.ap ? iso(hoje, b.ap) : '',
        descricao: !!b.desc, queMudou: '', proxima: '', proximaData: '', motivo: '', _sorteio: b.sorteio
      };
      v.motivo = b.m !== undefined ? b.m : motivoDeExemplo(v);
      if (b.mudou) { // o que a reavaliação mudou: calcula o score de antes trocando uma nota
        var antes = { fit: v.fit, esc: v.esc, emp: v.emp };
        antes[b.mudou.campo] = b.mudou.de;
        v.queMudou = virgula(calcularScore(antes, pesos, tetos)) + ' → ' + virgula(calcularScore(v, pesos, tetos)) + '\n' + b.mudou.texto;
      }
      if (b.px) { v.proxima = b.px.replace('{pd}', ddmm(hoje, b.pd)); v.proximaData = b.pd > 0 ? iso(hoje, -b.pd) : ''; }
      if (b.mot) v.motivoDecisao = b.mot;
      return v;
    });

    // Vagas de preenchimento: decide o status pelo score (mais Seguir nas altas, mais Descartada nas baixas).
    vagas.forEach(function (v) {
      if (v._sorteio === undefined) return;
      var s = calcularScore(v, pesos, tetos);
      var r = v._sorteio;
      if (s !== null && s >= 4 && r < 0.2) v.status = 'Seguir';
      else if (s !== null && s < 3.3 && r < 0.6) { v.status = 'Descartada'; v.motivoDecisao = MOTIVOS_DE_DESCARTE[Math.floor(r * 100) % MOTIVOS_DE_DESCARTE.length]; }
      else if (r > 0.93 && v.status === 'Nova') { v.base = 'Descrição'; v.descricao = true; }
      delete v._sorteio;
    });
    // Duas das reavaliadas ficam sem texto de mudança (nota igual à do título): é o caso mais comum.
    var vagasSemMudanca = vagas.filter(function (v) { return v.base === 'Descrição' && v.queMudou === '' && (v.status === 'Nova' || v.status === 'Seguir'); });
    vagasSemMudanca.forEach(function (v) { v.queMudou = 'Sem mudança\nA descrição confirmou as notas dadas pelo título.'; });

    // ---- E-mails por vaga (tela Aplicações) ----
    function achar(empresa, cargo) { return vagas.filter(function (v) { return v.empresa === empresa && v.cargo === cargo; })[0].id; }
    var eventos = {};
    eventos[achar('Tarrafa Pagamentos', 'Product Ops Pleno')] = [
      { data: iso(hoje, 3), tipo: 'convite', resumo: 'Convite para entrevista com a liderança do produto, na semana que vem.', acao: 'Responder escolhendo um horário', prazo: iso(hoje, -2), mudanca: 'Em processo → Em processo', de: 'tarrafa.example' },
      { data: iso(hoje, 9), tipo: 'proximo_passo', resumo: 'Desafio de caso enviado: montar um plano de 30-60-90 dias.', acao: 'Entregar o caso em 5 dias', prazo: iso(hoje, 4), mudanca: 'Aplicada → Em processo', de: 'tarrafa.example' },
      { data: iso(hoje, 14), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'tarrafa.example' }
    ];
    eventos[achar('Bússola Seguros', 'Program Manager Sr')] = [
      { data: iso(hoje, 4), tipo: 'proximo_passo', resumo: 'Proposta enviada por e-mail, com resposta pedida até o fim da semana.', acao: 'Responder a proposta', prazo: iso(hoje, -3), mudanca: 'Em processo → Oferta', de: 'bussola.example' },
      { data: iso(hoje, 12), tipo: 'convite', resumo: 'Convite para a conversa final com a diretoria.', acao: 'Confirmar presença', prazo: '', mudanca: 'Aplicada → Em processo', de: 'bussola.example' },
      { data: iso(hoje, 21), tipo: 'proximo_passo', resumo: 'Avançou para a etapa com o gestor da área.', acao: '', prazo: '', mudanca: 'não muda', de: 'bussola.example' },
      { data: iso(hoje, 30), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'bussola.example' }
    ];
    eventos[achar('Ipê Varejo', 'Excelência Operacional Sr')] = [
      { data: iso(hoje, 8), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'ipe.example' }
    ];
    eventos[achar('Gaivota Mobilidade', 'Technical Program Manager')] = [
      { data: iso(hoje, 1), tipo: 'sem_resposta', resumo: 'Sem e-mail há 11 dias.', acao: '', prazo: '', mudanca: 'não muda', de: '' },
      { data: iso(hoje, 12), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'gaivota.example' }
    ];
    eventos[achar('Nimbo Cloud', 'PM de Plataforma Interna')] = [
      { data: iso(hoje, 18), tipo: 'recusa', resumo: 'Seguiram com outro perfil, mais técnico.', acao: '', prazo: '', mudanca: 'Em processo → Não passou', de: 'nimbo.example' },
      { data: iso(hoje, 27), tipo: 'proximo_passo', resumo: 'Entrevista técnica marcada com o time de plataforma.', acao: '', prazo: '', mudanca: 'Aplicada → Em processo', de: 'nimbo.example' },
      { data: iso(hoje, 40), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'nimbo.example' }
    ];
    eventos[achar('Vértice Telecom', 'Program Manager')] = [
      { data: iso(hoje, 10), tipo: 'recusa', resumo: 'A vaga foi encerrada pela empresa.', acao: '', prazo: '', mudanca: 'Aplicada → Encerrada', de: 'vertice.example' },
      { data: iso(hoje, 25), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'vertice.example' }
    ];
    eventos[achar('Lumiar Educação', 'Melhoria Contínua Pleno')] = [
      { data: iso(hoje, 6), tipo: 'ambíguo', resumo: 'E-mail pode ser de mais de uma vaga: Seu processo na Lumiar', acao: '', prazo: '', mudanca: 'não muda', de: 'lumiar.example' },
      { data: iso(hoje, 11), tipo: 'convite', resumo: 'Entrevista com a pessoa responsável pela área, feita por vídeo.', acao: '', prazo: '', mudanca: 'Aplicada → Em processo', de: 'lumiar.example' },
      { data: iso(hoje, 20), tipo: 'confirmacao', resumo: 'Candidatura recebida.', acao: '', prazo: '', mudanca: 'não muda', de: 'lumiar.example' }
    ];
    eventos[achar('Onda Verde Alimentos', 'Analista de Processos Sr')] = [
      { data: iso(hoje, 30), tipo: 'outro', resumo: 'Aviso de que o processo seletivo foi pausado.', acao: '', prazo: '', mudanca: 'Seguir → Encerrada', de: 'ondaverde.example' }
    ];

    // ---- Log por dia, coerente com as vagas: gravadas do dia = vagas que entraram no dia ----
    var log = [];
    diasComRodada.forEach(function (dias) {
      var dia = iso(hoje, dias);
      var gravadas = vagas.filter(function (v) { return v.entrou === dia; }).length;
      var duplicadas = Math.round(gravadas * (0.7 + sorteio() * 0.9));
      var cortadas = Math.round(gravadas * (1.8 + sorteio() * 1.6));
      var custoTriagem = Math.round(gravadas * (0.0017 + sorteio() * 0.0009) * 1e6) / 1e6;
      var custoExtra = Math.round((0.0002 + sorteio() * 0.0004) * 1e6) / 1e6; // acompanhamento de e-mails
      log.push({ dia: dia, custo: Math.round((custoTriagem + custoExtra) * 1e6) / 1e6, custoTriagem: custoTriagem, triadas: gravadas,
        extraidas: gravadas + duplicadas + cortadas, duplicadas: duplicadas, cortadas: cortadas, gravadas: gravadas, execucoes: 3,
        comErro: dias === 14 ? 1 : 0 });
    });

    var hoje0 = log[log.length - 1];
    return {
      hoje: hoje, vagas: vagas, eventos: eventos, log: log, pesos: pesos, tetos: tetos, perfil: PERFIL.map(function (c) { return Object.assign({}, c); }),
      trilhas: TRILHAS.map(function (t) { return { nome: t.nome, quando: t.quando }; }),
      listas: { palavras: LISTAS.palavras.slice(), locais: LISTAS.locais.slice(), faltando: false },
      triagem: { ultima: { quando: doisDigitos(hoje.getDate()) + '/' + doisDigitos(hoje.getMonth() + 1) + '/' + hoje.getFullYear() + ' 07:02', etapa: 'Triagem',
        gravadas: hoje0.gravadas, triadas: hoje0.triadas, erros: '', custo: hoje0.custoTriagem }, gastoHoje: hoje0.custo, tetoDia: 0.5, ligada: true }
    };
  }

  var api = { criar: criar, calcularScore: calcularScore, iso: iso, paraIso: paraIso, PESOS_INICIAIS: PESOS_INICIAIS, TETOS_INICIAIS: TETOS_INICIAIS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
