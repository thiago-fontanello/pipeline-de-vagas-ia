# Demonstração com dados fictícios

Uma página única e estática que mostra o app do Pipeline de Vagas funcionando, sem tocar na planilha, no Google nem em nenhum dado real.

## Como funciona

- Usa o **mesmo** `src/Index.html` do app pessoal. Nada é copiado à mão: a página é montada por `montar.js`.
- Um **servidor falso** (`servidor-falso.js`) imita o `google.script.run` com as mesmas 10 funções e as mesmas regras e mensagens de erro do original. Tudo fica na memória da página: ao recarregar, volta ao começo.
- Os **dados inventados** (`dados-ficticios.js`) têm cerca de 94 vagas de empresas fictícias, com notas de 1 a 5, vagas com e sem descrição, todos os status, 8 aplicações com e-mails e um Log coerente com as vagas. As datas são sempre "há X dias", contadas a partir do dia em que a página abre.
- Na versão pública, o `Index.html` esconde **Salário** (coluna, peso, faixa) e a aba **Currículo** (veja `VERSAO_PUBLICA` no `Index.html`). O app pessoal não define essa variável e continua com tudo.

## Comandos (rode na pasta do projeto)

| Para quê | Comando |
|---|---|
| Montar a página (`demo/dist/index.html`) | `node demo/montar.js` |
| Abrir num endereço local (http://localhost:8123) | `node demo/servir.js` |
| Testar o servidor falso e os dados | `node demo/testar.js` |
| Auditar: nenhuma empresa real, dado pessoal, e-mail ou R$ | `node demo/auditar.js` |

Também dá para abrir `demo/dist/index.html` com dois cliques: a página funciona sem internet.

## Regras

- Nada real entra aqui: empresas, e-mails (`.example`), endereços (`exemplo.com.br`) e números do Log são inventados.
- A auditoria compara os textos com uma lista pessoal que fica só no computador de quem roda (`demo/auditoria-local.txt`, ignorada pelo git; modelo em `auditoria-local.exemplo.txt`). Rode-a antes de publicar qualquer coisa.
- `demo/dist/` não é versionado: é gerado por `montar.js`. A cópia que o GitHub Pages publica é `docs/index.html`.

## Nota refeita na demonstração

No app, o botão "Atualizar nota" chama o Claude. Na demonstração não há modelo: `servidor-falso.js` simula a releitura com regras simples (texto que fala em liderar pessoas baixa o escopo; texto que diz "sem time direto" sobe), e a tela avisa que é uma simulação.

## Imagem "antes e depois"

`node demo/gerar-antes-e-depois.js` gera `docs/antes-e-depois.png` (usa o Chrome instalado). O texto da imagem fica no próprio script.

## GIF do README

`node demo/montar.js && node demo/gravar-gif.js` gera `docs/demo.gif` a partir da demonstração. Precisa do Google Chrome e do ffmpeg.
