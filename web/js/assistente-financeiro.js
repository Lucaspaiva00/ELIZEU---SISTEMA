(() => {
    const formulario = document.getElementById("formAssistenteFinanceiro");
    const campo = document.getElementById("perguntaFinanceira");
    const chat = document.getElementById("chatFinanceiro");
    const historico = document.getElementById("historicoFinanceiro");
    const abrir = document.getElementById("abrirAssistenteFinanceiro");
    const simularEconomia = document.getElementById("simularEconomiaFinanceira");
    const ensino = document.getElementById("ensinoFinanceiro");
    const formEnsino = document.getElementById("formEnsinoFinanceiro");
    const perguntaEnsino = document.getElementById("perguntaEnsinoFinanceiro");
    const interpretacao = document.getElementById("interpretacaoFinanceira");
    const explicacao = document.getElementById("explicacaoFinanceira");
    const previa = document.getElementById("previaEnsinoFinanceiro");
    const salvarEnsino = document.getElementById("salvarEnsinoFinanceiro");
    const verPrevia = document.getElementById("verPreviaFinanceira");
    const gerenciar = document.getElementById("ensinarAssistenteFinanceiro");
    const regras = new Map();
    const rotaRegras = "/dashboard/assistente/regras";
    const podeEnsinar = () => window.temPermissao?.("dashboard.financeiro") && window.temPermissao?.("financeiro.configurar");
    let carregamentoRegras;
    let previaConfirmada;
    let versaoEnsino = 0;
    let contexto;
    let interpretacaoAguardandoVenda;
    let esclarecendoLucroMensal = false;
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

    function analisar(escopo, resumo, dados, melhoria, registrar = true) {
        if (registrar) {
            contexto = { escopo, resumo, dados };
            simularEconomia.hidden = Math.max(dados.custoItens, dados.custoInterno) <= 0;
        }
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

    function normalizar(pergunta) {
        return pergunta.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    }

    function chavePergunta(pergunta) {
        return normalizar(pergunta).replace(/\bvenda\s*#?\s*\d+\b/g, "venda numero")
            .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    }

    function numeroDaVenda(texto) {
        const numero = texto.match(/\bvenda\s*(?:n[°ºo.]\s*)?#?\s*(\d+)\b/)?.[1]
            || texto.match(/#(\d+)\b/)?.[1] || texto.match(/^\s*(\d+)\s*$/)?.[1];
        const valor = Number(numero);
        return Number.isSafeInteger(valor) && valor > 0 ? valor : undefined;
    }

    async function consultarVenda(numero, melhoria, registrar) {
        const { vendas } = await consultar("/vendas");
        const venda = vendas.find(item => Number(item.numero) === numero);
        const referencia = `#${String(numero).padStart(5, "0")}`;
        if (!venda) throw new Error(`Venda ${referencia} não encontrada.`);
        if (venda.status === "CANCELADA") throw new Error(`A venda ${referencia} está cancelada.`);

        const realizado = venda.rentabilidadeRealizada;
        const resumo = `Venda ${referencia} — lucro realizado: ${moeda(realizado.lucroRealizado)}.\n`
            + `Recebido (${moeda(realizado.valorRecebido)}) menos custo dos itens reconhecido (${moeda(realizado.custoItensReconhecido)}) e custos internos pagos (${moeda(realizado.custosInternosPagos)}).\n`
            + `Lucro estimado: ${moeda(venda.lucroEstimado)}.`;
        return analisar({ tipo: "venda", nome: "Venda " + referencia, numero }, resumo, {
            receita: Number(venda.total),
            recebido: realizado.valorRecebido,
            custoItens: venda.custoItensTotal,
            custoInterno: venda.custoInternoTotal,
            lucroEstimado: venda.lucroEstimado,
            acompanharRecebimentos: venda.status === "FATURADA"
        }, melhoria, registrar);
    }

    async function calcular(acao, pergunta, registrar = true) {
        if (acao === "LUCRO_VENDA" || acao === "MELHORAR_VENDA") {
            const numero = numeroDaVenda(normalizar(pergunta)) || contexto?.escopo.numero;
            if (!numero) {
                if (!registrar) throw new Error("Inclua um número de venda na pergunta para conferir a prévia.");
                aguardandoVenda = true;
                interpretacaoAguardandoVenda = acao;
                return "Qual é o número da venda? Digite, por exemplo, “#5”.";
            }
            if (registrar) {
                aguardandoVenda = false;
                contexto = undefined;
                simularEconomia.hidden = true;
            }
            return consultarVenda(numero, acao === "MELHORAR_VENDA", registrar);
        }
        if (registrar) {
            aguardandoVenda = false;
            contexto = undefined;
            simularEconomia.hidden = true;
        }

        const { dashboard } = await consultar("/dashboard/financeiro?periodo=MENSAL");
        const { gerencial, periodo } = dashboard;
        const chaveMes = periodo.dataInicio.slice(0, 7);
        const mes = chaveMes.split("-").reverse().join("/");
        if (acao === "SALDO_APOS_FIXAS" || acao === "COBERTURA_FIXAS") {
            const { dados } = await consultar(`/dashboard/despesas-fixas?mes=${chaveMes}`);
            if (!dados.itens.length) return `${mes} — cadastre as despesas fixas do mês para calcular esse resultado.`;
            const despesas = moeda(dados.despesas / 100);
            if (acao === "SALDO_APOS_FIXAS") {
                const saldo = (Math.round(Number(gerencial.lucroRealizado) * 100) - dados.despesas) / 100;
                return `${mes} — saldo após despesas fixas: ${moeda(saldo)}.\n`
                    + `Lucro realizado das vendas do mês (${moeda(gerencial.lucroRealizado)}) menos despesas fixas cadastradas (${despesas}).`;
            }
            const situacao = dados.falta > 0 ? `Faltam ${moeda(dados.falta / 100)} para cobrir as despesas fixas.`
                : `As despesas fixas estão cobertas. Saldo estimado: ${moeda(dados.saldo / 100)}.`;
            return `${mes} — ${situacao}\nLucro estimado acumulado das vendas faturadas (${moeda(dados.lucro / 100)}) frente às despesas fixas (${despesas}).`;
        }

        const resumo = `${mes} — lucro realizado das vendas do mês: ${moeda(gerencial.lucroRealizado)}.\n`
            + `Recebido (${moeda(gerencial.valorRecebido)}) menos custo dos itens reconhecido (${moeda(gerencial.custoItensReconhecido)}) e custos internos pagos (${moeda(gerencial.custosInternosPagos)}).\n`
            + `Lucro estimado das vendas: ${moeda(gerencial.lucroEstimado)}.\nDespesas fixas disponíveis na aba Despesas fixas.`;
        return analisar({ tipo: "mes", nome: mes }, resumo, {
            receita: gerencial.faturamento,
            recebido: gerencial.valorRecebido,
            custoItens: gerencial.custoItens,
            custoInterno: gerencial.custosInternosEstimados,
            lucroEstimado: gerencial.lucroEstimado,
            acompanharRecebimentos: true
        }, acao === "MELHORAR_MES", registrar);
    }

    async function responder(pergunta) {
        await (carregamentoRegras || carregarRegras());
        const texto = normalizar(pergunta).trim().replace(/\blurro\b/g, "lucro");
        const regra = regras.get(chavePergunta(pergunta));
        const esclarecendo = esclarecendoLucroMensal;
        esclarecendoLucroMensal = false;
        if (regra && regra.interpretacao !== "SOLICITACAO") return calcular(regra.interpretacao, pergunta);
        if (esclarecendo) {
            if (/^\s*(?:1|lucro das vendas|lucro das vendas do mes)[.!?]?\s*$/.test(texto)) return calcular("LUCRO_MES", pergunta);
            if (/^\s*(?:2|saldo apos despesas fixas|apos despesas fixas)[.!?]?\s*$/.test(texto)) return calcular("SALDO_APOS_FIXAS", pergunta);
        }
        if (/\b(?:simul\w*|e se)\b/.test(texto) || /^(?:reduz\w*\s+)?\d+(?:[,.]\d+)?\s*%\??$/.test(texto)) {
            return simular(texto);
        }

        const melhoria = /\b(?:melhor\w*|aument\w*|otimiz\w*|reduz\w*|dicas?|sugest\w*)\b/.test(texto);
        const acompanhamento = aguardandoVenda && /^#?\d+$/.test(texto);
        if (acompanhamento) return calcular(interpretacaoAguardandoVenda, pergunta);
        if (/\b(?:lucro final|resultado final)\b/.test(texto) && /\bmes\b/.test(texto) && !/\bvenda\b/.test(texto)) {
            esclarecendoLucroMensal = true;
            return "Você quer o lucro das vendas ou o saldo após despesas fixas?\n1. Lucro das vendas\n2. Saldo após despesas fixas";
        }
        if (/\b(?:falt\w*|cobr(?:ir|i|iu)|ponto de equilibrio|dia zero)\b/.test(texto) && /\b(?:despesas?|custos?|equilibrio|zero)\b/.test(texto)) {
            return calcular("COBERTURA_FIXAS", pergunta);
        }
        if (/\b(?:sobr\w*|apos as despesas|saldo depois)\b/.test(texto) && /\bmes\b/.test(texto)) {
            return calcular("SALDO_APOS_FIXAS", pergunta);
        }
        if (!melhoria && !/\b(?:lucr\w*|rentabilidade|analis\w*)\b/.test(texto)) return exemplos;
        if (/\bvenda\b/.test(texto)) {
            // Uma pergunta com referência a uma venda nova deve pedir o número.
            if (!numeroDaVenda(texto) && !/\b(?:nessa|nesta|dessa|desta)\s+venda\b/.test(texto)) {
                contexto = undefined;
                simularEconomia.hidden = true;
            }
            return calcular(melhoria ? "MELHORAR_VENDA" : "LUCRO_VENDA", pergunta);
        }
        if (/\b(?:(?:este|esse|neste|nesse|deste|desse)\s+mes|mes\s+atual)\b/.test(texto)) {
            return calcular(melhoria ? "MELHORAR_MES" : "LUCRO_MES", pergunta);
        }
        return melhoria && contexto && !/\b(?:mes|ano|semana|hoje|ontem|periodo)\b/.test(texto)
            ? contexto.resumo + sugerirMelhorias(contexto.dados) : exemplos;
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
            const comando = normalizar(pergunta).match(/(?:^|\s)(?:abr[ae]r?|abrir|cri[ae]r?|fa(?:ca|z(?:er)?)|registr[ae]r?)\s+(?:(?:um|uma|novo|nova)\s+)*(?:orcamento|venda)(?:\s+para\s+(?:o\s+cliente\s+|a\s+cliente\s+|cliente\s+)?(.+))?/);
            if (comando && window.temPermissao?.("orcamentos.criar")) {
                const link = document.createElement("a");
                const dados = new URLSearchParams({ novo: "1" });
                if (comando[1]) dados.set("cliente", pergunta.trim().match(/\bpara\s+(?:(?:o|a)\s+)?(?:cliente\s+)?(.+?)[.!?]*$/i)?.[1] || comando[1]);
                link.href = `orcamentos.html?${dados}`;
                link.textContent = "Abrir orçamento";
                resposta.textContent = "Confira o cliente e os itens. Você pode salvar o rascunho ou concluir a venda em Orçamentos.";
                resposta.append(link);
                return;
            }
            const contextoAnterior = contexto;
            resposta.textContent = await responder(pergunta);
            if (contexto && contexto !== contextoAnterior) acrescentarFonte(resposta, contexto.escopo);
        } catch (erro) {
            resposta.textContent = erro.message || "Não foi possível consultar o ERP.";
        } finally {
            if (podeEnsinar()) {
                const corrigir = document.createElement("button");
                corrigir.type = "button";
                corrigir.className = "btn btn-secondary chat-financeiro-correcao";
                corrigir.textContent = "Corrigir resposta";
                corrigir.addEventListener("click", () => abrirEnsino(pergunta));
                resposta.after(corrigir);
            }
            botao.disabled = false;
            historico.scrollTop = historico.scrollHeight;
        }
    }

    function renderizarRegras() {
        const lista = document.getElementById("listaRegrasFinanceiras");
        lista.replaceChildren();
        for (const regra of regras.values()) {
            const item = document.createElement("li");
            const editar = document.createElement("button");
            editar.type = "button";
            editar.className = "btn btn-secondary";
            editar.textContent = regra.pergunta + (regra.interpretacao === "SOLICITACAO" ? " · Pendente" : "");
            editar.addEventListener("click", () => preencherEnsino(regra.pergunta));
            const remover = document.createElement("button");
            remover.type = "button";
            remover.className = "btn btn-secondary";
            remover.textContent = "Remover";
            remover.setAttribute("aria-label", `Remover regra de ${regra.pergunta}`);
            remover.addEventListener("click", async () => {
                remover.disabled = true;
                try {
                    const resultado = await del(`${rotaRegras}/${encodeURIComponent(regra.chave)}`);
                    if (!resultado?.sucesso) throw new Error(resultado?.mensagem || "Não foi possível remover a regra.");
                    regras.delete(regra.chave);
                    renderizarRegras();
                    if (chavePergunta(perguntaEnsino.value) === regra.chave) preencherEnsino("");
                    previa.textContent = "Regra removida.";
                } catch (erro) {
                    previa.textContent = erro.message;
                    remover.disabled = false;
                }
            });
            item.append(editar, remover);
            lista.append(item);
        }
    }

    function carregarRegras() {
        carregamentoRegras = consultar(rotaRegras).then(({ regras: cadastradas }) => {
            regras.clear();
            for (const regra of cadastradas) regras.set(regra.chave, regra);
            renderizarRegras();
        }).catch(erro => {
            if (ensino.open) previa.textContent = erro.message;
        });
        return carregamentoRegras;
    }

    function invalidarPrevia() {
        versaoEnsino++;
        previaConfirmada = undefined;
        const solicitacao = interpretacao.value === "SOLICITACAO";
        explicacao.closest("label").hidden = !solicitacao;
        explicacao.disabled = !solicitacao;
        verPrevia.hidden = solicitacao;
        salvarEnsino.disabled = !solicitacao;
        salvarEnsino.textContent = solicitacao ? "Registrar sugestão" : "Confirmar regra";
        previa.textContent = "";
    }

    function preencherEnsino(pergunta) {
        formEnsino.reset();
        perguntaEnsino.value = pergunta;
        const regra = regras.get(chavePergunta(pergunta));
        interpretacao.value = regra?.interpretacao || "";
        explicacao.value = regra?.observacao || "";
        invalidarPrevia();
        perguntaEnsino.focus();
    }

    function abrirEnsino(pergunta) {
        if (!podeEnsinar()) return;
        if (!ensino.open) ensino.showModal();
        preencherEnsino(pergunta);
    }

    formEnsino.addEventListener("input", invalidarPrevia);
    verPrevia.addEventListener("click", async () => {
        if (!formEnsino.reportValidity()) return;
        const versao = versaoEnsino;
        const regra = { pergunta: perguntaEnsino.value.trim(), interpretacao: interpretacao.value };
        verPrevia.disabled = true;
        previa.textContent = "Consultando o ERP…";
        try {
            const resposta = await calcular(regra.interpretacao, regra.pergunta, false);
            if (versao !== versaoEnsino || !ensino.open) return;
            previa.textContent = resposta;
            previaConfirmada = regra;
            salvarEnsino.disabled = false;
        } catch (erro) {
            if (versao === versaoEnsino && ensino.open) previa.textContent = erro.message;
        } finally {
            verPrevia.disabled = false;
        }
    });

    formEnsino.addEventListener("submit", async evento => {
        evento.preventDefault();
        const solicitacao = interpretacao.value === "SOLICITACAO";
        const dados = solicitacao ? { pergunta: perguntaEnsino.value.trim(), interpretacao: interpretacao.value, observacao: explicacao.value.trim() } : previaConfirmada;
        if (!dados || salvarEnsino.disabled) return;
        const versao = versaoEnsino;
        salvarEnsino.disabled = true;
        try {
            const resposta = await put(rotaRegras, dados);
            if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Não foi possível salvar.");
            regras.set(resposta.regra.chave, resposta.regra);
            renderizarRegras();
            if (versao === versaoEnsino) previa.textContent = solicitacao
                ? "Sugestão registrada para análise." : "Regra salva para sua empresa.";
        } catch (erro) {
            if (versao === versaoEnsino) {
                previa.textContent = erro.message;
                salvarEnsino.disabled = false;
            }
        }
    });

    gerenciar.addEventListener("click", () => abrirEnsino(campo.value.trim()));
    document.getElementById("fecharEnsinoFinanceiro").addEventListener("click", () => ensino.close());
    ensino.addEventListener("close", invalidarPrevia);

    abrir.addEventListener("click", () => {
        gerenciar.hidden = !podeEnsinar();
        carregarRegras();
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
