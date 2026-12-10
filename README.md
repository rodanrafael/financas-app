# financas-app

Site do controle financeiro. Este repositório tem só o código: nenhum dado financeiro fica aqui.
Os dados ficam no repositório privado `financas-dados`, e o site lê e grava lá pela API do GitHub,
usando um token que fica salvo apenas no navegador de quem usa.

## Como usar

1. Abra o site (GitHub Pages deste repositório).
2. Em **Configurar**, informe o dono (`rodanrafael`), o repositório de dados (`financas-dados`) e um token:
   - GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
   - Repository access: **Only select repositories** → `financas-dados`
   - Permissions → Repository permissions → **Contents: Read and write**
3. Pronto. Cada vez que você clica em **Salvar no GitHub**, o mês alterado vira um commit no repositório de dados,
   então todo o histórico fica guardado e qualquer mudança pode ser desfeita.

Use o token só em computador seu. Para tirar o acesso de um navegador, clique em **Remover token deste navegador**
ou apague o token no GitHub.

## Arquivos

- `index.html` – estrutura da página
- `style.css` – visual
- `app.js` – toda a lógica: leitura/gravação no GitHub, cálculos, telas e exportação para Excel

Não há etapa de build: é HTML, CSS e JavaScript puros. A única biblioteca externa é a SheetJS (exportar Excel), carregada do cdnjs.

## Regras de cálculo (iguais às da planilha)

- **Minha parte** de um item de fatura: `RAFAEL` = valor inteiro; `DIVIDIDO` = metade; `BIA`, `ELDER`, `HELYS` = 0.
- **Bia me deve** = itens `BIA` + metade dos `DIVIDIDO` + o que ela tem a pagar em **A receber**. Elder/Helys = itens deles.
- **Compras novas** (limites) = minha parte de itens com data da compra a partir de 01/12/2026, exceto `ASSINATURA`.
- **Espaço p/ compras novas (PF + Bradesco)** = limite único do mês (`tetos.cartoes`, 500) − sua parte nas compras novas do Nubank PF e do Bradesco juntos (nunca negativo). Compras dentro do limite não mudam a sobra do mês: só ocupam o espaço já reservado.
- **Débito pessoal** considerado = o maior entre o teto do mês e o gasto lançado.
- **Sobra do mês** = entradas + a receber − contas PJ − contas PF − faturas (minha parte) − espaço Bradesco − débito − guardar.
- **Saldo final** = saldo inicial + sobra. O saldo inicial de cada mês é o final do anterior, a não ser que esteja preenchido.
- **Reserva** = reserva do mês anterior + guardar.

## Tipo e parcelas

Na coluna **Tipo** diga se é Compra ou Assinatura. Na coluna **Parcelas** escolha em quantas vezes foi a compra (À vista, 2x … 24x) e, ao lado, qual parcela cai naquele mês.
O site cria, ajusta ou apaga as outras parcelas nos meses seguintes que já existem. Mudar data, descrição, valor, quem ou tipo
de uma parcela muda a compra inteira, e o ✕ apaga a compra em todos os meses.
Assinaturas também ficam ligadas entre os meses: mudar o valor, a descrição ou o Quem de uma assinatura muda aquele mês e
todos os seguintes (os meses anteriores ficam como foram cobrados). Marcar uma linha como Assinatura copia ela para os meses
seguintes; o ✕ numa assinatura cancela ela daquele mês em diante; trocar uma assinatura para Compra tira ela dos meses seguintes.
Abreviações conhecidas viram o nome completo ao salvar (ex.: AT PRES → ATACADO DOS PRESENTES).

## Ordenar as faturas

Clique no título de uma coluna da fatura para ordenar por ela: 1º clique crescente (na data, mais antigo primeiro), 2º clique decrescente (mais recente primeiro), 3º clique volta à ordem original. A ordem escolhida vale para todos os meses daquele cartão e fica lembrada neste navegador. Linhas sem data ficam sempre no fim.

## Acertos

O quadro **Acertos** separa quanto cada pessoa deve por fatura (Nubank PF, Nubank PJ, Bradesco) e mostra também as linhas de
**A receber**, cada uma com sua marcação de pago.

## Contas do mês

Além das contas lançadas, a tabela mostra automaticamente uma linha por cartão com a **sua parte** da fatura do mês
(calculada a partir das faturas). Essas linhas não podem ser editadas nem apagadas: só o dia e a marcação de pago, que ficam
salvos em `faturas_pagas`. No fim da tabela aparecem o total do mês (contas + suas faturas) e quanto ainda falta pagar.
Essas linhas não são somadas de novo no cálculo: a sobra do mês já desconta as faturas uma única vez.

## A receber (fora das faturas)

Seção de cada mês para valores que alguém te paga na conta e que não vêm de fatura, como a parte da Bia (40%) no empréstimo
Nubank. Entram no saldo do mês e no quadro de acertos. Ao criar o próximo mês, linhas com parcela (ex.: 3/10) seguem para o
mês seguinte com a parcela avançada.

## Empréstimo Nubank

10.000 em 10 × 1.220,07 (dia 11). Rafael 60% (732,03), Bia 40% (488,03). A parcela inteira sai da conta PF e a Bia repassa
a parte dela na conta PF (linha em **A receber**). Em dez/2026 o Rafael antecipou sozinho as parcelas 8, 9 e 10; a última
parcela a pagar passa a ser a 7/10 (jun/2027) e a Bia continua pagando a parte dela dessas três parcelas para o Rafael
em jul, ago e set/2027.

## Criar o próximo mês

No Painel, **Criar próximo mês** copia do último mês: salário, contas (avançando a parcela, ex.: 3/10 → 4/10, e
retirando as que terminaram), assinaturas e as próximas parcelas das faturas. Confira e salve.
