// SERVIDOR FALSO da demonstração pública.
// No app de verdade, a página fala com o Google por google.script.run (funções de src/web.js, webConfig.js,
// webListas.js e webPerfil.js). Aqui existe um google.script.run de mentira, com as mesmas 10 funções,
// que guarda tudo na memória da página, usa os dados de dados-ficticios.js e aplica as mesmas regras e
// mensagens de erro do original. Recarregar a página volta tudo ao começo.
// Funciona no navegador (instala window.google) e no Node (module.exports), para os testes.

var ServidorFalso = (function () {
  'use strict';

  var Dados = typeof DadosFicticios !== 'undefined' ? DadosFicticios : require('./dados-ficticios.js');

  var STATUS_DA_ACAO = { seguir: 'Seguir', apliquei: 'Aplicada', descartar: 'Descartada', fechou: 'Encerrada' };
  var LISTA_DE_STATUS = ['Nova', 'Seguir', 'Descartada', 'Aplicada', 'Em processo', 'Oferta', 'Não passou', 'Encerrada'];
  var STATUS_QUE_PODEM_APROFUNDAR = ['Nova', 'Seguir'];
  var MINIMO_DA_DESCRICAO = 100, MAXIMO_DA_DESCRICAO = 20000;
  var LIMITE_DO_TEXTO_DO_PERFIL = 4000, LIMITE_DO_QUANDO_USAR = 600, MAXIMO_DE_ITENS_DA_LISTA = 80, LIMITE_DO_ITEM_DA_LISTA = 60;
  var NOMES_DOS_PESOS = ['Fit', 'Escopo', 'Empresa'];
  var CONDICAO_DO_TETO = { nivel1: 'Escopo 1', nivel2: 'Escopo 2', nivel3: 'Escopo 3', fitBaixo: 'Fit 1 ou 2' };

  function copia(x) { return JSON.parse(JSON.stringify(x)); }
  function texto(x) { return x === null || x === undefined ? '' : String(x).trim(); }
  function doisDigitos(n) { return (n < 10 ? '0' : '') + n; }
  function semAcento(t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  // Mesmas checagens de conferirTextoDaTela (webPerfil.js): texto que vai para a IA.
  function conferirTexto(rotulo, valor, obrigatorio, limite) {
    var depois = texto(valor).replace(/\r\n?/g, '\n');
    if (obrigatorio && depois === '') throw new Error('Preencha "' + rotulo + '": a triagem precisa dele.');
    if (depois.length > limite) throw new Error('"' + rotulo + '" tem ' + depois.length + ' caracteres; o máximo é ' + limite + '.');
    if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(depois)) throw new Error('"' + rotulo + '" parece ter um e-mail. Este texto vai para a IA: tire dados de contato.');
    if (/^[=+@]|^-[\d(.,]/.test(depois)) throw new Error('"' + rotulo + '" não pode começar com = + @ nem com "-" colado a um número. Comece com uma palavra.');
    return depois;
  }

  // Cria o servidor, com um estado novo a partir de "hoje". Devolve as 10 funções e o estado (para testes).
  function criar(hoje) {
    hoje = hoje || new Date();
    var estado = Dados.criar(hoje);
    var hojeIso = Dados.paraIso(hoje);

    function vagaPeloId(id) {
      var v = estado.vagas.filter(function (x) { return x.id === id; })[0];
      if (!v) throw new Error('Não achei essa vaga na aba Vagas (pode ter ido para o Arquivo). Clique em Atualizar.');
      return v;
    }

    function guia() {
      var criterio = function (nome, campo) {
        var c = estado.perfil.filter(function (x) { return x.campo === campo; })[0];
        return c && texto(c.texto) ? { nome: nome, texto: texto(c.texto) } : null;
      };
      return {
        pesos: copia(estado.pesos),
        tetos: estado.tetos.filter(function (t) { return typeof t.valor === 'number'; }).map(function (t) { return { quando: CONDICAO_DO_TETO[t.chave], maximo: t.valor }; }),
        trilhas: copia(estado.trilhas),
        criterios: [criterio('Fit com o perfil', 'Nota de fit'), criterio('Escopo', 'Nota de escopo'), criterio('Empresa', 'Nota de empresa')].filter(Boolean)
      };
    }
    function config() { return { pesos: copia(estado.pesos), tetos: copia(estado.tetos), trilhas: copia(estado.trilhas), faltando: [], listas: copia(estado.listas) }; }
    function perfil() { return { campos: copia(estado.perfil), faltando: [] }; }

    // NÃO é IA: procura poucas palavras no texto para a demonstração mostrar a nota mudando.
    function releituraSimulada(v, t) {
      var texto = semAcento(t), antes = Dados.calcularScore(v, estado.pesos, estado.tetos), escAntes = v.esc, motivo;
      if (/sem (time|gestao|equipe)/.test(texto)) {
        v.esc = 5; motivo = 'a descrição diz que não há gestão de pessoas.';
      } else if (/liderar|lideranca|gestao de pessoas|gerenciar (um |o )?time|head|diretor/.test(texto)) {
        v.esc = 2; motivo = 'a descrição pede gestão direta de pessoas.';
      }
      var depois = Dados.calcularScore(v, estado.pesos, estado.tetos);
      var numero = function (n) { return n.toFixed(2).replace('.', ','); };
      v.base = 'Descrição';
      v.queMudou = (antes === null || depois === null ? '' : numero(antes) + ' → ' + numero(depois) + '\n') +
        (v.esc !== escAntes ? 'Escopo ' + escAntes + ' → ' + v.esc + ': ' + motivo : 'A descrição confirma o que o título indicava.') +
        '\n(Simulação da demonstração: no app, quem relê a vaga é o Claude.)';
      v.motivo = 'Vaga relida com a descrição colada. Risco: ' + (v.esc <= 2 ? 'cargo de liderança, acima do nível buscado.' : 'conferir os requisitos na conversa.');
      v.atualizadaEm = hojeIso;
    }

    function decisaoParaTela(v) { return { status: v.status || 'Nova', motivoDecisao: v.motivoDecisao, aplicadaEm: v.aplicadaEm }; }

    var funcoes = {
      dadosDoWebApp: function () {
        var agora = new Date();
        return {
          vagas: estado.vagas.map(function (v) {
            var c = copia(v);
            c.score = Dados.calcularScore(v, estado.pesos, estado.tetos);
            return c;
          }),
          guia: guia(), triagem: copia(estado.triagem), eventos: copia(estado.eventos), log: copia(estado.log),
          atualizadoEm: doisDigitos(agora.getDate()) + '/' + doisDigitos(agora.getMonth() + 1) + '/' + agora.getFullYear() + ' ' + doisDigitos(agora.getHours()) + ':' + doisDigitos(agora.getMinutes())
        };
      },

      // pedido = { id, acao: seguir|apliquei|descartar|fechou, motivo, data }. Mesmas regras de planejarDecisao (web.js).
      mudarStatusDaVaga: function (pedido) {
        var v = vagaPeloId(pedido.id);
        var status = STATUS_DA_ACAO[pedido.acao];
        if (!status) throw new Error('Ação desconhecida: ' + pedido.acao);
        var antes = { 'Status': v.status, 'Motivo da decisão': v.motivoDecisao, 'Data aplicação': v.aplicadaEm, 'Última atualização': v.atualizadaEm || '' };
        var anterior = {};
        Object.keys(antes).forEach(function (k) { anterior[k] = { valor: antes[k] }; });
        var data = null;
        if (pedido.acao === 'apliquei') {
          var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto(pedido.data));
          var d = p ? new Date(Number(p[1]), Number(p[2]) - 1, Number(p[3])) : null;
          if (!d || d.getDate() !== Number(p[3])) throw new Error('Informe a data da aplicação.');
          data = texto(pedido.data);
        }
        if (pedido.acao === 'descartar') {
          var m = texto(pedido.motivo).slice(0, 500);
          v.motivoDecisao = /^[=+@-]/.test(m) ? m.slice(1) : m;
        } else if (antes['Status'] === 'Descartada' && pedido.acao !== 'fechou') {
          v.motivoDecisao = '';
        }
        if (pedido.acao === 'apliquei') v.aplicadaEm = data;
        if (pedido.acao === 'seguir' && antes['Status'] === 'Aplicada') v.aplicadaEm = '';
        v.status = status;
        v.atualizadaEm = hojeIso;
        var resposta = decisaoParaTela(v);
        resposta.anterior = anterior;
        return resposta;
      },

      desfazerStatusDaVaga: function (pedido) {
        var v = vagaPeloId(pedido.id);
        if (v.status !== pedido.statusGravado) throw new Error('A vaga mudou depois disso. Ajuste direto na planilha.');
        var a = pedido.anterior;
        var status = texto(a['Status'].valor);
        if (status !== '' && LISTA_DE_STATUS.indexOf(status) === -1) throw new Error('Status desconhecido: ' + status);
        v.status = status || 'Nova';
        v.motivoDecisao = texto(a['Motivo da decisão'].valor);
        v.aplicadaEm = texto(a['Data aplicação'].valor);
        v.atualizadaEm = texto(a['Última atualização'].valor);
        return decisaoParaTela(v);
      },

      // pedido = { id, descricao }. Como no app, guarda o texto e já devolve a nota nova.
      salvarDescricaoDaVaga: function (pedido) {
        var v = vagaPeloId(pedido.id);
        var t = texto(pedido.descricao).replace(/\r\n?/g, '\n');
        if (t.length < MINIMO_DA_DESCRICAO) throw new Error('A descrição está curta demais. Cole o texto completo da vaga (responsabilidades e requisitos).');
        if (STATUS_QUE_PODEM_APROFUNDAR.indexOf(v.status) === -1) throw new Error('Só dá para colar a descrição de vagas Nova ou Seguir (esta está como ' + v.status + ').');
        if (v.base === 'Descrição') {
          throw new Error('Esta vaga já foi avaliada com a descrição. Para avaliar de novo, apague a célula "Base da nota" dela na planilha e cole a nova descrição.');
        }
        var cortou = t.length > MAXIMO_DA_DESCRICAO;
        var nova = v.base === 'Descrição falhou';
        if (nova) v.base = 'Título';
        v.descricao = true;
        releituraSimulada(v, t);
        var vaga = copia(v);
        vaga.score = Dados.calcularScore(v, estado.pesos, estado.tetos);
        return { descricao: true, base: v.base, cortou: cortou, nova: nova, vaga: vaga };
      },

      configDoWebApp: function () { return config(); },

      // pedido = { pesos: { Fit: 40, ... }, tetos: { nivel1: 2.5, nivel3: null, ... } }
      salvarPontuacao: function (pedido) {
        if (!pedido || !pedido.pesos || !pedido.tetos) throw new Error('A página não mandou os pesos e os tetos.');
        var soma = 0, novosPesos = NOMES_DOS_PESOS.map(function (nome) {
          var x = pedido.pesos[nome];
          if (typeof x !== 'number' || !isFinite(x) || x < 0 || x > 100) throw new Error('O peso de "' + nome + '" precisa ser um número de 0 a 100.');
          var pct = Math.round(x * 100) / 100;
          soma += pct;
          return pct;
        });
        if (Math.abs(soma - 100) > 0.001) throw new Error('Os pesos somam ' + (Math.round(soma * 100) / 100) + '%. Eles precisam somar 100%.');
        var novosTetos = estado.tetos.map(function (t) {
          if (!(t.chave in pedido.tetos)) throw new Error('Faltou o teto "' + t.nome + '".');
          var x = pedido.tetos[t.chave];
          if (x === null || x === '') return null;
          if (typeof x === 'number' && isFinite(x) && x >= 1 && x <= 5) return Math.round(x * 100) / 100;
          throw new Error('O teto "' + t.nome + '" precisa ser um número de 1 a 5, ou ficar vazio (sem limite).');
        });
        var alterados = [];
        estado.pesos.forEach(function (p, k) { if (p.pct !== novosPesos[k]) { alterados.push('Config · peso ' + p.nome); p.pct = novosPesos[k]; } });
        estado.tetos.forEach(function (t, k) { if (t.valor !== novosTetos[k]) { alterados.push('Config · ' + t.nome.toLowerCase()); t.valor = novosTetos[k]; } });
        return { config: config(), guia: guia(), alterados: alterados };
      },

      // pedido = { trilhas: { "nome": "quando usar" } } com todas as trilhas.
      salvarTrilhas: function (pedido) {
        if (!pedido || !pedido.trilhas) throw new Error('A página não mandou as trilhas.');
        Object.keys(pedido.trilhas).forEach(function (nome) {
          if (!estado.trilhas.some(function (t) { return t.nome === nome; })) {
            throw new Error('A trilha "' + nome + '" não existe na aba Config. Criar ou renomear trilha é feito direto na planilha.');
          }
        });
        var novos = estado.trilhas.map(function (t) {
          if (typeof pedido.trilhas[t.nome] !== 'string') throw new Error('Faltou o texto da trilha "' + t.nome + '".');
          return conferirTexto('Quando usar, trilha "' + t.nome + '"', pedido.trilhas[t.nome].replace(/\s*\n\s*/g, ' '), true, LIMITE_DO_QUANDO_USAR);
        });
        var alterados = [];
        estado.trilhas.forEach(function (t, k) { if (t.quando !== novos[k]) { alterados.push('Config · trilha "' + t.nome + '"'); t.quando = novos[k]; } });
        return { config: config(), guia: guia(), alterados: alterados };
      },

      // pedido = { palavras: [...], locais: [...] }
      salvarListas: function (pedido) {
        if (!pedido) throw new Error('A página não mandou as listas.');
        function conferirLista(rotulo, itens) {
          if (!Array.isArray(itens)) throw new Error('A página não mandou a lista "' + rotulo + '".');
          var vistos = {}, limpa = [];
          itens.forEach(function (item) {
            if (typeof item !== 'string') throw new Error('A lista "' + rotulo + '" tem um item que não é texto.');
            var t = conferirTexto(rotulo + ' "' + item.trim() + '"', item.replace(/\s+/g, ' '), false, LIMITE_DO_ITEM_DA_LISTA);
            if (t === '' || vistos[semAcento(t)]) return;
            vistos[semAcento(t)] = true;
            limpa.push(t);
          });
          if (limpa.length > MAXIMO_DE_ITENS_DA_LISTA) throw new Error('A lista "' + rotulo + '" tem ' + limpa.length + ' itens; o máximo é ' + MAXIMO_DE_ITENS_DA_LISTA + '.');
          return limpa;
        }
        var palavras = conferirLista('Palavras proibidas', pedido.palavras);
        var locais = conferirLista('Locais aceitos', pedido.locais);
        var alterados = [];
        if (palavras.join('\n') !== estado.listas.palavras.join('\n')) { alterados.push('Config · palavras proibidas no título'); estado.listas.palavras = palavras; }
        if (locais.join('\n') !== estado.listas.locais.join('\n')) { alterados.push('Config · locais aceitos'); estado.listas.locais = locais; }
        return { config: config(), guia: guia(), alterados: alterados };
      },

      perfilDoWebApp: function () { return perfil(); },

      // pedido = { textos: { campo: texto } } com todos os campos.
      salvarPerfil: function (pedido) {
        var textos = pedido && pedido.textos;
        if (!textos || typeof textos !== 'object') throw new Error('A página não mandou os textos.');
        var novos = estado.perfil.map(function (c) {
          if (typeof textos[c.campo] !== 'string') throw new Error('Faltou o campo "' + c.campo + '".');
          return conferirTexto(c.campo, textos[c.campo], c.obrigatorio, LIMITE_DO_TEXTO_DO_PERFIL);
        });
        var alterados = [];
        estado.perfil.forEach(function (c, k) { if (c.texto !== novos[k]) { alterados.push(c.campo); c.texto = novos[k]; } });
        return { perfil: perfil(), guia: guia(), alterados: alterados };
      }
    };

    return { funcoes: funcoes, estado: estado };
  }

  // google.script.run de mentira: .withSuccessHandler(f).withFailureHandler(g).nomeDaFuncao(argumento),
  // em qualquer ordem, com um atraso pequeno, e só texto/número/lista (como o Google, o resultado é copiado).
  function instalar(janela, hoje) {
    var servidor = criar(hoje);
    function encadear(ok, falha) {
      var run = {
        withSuccessHandler: function (f) { return encadear(f, falha); },
        withFailureHandler: function (f) { return encadear(ok, f); }
      };
      Object.keys(servidor.funcoes).forEach(function (nome) {
        run[nome] = function (argumento) {
          var pedido = argumento === undefined ? undefined : copia(argumento);
          setTimeout(function () {
            var resposta, erro = null;
            try { resposta = copia(servidor.funcoes[nome](pedido)); } catch (e) { erro = e; }
            if (erro) { if (falha) falha({ message: erro.message }); else if (janela.console) janela.console.error(erro); }
            else if (ok) ok(resposta);
          }, nome === 'salvarDescricaoDaVaga' ? 1500 : 120 + Math.floor(Math.random() * 180)); // reler a vaga leva alguns segundos
        };
      });
      return run;
    }
    janela.google = { script: { run: encadear(null, null) } };
    janela.DEMO_ESTADO = servidor.estado; // só para conferir nos testes
    return servidor;
  }

  var api = { criar: criar, instalar: instalar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
