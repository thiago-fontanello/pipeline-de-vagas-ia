# Como rodar

Há duas coisas aqui: **ver a demonstração** (sem instalar nada do Google) e **montar o seu próprio pipeline**.

## 1. Ver a demonstração (dados fictícios)

Precisa só do [Node.js](https://nodejs.org).

```bash
node demo/montar.js     # monta demo/dist/index.html
node demo/servir.js     # abre em http://localhost:8123
node demo/testar.js     # testa o servidor falso e os dados
```

Também dá para abrir `docs/index.html` direto no navegador. Mais detalhes em [`demo/LEIA-ME.md`](../demo/LEIA-ME.md).

## 2. Montar o seu pipeline

Você vai precisar de uma conta Google, do Node.js, de uma chave da API da Anthropic e de e-mails de alerta de vaga no seu Gmail.

1. **Instale o clasp**, a ferramenta que envia código ao Apps Script: `npm install -g @google/clasp`.
2. **Ative a Apps Script API** em <https://script.google.com/home/usersettings> e rode `clasp login`.
3. **Crie uma planilha nova** no Google Sheets e, nela, um projeto Apps Script vinculado (Extensões, Apps Script). Anote o ID do script e o ID da planilha.
4. **Copie `.clasp.json.example` para `.clasp.json`** e troque `SEU_SCRIPT_ID` e `ID_DA_SUA_PLANILHA` pelos seus. O `.clasp.json` está no `.gitignore`: nunca o versione.
5. **Envie o código:** `clasp push`.
6. **Monte as abas:** no editor do Apps Script, rode a função `configurarPlanilha()` (arquivo `planilha/montagem`) **uma única vez**, numa planilha vazia. Ela cria `Vagas`, `Config`, `Perfil`, `Log`, `Eventos` e `Arquivo`, e se recusa a rodar se alguma já existir.
7. **Preencha a aba `Perfil`** (veja [`exemplos/perfil-exemplo.md`](../exemplos/perfil-exemplo.md)). Não escreva nome, telefone, e-mail nem empregador: esse texto vai para a API.
8. **Guarde a chave da API** em Configurações do projeto, "Propriedades do script", com o nome `ANTHROPIC_API_KEY`. Nunca na planilha nem no código.
9. **Confira o remetente dos alertas** na aba `Config` ("Remetente dos alertas") e teste a leitura: rode `testarLeitura()` (arquivo `execucoes`). Ela não escreve nada.
10. **Teste a triagem sem gravar:** rode `testarTriagem()`, que faz uma chamada real ao modelo (custa uma fração de centavo) e não grava; depois `testarRodadaDiaria()` (arquivo `rodada`), que faz chamadas reais ao modelo mas não grava.
11. **Agende:** crie um gatilho diário para `rodadaDiaria()` em Gatilhos, no editor.
12. **Web app (opcional):** Implantar, Nova implantação, Aplicativo da Web, executar como **você** e acesso **somente você**. Não mude o acesso para "qualquer pessoa".

### Custos e segurança

- A aba `Config` tem os preços do modelo, o **interruptor da triagem** e os tetos de gasto por dia, de vagas por execução e de chamadas por execução. Para parar qualquer gasto na hora, mude "Triagem ligada" para `Não`.
- O pipeline só lê e-mails e escreve na planilha. Não envia nada em seu nome.
- Os e-mails de processos perdem links, endereços de e-mail, telefones, CPF e os nomes que você listar em "Nomes a remover dos e-mails" antes de irem ao modelo. Preencha esse campo.
