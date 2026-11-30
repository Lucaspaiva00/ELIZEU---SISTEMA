(() => {
    const formulario = document.getElementById("formAssistenteFinanceiro");
    const campo = document.getElementById("perguntaFinanceira");
    const chat = document.getElementById("chatFinanceiro");
    const historico = document.getElementById("historicoFinanceiro");
    const abrir = document.getElementById("abrirAssistenteFinanceiro");
    const simularEconomia = document.getElementById("simularEconomiaFinanceira");
    let contexto;
    let aguardandoVenda = false;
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

    function analisar(escopo, resumo, dados, melhoria) {
        contexto = { escopo, resumo, dados };
        simularEconomia.hidden = Math.max(dados.custoItens, dados.custoInterno) <= 0;
        return resumo + (melhoria ? sugerirMelhorias(dados) : "");
    }

    function simular(texto) {
        if (!contexto) return "Primeiro analise o mês ou uma venda. Depois, pergunte “E se eu reduzir 10%?”.";

        const { escopo, dados } = contexto;
        const percentual = texto.match(/(\d+(?:[,.]\d+)?)\s*%/);
        const preco = texto.match(/\bcobr\w*\s+(?:r\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?)\s+a mais\b/);
        let novaReceita = Number(dados.receita);
        let ganho;
        let descricao;

        if (preco && escopo.tipo === "venda") {
            ganho = Number(preco[1].replace(/\./g, "").replace(",", "."));
            if (ganho <= 0 || !Number.isFinite(ganho)) return "Informe um aumento de preço maior que zero.";
            novaReceita += ganho;
            descricao = "Aumento no preço de " + moeda(ganho);
        } else if (percentual && !/\b(?:preco|cobr\w*|desconto|receita|aument\w*)\b/.test(texto)) {
            const taxa = Number(percentual[1].replace(",", "."));
            if (taxa <= 0 || taxa > 100 || /-\s*\d/.test(texto)) return "Informe um percentual maior que 0% e de até 100%.";
            const itens = Number(dados.custoItens);
            const internos = Number(dados.custoInterno);
            const usaItens = /\b(?:materiais|material|itens|produtos)\b/.test(texto)
                || (!/\b(?:internos?|deslocamento|horas)\b/.test(texto) && itens >= internos);
            const custo = usaItens ? itens : internos;
            if (custo <= 0) return "Esse grupo de custos está zerado no ERP. Confira o cadastro para estimar a economia.";
            ganho = custo * taxa / 100;
            descricao = "Redução de " + taxa.toLocaleString("pt-BR") + "% no custo " + (usaItens ? "dos itens" : "interno");
        } else {
            return "Para simular custos, escreva “E se eu reduzir 10%?”. Para simular o preço de uma venda, escreva “E se eu cobrar R$ 100 a mais?”.";
        }

        const lucro = Number(dados.lucroEstimado) + ganho;
        const margem = novaReceita > 0 ? "\nMargem estimada: "
            + (100 * lucro / novaReceita).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%." : "";
        return "Simulação · " + escopo.nome + "\n" + descricao + ".\nAumento no lucro estimado: "
            + moeda(ganho) + ".\nNovo lucro estimado: " + moeda(lucro) + "." + margem
            + "\nDemais valores mantidos conforme o ERP.";
    }

    async function responder(pergunta) {
        const texto = pergunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\blurro\b/g, "lucro");
        if (/\b(?:simul\w*|e se)\b/.test(texto) || /^(?:reduz\w*\s+)?\d+(?:[,.]\d+)?\s*%\??$/.test(texto)) {
            return simular(texto);
        }
        const melhoria = /\b(?:melhor\w*|aument\w*|otimiz\w*|reduz\w*|dicas?|sugest\w*)\b/.test(texto);
        if (!melhoria && !aguardandoVenda && !/\b(?:lucr\w*|rentabilidade|analis\w*)\b/.test(texto)) return exemplos;

        if (/\bvenda\b/.test(texto) || (aguardandoVenda && /^#?\d+$/.test(texto))) {
            const numeroVenda = texto.match(/\bvenda\s*(?:n[°ºo.]\s*)?#?\s*(\d+)\b/);
            const numero = Number(numeroVenda?.[1] || (aguardandoVenda && /^#?\d+$/.test(texto) && texto.replace(/^#/, "")));
            if (!Number.isSafeInteger(numero) || numero <= 0) {
                aguardandoVenda = true;
                return "Qual é o número da venda? Digite, por exemplo, “Quanto lucrei na venda #5?”.";
            }

            aguardandoVenda = false;
            contexto = undefined;
            simularEconomia.hidden = true;
            // O número mostrado ao usuário é distinto do ID usado pela API.
            const { vendas } = await consultar("/vendas");
            const venda = vendas.find(item => Number(item.numero) === numero);
            const referencia = `#${String(numero).padStart(5, "0")}`;
            if (!venda) return `Venda ${referencia} não encontrada.`;
            if (venda.status === "CANCELADA") return `A venda ${referencia} está cancelada.`;

            const realizado = venda.rentabilidadeRealizada;
            const resumo = `Venda ${referencia} — lucro realizado: ${moeda(realizado.lucroRealizado)}.\n`
                + `Lucro estimado: ${moeda(venda.lucroEstimado)}.`;
            return analisar({ tipo: "venda", nome: "Venda " + referencia }, resumo, {
                receita: Number(venda.total),
                recebido: realizado.valorRecebido,
                custoItens: venda.custoItensTotal,
                custoInterno: venda.custoInternoTotal,
                lucroEstimado: venda.lucroEstimado,
                acompanharRecebimentos: venda.status === "FATURADA"
            }, melhoria);
        }

        const mesAtual = /\b(?:(?:este|esse|neste|nesse|deste|desse)\s+mes|mes\s+atual)\b/.test(texto);
        if (!mesAtual) {
            return melhoria && contexto && !/\b(?:mes|ano|semana|hoje|ontem|periodo)\b/.test(texto)
                ? contexto.resumo + sugerirMelhorias(contexto.dados) : exemplos;
        }
        aguardandoVenda = false;
        contexto = undefined;
        simularEconomia.hidden = true;

        const { dashboard } = await consultar("/dashboard/financeiro?periodo=MENSAL");
        const { gerencial, periodo } = dashboard;
        const mes = periodo.dataInicio.slice(0, 7).split("-").reverse().join("/");
        const resumo = `${mes} — lucro realizado das vendas do mês: ${moeda(gerencial.lucroRealizado)}.\n`
            + `Lucro estimado das vendas: ${moeda(gerencial.lucroEstimado)}.\n`
            + "O saldo após as despesas fixas fica na aba Despesas fixas.";
        return analisar({ tipo: "mes", nome: mes }, resumo, {
            receita: gerencial.faturamento,
            recebido: gerencial.valorRecebido,
            custoItens: gerencial.custoItens,
            custoInterno: gerencial.custosInternosEstimados,
            lucroEstimado: gerencial.lucroEstimado,
            acompanharRecebimentos: true
        }, melhoria);
    }

    function acrescentarMensagem(texto, usuario = false) {
        const mensagem = document.createElement("p");
        mensagem.className = "chat-financeiro-mensagem" + (usuario ? " chat-financeiro-mensagem-usuario" : "");
        mensagem.textContent = texto;
        historico.append(mensagem);
        historico.scrollTop = historico.scrollHeight;
        return mensagem;
    }

    function acrescentarFonte(mensagem, escopo) {
        const fonte = document.createElement("a");
        if (escopo.tipo === "venda") {
            fonte.href = "vendas.html";
            fonte.textContent = "Fonte: Vendas / Faturamento · " + escopo.nome;
        } else {
            fonte.href = "#aba-rentabilidade";
            fonte.textContent = "Fonte: Dashboard → Rentabilidade";
            fonte.addEventListener("click", evento => {
                evento.preventDefault();
                chat.close();
                const aba = document.getElementById("aba-rentabilidade");
                document.getElementById("filtroPeriodo").value = "MENSAL";
                document.getElementById("filtroPeriodo").dispatchEvent(new Event("change"));
                aba.click();
                aba.focus();
            });
        }
        mensagem.append(fonte);
    }

    async function enviar(pergunta) {
        if (!pergunta.trim() || botao.disabled) return;
        acrescentarMensagem(pergunta, true);
        campo.value = "";
        botao.disabled = true;
        const resposta = acrescentarMensagem("Consultando o ERP…");
        try {
            const contextoAnterior = contexto;
            resposta.textContent = await responder(pergunta);
            if (contexto && contexto !== contextoAnterior) acrescentarFonte(resposta, contexto.escopo);
        } catch (erro) {
            resposta.textContent = erro.message || "Não foi possível consultar o ERP.";
        } finally {
            botao.disabled = false;
            historico.scrollTop = historico.scrollHeight;
        }
    }

    abrir.addEventListener("click", () => {
        chat.showModal();
        campo.focus();
    });
    document.getElementById("fecharChatFinanceiro").addEventListener("click", () => chat.close());
    document.getElementById("analisarVendaFinanceira").addEventListener("click", () => {
        enviar("Quero analisar uma venda.");
        campo.focus();
    });
    simularEconomia.addEventListener("click", () => enviar("E se eu reduzir 5%?"));
    chat.querySelector("[data-pergunta-financeira]").addEventListener("click", evento =>
        enviar(evento.currentTarget.dataset.perguntaFinanceira));
    formulario.addEventListener("submit", evento => {
        evento.preventDefault();
        enviar(campo.value);
    });
})();
