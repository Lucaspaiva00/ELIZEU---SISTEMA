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

    function sugerirMelhorias({ receita, recebido, custoItens, custoInterno, lucroEstimado, acompanharRecebimentos }) {
        const sugestoes = [];
        const itens = Number(custoItens);
        const internos = Number(custoInterno);
        const maiorCusto = Math.max(itens, internos);

        if (maiorCusto > 0) {
            const economia = moeda(maiorCusto * 0.05);
            sugestoes.push(itens >= internos
                ? `Revise o custo dos itens (${moeda(itens)}). Compare preços de fornecedores e perdas de material. Uma redução de 5% nesse custo acrescentaria cerca de ${economia} ao lucro estimado, mantendo as demais condições.`
                : `Revise os custos internos (${moeda(internos)}). Confira os lançamentos que mais pesam e reavalie horas e deslocamentos onde se aplicarem. Uma redução de 5% nesse custo acrescentaria cerca de ${economia} ao lucro estimado, mantendo as demais condições.`);
        } else if (receita > 0) {
            sugestoes.push("Confira o cadastro de custos. Sem custos registrados, a margem pode estar superestimada.");
        }

        if (receita > 0 && lucroEstimado <= 0) {
            sugestoes.push("Revise o preço e os descontos nas próximas propostas. O valor vendido precisa cobrir os custos cadastrados e a margem desejada.");
        }

        if (acompanharRecebimentos && receita - recebido >= 0.01) {
            sugestoes.push(`O faturamento supera o valor recebido em ${moeda(receita - recebido)}. Confira as parcelas, os vencimentos e os pagamentos ainda não baixados para melhorar o resultado realizado.`);
        }

        return sugestoes.length
            ? "\n\nPontos para melhorar\n• " + sugestoes.join("\n• ")
            : "\n\nOs dados disponíveis ainda são insuficientes para indicar um ajuste de preço ou custo.";
    }

    async function responder(pergunta) {
        const texto = pergunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\blurro\b/g, "lucro");
        const melhoria = /\b(?:melhor\w*|aument\w*|otimiz\w*|reduz\w*|dicas?|sugest\w*)\b/.test(texto);
        if (!melhoria && !/\b(?:lucr\w*|rentabilidade)\b/.test(texto)) return exemplos;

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

            const realizado = venda.rentabilidadeRealizada;
            const resumo = `Venda ${referencia} — lucro realizado: ${moeda(realizado.lucroRealizado)}.\n`
                + `Lucro estimado: ${moeda(venda.lucroEstimado)}.`;
            return melhoria ? resumo + sugerirMelhorias({
                receita: Number(venda.total),
                recebido: realizado.valorRecebido,
                custoItens: venda.custoItensTotal,
                custoInterno: venda.custoInternoTotal,
                lucroEstimado: venda.lucroEstimado,
                acompanharRecebimentos: venda.status === "FATURADA"
            }) : resumo;
        }

        const mesAtual = /\b(?:(?:este|esse|neste|nesse|deste|desse)\s+mes|mes\s+atual)\b/.test(texto);
        if (!mesAtual) return exemplos;

        const { dashboard } = await consultar("/dashboard/financeiro?periodo=MENSAL");
        const { gerencial, periodo } = dashboard;
        const mes = periodo.dataInicio.slice(0, 7).split("-").reverse().join("/");
        const resumo = `${mes} — lucro realizado das vendas do mês: ${moeda(gerencial.lucroRealizado)}.\n`
            + `Lucro estimado das vendas: ${moeda(gerencial.lucroEstimado)}.\n`
            + "O saldo após as despesas fixas fica na aba Despesas fixas.";
        return melhoria ? resumo + sugerirMelhorias({
            receita: gerencial.faturamento,
            recebido: gerencial.valorRecebido,
            custoItens: gerencial.custoItens,
            custoInterno: gerencial.custosInternosEstimados,
            lucroEstimado: gerencial.lucroEstimado,
            acompanharRecebimentos: true
        }) : resumo;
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
