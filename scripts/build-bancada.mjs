/**
 * Monta a bancada de testes a partir do `financeiro.html`.
 *
 * A bancada é a cópia que vai para o artefato do Claude, onde o app é testado
 * antes de qualquer coisa ir para produção. É o MESMO arquivo que as sondas
 * verificaram, com duas linhas injetadas — e não um segundo build, que
 * ninguém testaria e que poderia divergir em silêncio do que vai ao ar.
 *
 * As duas linhas:
 *
 * 1. `window.__BANCADA__`, que faz o convite do tour aparecer toda vez que a
 *    página abre, mesmo depois do tour inteiro feito. No app de verdade isso
 *    seria uma porta batendo na cara de quem já aprendeu; na bancada é o
 *    contrário, porque ela existe para ser aberta vinte vezes seguidas para
 *    conferir a mesma tela.
 *
 * 2. Uma meta de busca, que o artefato usa para se descrever.
 *
 * Este script existe para que esse preparo seja reproduzível e revisável, em
 * vez de um punhado de comandos digitados na hora de publicar.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENTRADA = fileURLToPath(new URL('../financeiro.html', import.meta.url));
const SAIDA = process.argv[2];

if (!SAIDA) {
  console.error('uso: node scripts/build-bancada.mjs <arquivo-de-saida.html>');
  process.exit(1);
}

const original = readFileSync(ENTRADA, 'utf8');

const INJECAO = [
  '<meta name="claude:search" content="controle financeiro pessoal, fluxo de caixa, tutorial assistido">',
  '<script>window.__BANCADA__ = true;</script>',
].join('\n');

if (!original.includes('</title>')) {
  console.error('o HTML não tem </title>: a injeção não teria onde entrar');
  process.exit(1);
}

const bancada = original.replace('</title>', `</title>\n${INJECAO}`);

// Conferir em vez de confiar: uma troca que não aconteceu sai daqui como um
// arquivo idêntico ao original, e a bancada publicada não teria o tour.
if (!bancada.includes('__BANCADA__')) {
  console.error('a marca da bancada não entrou no arquivo');
  process.exit(1);
}

writeFileSync(SAIDA, bancada);
console.log(`bancada: ${SAIDA} (${Math.round(bancada.length / 1024)} kB)`);
