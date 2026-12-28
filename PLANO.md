# Plano de evolução — revisão de analista

Revisão feita em 28/12/2026 sobre o sistema em `dc07763` (21.812 linhas, 915
testes, 7 telas). O que segue é uma avaliação do produto como ferramenta de
controle financeiro pessoal no Brasil, e um plano para fechar as lacunas.

Cada item é independente e tem tamanho estimado. **Nada aqui é feito sem você
aprovar.** A ordem é uma recomendação, não uma obrigação.

**Como o trabalho anda.** Os itens aprovados são construídos numa branch de
bancada, que **não publica nada**: a publicação só dispara na branch de
produção. O app no ar segue como está até você dar o OK final, e aí a bancada
é levada para a produção de uma vez.

| Feito | Quando |
| --- | --- |
| 1.1 Feriados nacionais | 28/12/2026 |
| 1.2 Reserva de emergência | 28/12/2026 |

---

## O diagnóstico em uma frase

O app tem hoje uma **demonstração de resultado e um fluxo de caixa de primeira
linha** — e não tem **balanço patrimonial** nem **projeção para a frente**.

Em finanças corporativas, as três peças respondem perguntas diferentes:

| Peça | Pergunta que responde | O app hoje |
| --- | --- | --- |
| Resultado (DRE) | Ganhei ou perdi no mês? | **Completo** |
| Fluxo de caixa | O dinheiro entra antes de sair? | **Completo** |
| Balanço patrimonial | Eu estou ficando mais rico? | **Ausente** |
| Projeção | O que vem pela frente? | **Parcial** (só o período aberto) |

Quem só olha resultado e caixa pode passar cinco anos fechando todo mês no azul
e terminar mais pobre — pagando juros de financiamento, com o carro
desvalorizando e sem patrimônio. É a lacuna mais séria, e é o eixo da Onda 2.

A segunda lacuna é **o Brasil**: feriados, 13º, férias, IPCA, CDI, IR,
sazonalidade de janeiro. O app trata o calendário como se fosse de um país sem
feriado móvel e a renda como se fosse de doze parcelas iguais.

A terceira é **a aba de investimentos**, que você ainda não usou — e eu acho
que sei por quê. Ela é um **livro-caixa de aportes**, não uma carteira: anota
quanto entrou e quanto rendeu, e não responde a única pergunta que importa:
*isso foi bom?* Sem comparação com o CDI, "rendeu R$ 250" não quer dizer nada.
R$ 250 sobre R$ 100.000 num ano é péssimo; sobre R$ 2.000 é excelente.

---

## O que está muito bem, e não deve ser mexido

Registro aqui para não se perder no meio das críticas:

- **A data de caixa.** Separar o dia da compra do dia em que o dinheiro sai é o
  acerto central do app, e é o que quase nenhum concorrente faz direito. A
  fatura do cartão cai no vencimento, e isso está certo.
- **O rendimento fora do caixa.** Não contar rendimento como entrada do mês é
  tecnicamente correto e raro.
- **"Quanto ainda posso gastar"** com saldo inicial — a maioria dos apps erra
  essa conta ignorando o que já estava na conta.
- **A análise calculada, não gerada.** Determinística, offline, de graça, e não
  manda os gastos de ninguém para lugar nenhum. Mantenha.
- **A disciplina de teste.** 915 testes com falsificação de cada um é melhor do
  que a média do mercado por uma margem larga.

---

## ONDA 1 — O que falta para o iniciante não se perder

Baratos, usam dados que já existem, e são o que separa um app usável de um app
que a pessoa abandona no segundo mês.

### 1.1 Feriados nacionais no cálculo de dia útil — **P** — ✅ FEITO (28/12)
`diautil.ts` só conhece sábado e domingo. No Brasil o dinheiro também não se
move em 1/1, Carnaval, Sexta-feira Santa, Tiradentes, 1/5, Corpus Christi, 7/9,
12/10, 2/11, 15/11, 20/11 e 25/12 — e Carnaval e Corpus Christi são móveis
(dependem da Páscoa, que se calcula). Hoje o app diz que um boleto que vence na
terça de Carnaval sai naquele dia. Não sai.

Função pura, testável, sem rede. É a correção de maior valor por linha do plano.

### 1.2 Reserva de emergência — **P** — ✅ FEITO (28/12)
O conceito mais importante para iniciante, e o app já tem os dois números:
custo fixo mensal (em `analise.ts`) e caixa disponível (em `caixa.ts`). Falta
dividir um pelo outro e dizer:

> **Sua reserva cobre 2,3 meses.** O recomendado para quem é CLT é de 6 meses
> (R$ 23.400). Faltam R$ 14.200.

Com ajuste do alvo por perfil: CLT 6 meses, autônomo 12, servidor 3.

### 1.3 Limites por categoria — **M**
Hoje existe um teto global ("quanto ainda posso gastar"). Falta o teto por
categoria — o envelope, que é a função mais usada de todo app de finanças.
"Mercado: R$ 1.200/mês. Você já gastou R$ 980 e faltam 11 dias."

Requer um campo novo em `Category` e uma tela de ajuste. O resto é soma.

### 1.4 "O que precisa de você hoje" — **M**
Uma lista curta no alto do Painel: fatura que fecha nos próximos 3 dias, boleto
que vence hoje ou está atrasado, lançamento previsto que já passou da data e
não foi confirmado. O app tem tudo isso e não chama atenção para nada.

### 1.5 13º salário e férias — **M**
A renda do brasileiro não é de doze parcelas iguais. O 13º vem em duas (até
30/11 e até 20/12) e as férias vêm com 1/3 a mais. Hoje isso é lançamento
manual todo ano, e a projeção de dezembro fica errada para baixo.

Proposta: uma frequência nova de regra recorrente — "anual, em duas parcelas" —
e um atalho no cadastro de salário que oferece criar o 13º junto.

---

## ONDA 2 — O balanço patrimonial

Aqui o app deixa de ser uma planilha boa e vira um sistema financeiro.

### 2.1 Dívidas como objeto de primeira classe — **G**
Hoje um financiamento é uma regra recorrente: o app sabe que saem R$ 1.850 todo
dia 10 e **não sabe** que ainda faltam R$ 112.000, que a taxa é 1,2% ao mês, nem
que 62% da parcela de hoje é juro.

Uma dívida precisa de: saldo devedor, taxa, sistema (SAC ou Price), parcelas
pagas e a pagar. Com isso o app passa a responder:

- Quanto de cada parcela é juro e quanto é amortização
- Quanto você economiza amortizando R$ 5.000 hoje (e quantas parcelas caem)
- Qual das suas dívidas quitar primeiro (**sempre a de maior taxa**, e o app
  pode provar com número em vez de conselho)
- Quanto o cartão rotativo está custando — no Brasil, perto de 400% ao ano

Cobre também: empréstimo, consignado, cheque especial, parcelamento de fatura e
consórcio (que não é investimento, é dívida com sorteio).

### 2.2 Bens e patrimônio líquido — **M**
Imóvel, veículo e outros bens não são conta. Sem eles não há patrimônio
líquido, que é **ativos − dívidas** e é o número que diz se o ano foi bom.

O gráfico que falta é um só: patrimônio líquido mês a mês. É ele que mostra
alguém fechando todo mês no azul e empobrecendo porque o carro desvaloriza 15%
ao ano enquanto o financiamento cobra 22%.

Com depreciação opcional para veículo (tabela simples, não FIPE em tempo real).

### 2.3 Metas e objetivos — **M**
"Juntar R$ 20.000 para a entrada do apartamento até dez/2027." O app diz quanto
guardar por mês, quanto já tem, e — a parte boa — **projeta a data de chegada
no ritmo atual**, que costuma ser bem diferente da desejada.

Sem isso, "sobrou R$ 800 este mês" não vira decisão nenhuma.

---

## ONDA 3 — A aba de investimentos que você usaria

### 3.1 Rentabilidade e comparação com o CDI — **M**
O número que falta. Com aportes em datas diferentes a conta certa é a
**rentabilidade ponderada pelo tempo**, não "rendimento ÷ aportado".

> Sua carteira rendeu **11,2% ao ano**. O CDI no mesmo período foi **10,4%**.
> Você está **0,8 ponto acima** — R$ 340 a mais do que a poupança teria dado.

A série do CDI e da Selic vem da API pública do Banco Central (sem chave), com
uma tabela embutida como reserva para funcionar offline. O app já tem um
caminho para chamada externa opcional (a chave de IA), então o desenho existe.

### 3.2 Classe, liquidez e vencimento — **M**
Renda fixa, renda variável, fundo imobiliário, previdência. Liquidez (D+0,
D+30, só no vencimento) e data de vencimento. Com isso o app avisa:

> R$ 18.000 da sua reserva de emergência estão num CDB que só vence em 2029.
> Reserva precisa de liquidez diária.

Esse é o erro mais comum de quem está começando a investir, e é detectável.

### 3.3 Imposto de renda sobre o investimento — **M**
A tabela regressiva (22,5% até 180 dias, caindo a 15% após 720) e o come-cotas
de maio e novembro. O app mostra rendimento bruto; o que importa é o líquido.
Resgatar no dia 179 em vez do 181 custa dinheiro, e o app pode avisar.

---

## ONDA 4 — A camada de analista sênior

### 4.1 Inflação: o real contra o nominal — **M**
A análise já avisa "o custo fixo está subindo". Falta separar o que é inflação
do que é escolha:

> Seu custo fixo subiu **8,1%** em doze meses. O IPCA foi **4,5%**. **3,6% é
> decisão sua**, não o mundo ficando mais caro.

E o salário: aumento de 5% com IPCA de 4,5% é aumento de 0,5%. Dizer isso é o
tipo de coisa que separa um relatório de um extrato. Mesma fonte da 3.1.

### 4.2 Projeção de doze meses e a sazonalidade de janeiro — **M**
O gráfico mostra o período aberto. Falta a projeção rolante de doze meses, que
é o fluxo de caixa projetado da empresa aplicado à casa: quando as parcelas
acabam, quando chega o IPVA, o IPTU, o seguro, o material escolar.

Janeiro é o mês que quebra o brasileiro, e dá para avisar em **outubro**:

> Janeiro já tem R$ 4.200 comprometidos — IPVA, IPTU e seguro. Sua média de
> saídas é R$ 3.100. **Faltam R$ 1.100**, e você tem três meses para separar.

### 4.3 Calculadora de decisão — **M**
Duas contas que todo brasileiro faz errado:

**Parcelar sem juros ou pagar à vista com desconto?** Com o CDI a 10,4%, 10x de
R$ 500 sem juros valem hoje R$ 4.775. Se o desconto à vista for maior que
4,5%, pagar à vista ganha; se for menor, parcelar ganha — e o dinheiro fica
rendendo. É valor presente líquido, e quase ninguém faz.

**Antecipar parcela ou investir?** Se a dívida cobra mais que o investimento
rende líquido de IR, amortizar é o melhor investimento disponível — com risco
zero e retorno garantido igual à taxa da dívida.

### 4.4 Taxa de poupança e independência financeira — **P**
Quanto da renda sobra, em percentual, mês a mês. É o indicador que melhor
prevê o futuro de alguém, mais do que o salário. E, no ritmo atual, em quantos
anos o patrimônio rende o custo de vida.

---

## ONDA 5 — Casal e fechamento

### 5.1 Quem é quem — **M**
Vocês são dois e o app trata as contas como de uma pessoa só. Falta: de quem é
cada conta, quem gastou, quanto cada um contribui para as despesas comuns, e o
acerto do mês. Hoje isso só aparece indiretamente, pelo nome da conta.

### 5.2 Fechamento mensal e anual exportável — **M**
Um PDF de uma página por mês e um resumo do ano. O do ano serve direto para a
declaração do IR: quanto entrou, quanto saiu por categoria, quanto foi para
investimento, saldo em 31/12 de cada conta — que é exatamente o que a
declaração pede.

### 5.3 Perfil no primeiro uso — **P**
Três perguntas no começo (CLT ou autônomo, tem dívida, já investe) que ajustam
o alvo da reserva, o que aparece no Painel e o que o tutorial mostra primeiro.
O iniciante não deveria ver a aba de investimentos antes de ter reserva.

---

## O que eu NÃO recomendo fazer

Um plano sem recusas não é um plano.

- **Integração com Open Finance.** Exige servidor, autorização do Banco Central
  e manutenção constante. A importação de extrato já resolve 90% com 1% do
  custo.
- **Cotação de ações em tempo real.** Outro produto. Quem precisa disso usa
  corretora, e o preço de fechamento do mês basta para patrimônio.
- **Multimoeda.** Só vale se houver renda ou gasto recorrente em outra moeda.
- **Categorização automática por IA.** A memória de nomes que já existe acerta
  mais, roda offline e de graça, e é explicável.
- **Rede social, cupons, cashback.** Desvia o app do que ele faz bem.

---

## Ordem sugerida

| Ordem | Itens | Por quê |
| --- | --- | --- |
| 1º | 1.1, 1.2, 1.4 | Baratos, corrigem erro factual e falta grave |
| 2º | 1.3, 1.5 | O que falta para o dia a dia fechar |
| 3º | 2.1, 2.2 | O balanço — a maior lacuna conceitual |
| 4º | 3.1, 3.2 | A aba que você não usa passa a ter resposta |
| 5º | 4.1, 4.2 | A camada que distingue este app dos outros |
| 6º | 2.3, 4.3, 4.4 | Decisão e motivação |
| 7º | 5.1, 5.2, 5.3 | Casal, fechamento e primeiro uso |

**Se for para escolher três e mais nada:** feriados (1.1), reserva de
emergência (1.2) e dívidas (2.1). O primeiro corrige um erro de fato; o segundo
é o conceito que falta para o iniciante; o terceiro é a metade do balanço que
nunca existiu.
