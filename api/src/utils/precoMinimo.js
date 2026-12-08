const { Prisma } = require("@prisma/client");

const Decimal = Prisma.Decimal;

function validarPrecosMinimos(linhas, descontoGeral = 0) {
    const desconto = new Decimal(descontoGeral);
    const subtotal = linhas.reduce((soma, { item }) => soma.plus(item.total), new Decimal(0));
    if (desconto.gt(subtotal)) throw new Error("O desconto do orçamento excede o subtotal.");

    for (const { item, produto } of linhas) {
        const custo = new Decimal(produto?.custoComposicao || 0);
        if (!custo.gt(0)) continue;

        const acrescimo = new Decimal(produto.margemLucroPadrao || 0);
        const minimoUnitario = custo.times(acrescimo.div(100).plus(1)).toDecimalPlaces(2);
        const minimo = minimoUnitario.times(item.quantidade).toDecimalPlaces(2);
        const total = new Decimal(item.total).toDecimalPlaces(2);
        // O desconto geral é avaliado proporcionalmente ao valor de cada linha.
        const rateio = subtotal.gt(0) ? desconto.times(total).div(subtotal).toDecimalPlaces(2) : new Decimal(0);
        if (total.minus(rateio).lt(minimo)) {
            throw new Error(`O preço de “${item.descricao || produto.nome}” após desconto deve respeitar o mínimo de R$ ${minimoUnitario.toFixed(2).replace(".", ",")} por unidade.`);
        }
    }
}

module.exports = { validarPrecosMinimos };
