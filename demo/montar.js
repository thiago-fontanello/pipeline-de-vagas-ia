// Monta a PÁGINA DE DEMONSTRAÇÃO: um único arquivo HTML estático, sem servidor e sem internet.
// Pega o src/Index.html de verdade (o mesmo do app pessoal) e junta: a faixa "dados fictícios", o aviso
// VERSAO_PUBLICA (que esconde Salário e Currículo) e o servidor falso com os dados inventados.
// Uso:  node demo/montar.js            -> demo/dist/index.html
// Se o Index.html mudar de um jeito que quebra um dos encaixes abaixo, o script para com um erro claro.

const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const lerArquivo = (...partes) => fs.readFileSync(path.join(raiz, ...partes), 'utf8').replace(/\r\n/g, '\n');

// Troca um trecho que precisa existir exatamente uma vez.
function trocar(texto, antigo, novo, nome) {
  const n = texto.split(antigo).length - 1;
  if (n !== 1) throw new Error('Encaixe "' + nome + '" não achado exatamente uma vez no Index.html (achei ' + n + ').');
  return texto.replace(antigo, () => novo);
}

// Um </script> dentro de um arquivo embutido fecharia o bloco antes da hora.
function codigoEmbutido(...partes) {
  const codigo = lerArquivo(...partes);
  if (/<\/script/i.test(codigo)) throw new Error('O arquivo ' + partes.join('/') + ' tem "</script": não dá para embutir.');
  return codigo;
}

const estilo = `
<style>
  /* Faixa da demonstração */
  .faixa-demo { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; justify-content: center; padding: 10px 24px; font-size: 13px; line-height: 1.45; text-align: center; color: #1e3a8a; background: #eef3fe; border-bottom: 1px solid #d6e2fb; }
  .faixa-demo strong { font-weight: 600; }
  /* Sem Salário, são três pesos em vez de quatro */
  .cfg-pesos { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  @media (max-width: 720px) { .cfg-pesos { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>`;

const faixa = `
<div class="faixa-demo" role="note">
  <span><strong>Demonstração com dados fictícios.</strong> Tudo aqui é inventado. Mexa à vontade: ao recarregar, volta ao começo.</span>
</div>`;

let pagina = lerArquivo('src', 'Index.html');
// O app pessoal recebe esta tag do Google (doGet, em web.js); a página estática precisa trazer a sua.
pagina = trocar(pagina, '<title>Pipeline de Vagas</title>', '<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Pipeline de Vagas · demonstração</title>', 'título');
pagina = trocar(pagina, '</head>', estilo + '\n<script>window.VERSAO_PUBLICA = true;</script>\n<script>\n' +
  codigoEmbutido('demo', 'dados-ficticios.js') + '\n' + codigoEmbutido('demo', 'servidor-falso.js') +
  '\nServidorFalso.instalar(window);\n</script>\n</head>', 'cabeça');
pagina = trocar(pagina, '<body>\n<div class="layout">', '<body>' + faixa + '\n<div class="layout">', 'corpo');

const destino = path.join(raiz, 'demo', 'dist', 'index.html');
fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.writeFileSync(destino, pagina, 'utf8');
console.log('Página montada: ' + destino + ' (' + Math.round(pagina.length / 1024) + ' KB)');
