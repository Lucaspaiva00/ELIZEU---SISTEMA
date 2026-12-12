const prisma = require("../config/prisma");

const interpretacoes = new Set([
    "LUCRO_MES", "SALDO_APOS_FIXAS", "COBERTURA_FIXAS", "LUCRO_VENDA", "MELHORAR_MES", "MELHORAR_VENDA", "SOLICITACAO"
]);

function chavePergunta(pergunta) {
    return pergunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/\bvenda\s*#?\s*\d+\b/g, "venda numero")
        .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function prepararRegra(entrada) {
    const pergunta = typeof entrada?.pergunta === "string" ? entrada.pergunta.trim() : "";
    const observacao = typeof entrada?.observacao === "string" ? entrada.observacao.trim() : "";
    const chave = chavePergunta(pergunta);
    if (!chave || pergunta.length > 180 || !interpretacoes.has(entrada?.interpretacao)
        || observacao.length > 500 || (entrada.interpretacao === "SOLICITACAO" && !observacao)) {
        throw Object.assign(new Error("Informe uma pergunta e uma interpretação válida. Para solicitar outro cálculo, descreva o resultado esperado."), { status: 400 });
    }
    return {
        chave, pergunta, interpretacao: entrada.interpretacao,
        observacao: entrada.interpretacao === "SOLICITACAO" ? observacao : null
    };
}

function listar(empresaId) {
    return prisma.regraAssistenteFinanceiro.findMany({
        where: { empresaId },
        select: { chave: true, pergunta: true, interpretacao: true, observacao: true },
        orderBy: { pergunta: "asc" }
    });
}

async function salvar(empresaId, entrada) {
    const regra = prepararRegra(entrada);
    const { chave, ...dados } = regra;
    return prisma.regraAssistenteFinanceiro.upsert({
        where: { empresaId_chave: { empresaId, chave } },
        create: { empresaId, ...regra },
        update: dados,
        select: { chave: true, pergunta: true, interpretacao: true, observacao: true }
    });
}

function excluir(empresaId, chave) {
    return prisma.regraAssistenteFinanceiro.deleteMany({ where: { empresaId, chave } });
}

module.exports = { listar, salvar, excluir, prepararRegra };
