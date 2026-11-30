(() => {
    const formulario = document.getElementById("formAssistenteFinanceiro");
    const campo = document.getElementById("perguntaFinanceira");
    const resposta = document.getElementById("respostaFinanceira");
    const botao = formulario.querySelector("button[type=submit]");
    const exemplos = 'Experimente “Quanto lucrei este mês?” ou “Qual foi o lucro da venda #5?”.';

    async function consultar(url) {
        const resultado = await get(url);
        if (!resultado?.sucesso) {
            throw new Error(resultado?.mensagem || "Não foi possível consultar os dados financeiros.");
        }
        return resultado;
    }

    async function responder(pergunta) {
        const texto = pergunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
        if (!/\b(?:lucr\w*|rentabilidade)\b/.test(texto)) return exemplos;

        if (/\bvenda\b/.test(texto)) {
            const numeroVenda = texto.match(/\bvenda\s*(?:n[°ºo.]\s*)?#?\s*(\d+)\b/);
            const numero = Number(numeroVenda?.[1]);
            if (!Number.isSafeInteger(numero) || numero <= 0) {
                return "Qual é o número da venda? Digite, por exemplo, “Quanto lucrei na venda #5?”.";
            }

            // O número mostrado ao usuário é distinto do ID usado pela API.
            const { vendas } = await consultar("/vendas");
            const venda = vendas.find(item => Number(item.numero) === numero);
            const referencia = `#${String(numero).padStart(5, "0")}`;
            if (!venda) return `Venda ${referencia} não encontrada.`;
            if (venda.status === "CANCELADA") return `A venda ${referencia} está cancelada.`;

            return `Venda ${referencia} — lucro realizado: ${moeda(venda.rentabilidadeRealizada.lucroRealizado)}.\n`
                + `Lucro estimado: ${moeda(venda.lucroEstimado)}.`;
        }

        const mesAtual = /\b(?:(?:este|esse|neste|nesse|deste|desse)\s+mes|mes\s+atual)\b/.test(texto);
        if (!mesAtual) return exemplos;

        const { dashboard } = await consultar("/dashboard/financeiro?periodo=MENSAL");
        const { gerencial, periodo } = dashboard;
        const mes = periodo.dataInicio.slice(0, 7).split("-").reverse().join("/");
        return `${mes} — lucro realizado das vendas do mês: ${moeda(gerencial.lucroRealizado)}.\n`
            + `Lucro estimado das vendas: ${moeda(gerencial.lucroEstimado)}.\n`
            + "O saldo após as despesas fixas fica na aba Despesas fixas.";
    }

    formulario.addEventListener("submit", async evento => {
        evento.preventDefault();
        if (botao.disabled) return;
        botao.disabled = true;
        resposta.textContent = "Consultando o ERP…";
        try {
            resposta.textContent = await responder(campo.value);
        } catch (erro) {
            resposta.textContent = erro.message;
        } finally {
            botao.disabled = false;
        }
    });
})();
