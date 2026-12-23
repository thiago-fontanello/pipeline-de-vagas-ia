// WEB APP PESSOAL, tela Configurações, parte 3 (passo 9.5): as duas listas que filtram os alertas do LinkedIn,
// na aba Config: "Palavras proibidas no título" (coluna A) e "Locais aceitos" (coluna B), logo abaixo do
// cabeçalho. É a mesma leitura de lerConfig (config.js): uma lista vai até onde houver células preenchidas.
// A tela só escreve nas colunas A e B dessas linhas. As colunas ao lado (anotações, trilhas, empresas) não são tocadas.
// Vale a partir da próxima leitura dos alertas; as vagas que já estão na planilha não mudam.
// Depende de web.js, webPerfil.js (conferirTextoDaTela) e webConfig.js (gravarNaConfig, valoresIguais).

const CABECALHO_DAS_LISTAS_DE_FILTRO = "Palavras proibidas no título";
const MAXIMO_DE_ITENS_DA_LISTA = 80;
const LIMITE_DO_ITEM_DA_LISTA = 60;

// Linhas da Config -> as duas listas. Função pura: não lê a planilha.
function montarListasParaWeb(linhas) {
  const cabecalho = linhas.findIndex(l => l[0] === CABECALHO_DAS_LISTAS_DE_FILTRO);
  if (cabecalho === -1) return { palavras: [], locais: [], faltando: true };
  const abaixo = linhas.slice(cabecalho + 1);
  const lista = (coluna) => abaixo.map(l => textoDaCelula(l[coluna])).filter(t => t !== "");
  return { palavras: lista(0), locais: lista(1), faltando: false };
}

// Confere uma lista que a página mandou: textos, sem repetir (ignorando maiúscula e acento), sem linha vazia.
function conferirListaDaTela(rotulo, itens) {
  if (!Array.isArray(itens)) throw new Error('A página não mandou a lista "' + rotulo + '".');
  const vistos = {};
  const limpa = [];
  itens.forEach(item => {
    if (typeof item !== "string") throw new Error('A lista "' + rotulo + '" tem um item que não é texto.');
    const texto = conferirTextoDaTela(rotulo + ' "' + item.trim() + '"', item.replace(/\s+/g, " "), false, LIMITE_DO_ITEM_DA_LISTA);
    if (texto === "") return;
    const chave = normalizar(texto);
    if (vistos[chave]) return;
    vistos[chave] = true;
    limpa.push(texto);
  });
  if (limpa.length > MAXIMO_DE_ITENS_DA_LISTA) {
    throw new Error('A lista "' + rotulo + '" tem ' + limpa.length + " itens; o máximo é " + MAXIMO_DE_ITENS_DA_LISTA + ".");
  }
  return limpa;
}

// pedido = { palavras: [...], locais: [...] }. Devolve as células que mudam (colunas A e B), do mesmo jeito
// que planejarPontuacao, com um único registro no histórico por lista. Função pura.
function planejarListas(linhas, pedido) {
  if (!pedido) throw new Error("A página não mandou as listas.");
  const cabecalho = linhas.findIndex(l => l[0] === CABECALHO_DAS_LISTAS_DE_FILTRO);
  if (cabecalho === -1) throw new Error('Não achei o cabeçalho "' + CABECALHO_DAS_LISTAS_DE_FILTRO + '" na aba Config.');
  const atuais = montarListasParaWeb(linhas);
  const listas = [
    { campo: "Config · palavras proibidas no título", coluna: 1, antes: atuais.palavras, depois: conferirListaDaTela("Palavras proibidas", pedido.palavras) },
    { campo: "Config · locais aceitos", coluna: 2, antes: atuais.locais, depois: conferirListaDaTela("Locais aceitos", pedido.locais) },
  ];
  const alteracoes = [];
  listas.forEach(lista => {
    if (lista.antes.join("\n") === lista.depois.join("\n")) return;
    // A lista nova ocupa as linhas logo abaixo do cabeçalho, na mesma ordem; as linhas que sobram ficam vazias.
    const total = Math.max(lista.antes.length, lista.depois.length, abaixoDoCabecalhoComTexto(linhas, cabecalho, lista.coluna - 1));
    const celulas = [];
    for (let k = 0; k < total; k++) {
      const antes = textoDaCelula((linhas[cabecalho + 1 + k] || [])[lista.coluna - 1]);
      const depois = k < lista.depois.length ? lista.depois[k] : "";
      if (antes !== depois) celulas.push({ campo: lista.campo, linha: cabecalho + 2 + k, coluna: lista.coluna, antes: antes, depois: depois, registrar: false });
    }
    if (celulas.length > 0) {
      celulas[0].registrar = true;
      celulas[0].textoAntes = lista.antes.join("; ") || "(vazia)";
      celulas[0].textoDepois = lista.depois.join("; ") || "(vazia)";
      Array.prototype.push.apply(alteracoes, celulas);
    }
  });
  return alteracoes;
}

// Quantas linhas abaixo do cabeçalho vão até a última célula preenchida daquela coluna (com buracos).
function abaixoDoCabecalhoComTexto(linhas, cabecalho, coluna) {
  let ultimo = 0;
  linhas.slice(cabecalho + 1).forEach((l, i) => { if (textoDaCelula(l[coluna]) !== "") ultimo = i + 1; });
  return ultimo;
}

// Chamada pela página.
function salvarListas(pedido) { return gravarNaConfig(linhas => planejarListas(linhas, pedido)); }
