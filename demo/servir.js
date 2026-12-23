// Serve a página montada em http://localhost:8123 para você testar no navegador (o mesmo que abrir
// demo/dist/index.html com dois cliques, mas por um endereço de verdade).
// Uso:  node demo/servir.js     (Ctrl+C para parar)
const http = require('http');
const fs = require('fs');
const path = require('path');
const arquivo = path.join(__dirname, 'dist', 'index.html');
http.createServer((pedido, resposta) => {
  resposta.setHeader('Content-Type', 'text/html; charset=utf-8');
  resposta.setHeader('Cache-Control', 'no-store');
  resposta.end(fs.readFileSync(arquivo));
}).listen(8123, () => console.log('Demonstração em http://localhost:8123 (Ctrl+C para parar)'));
