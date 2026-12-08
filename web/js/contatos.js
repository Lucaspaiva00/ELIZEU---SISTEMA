(() => {
    const campos = id => document.getElementById(id);
    const lista = campos("listaContatos");
    const form = campos("formContato");
    const modal = campos("modalContato");
    const botaoSalvar = form.querySelector("[type=submit]");
    const digitos = valor => String(valor || "").replace(/\D/g, "");
    let registros = [];
    let editando;
    let formularioAberto = 0;

    function renderizar() {
        const busca = campos("buscaContato").value.trim().toLowerCase();
        const buscaDocumento = digitos(busca);
        const papel = campos("filtroPapel").value;
        const filtrados = registros.filter(contato => {
            const batePapel = papel === "ambos" ? contato.papeis.cliente && contato.papeis.fornecedor
                : !papel || contato.papeis[papel];
            return batePapel && (contato.nome.toLowerCase().includes(busca)
                || Boolean(buscaDocumento && contato.documento.includes(buscaDocumento)));
        });
        const linhas = filtrados.map(contato => {
            const linha = document.createElement("tr");
            for (const valor of [contato.nome, contato.cpfCnpj, [contato.papeis.cliente && "Cliente", contato.papeis.fornecedor && "Fornecedor"].filter(Boolean).join(" · ")]) {
                linha.insertCell().textContent = valor;
            }
            const acao = linha.insertCell();
            if (contato.conflito || ![11, 14].includes(contato.documento.length)) {
                acao.textContent = contato.conflito ? "Confira os cadastros duplicados" : "Sem documento válido";
            } else {
                const botao = document.createElement("button");
                botao.type = "button";
                botao.className = "btn btn-light";
                botao.textContent = "Editar";
                botao.addEventListener("click", () => abrir(contato));
                acao.append(botao);
            }
            return linha;
        });
        lista.replaceChildren(...linhas);
        campos("statusContatos").textContent = linhas.length ? "" : "Nenhum cadastro encontrado.";
    }

    async function carregar() {
        try {
            const resposta = await get("/contatos");
            if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Não foi possível carregar os contatos.");
            registros = resposta.contatos || [];
            renderizar();
        } catch (erro) {
            campos("statusContatos").textContent = erro.message;
        }
    }

    function abrir(contato) {
        formularioAberto++;
        editando = contato;
        form.reset();
        campos("tituloContato").textContent = contato ? "Editar cadastro" : "Novo cadastro";
        campos("statusContato").textContent = "";
        for (const campo of form.querySelectorAll("input[name]")) campo.value = contato?.[campo.name] ?? "";
        campos("contato-cpfCnpj").readOnly = Boolean(contato);
        campos("buscarCnpjContato").hidden = Boolean(contato);
        campos("papelCliente").checked = !contato || Boolean(contato.papeis.cliente);
        campos("papelFornecedor").checked = Boolean(contato?.papeis.fornecedor);
        campos("papelCliente").disabled = Boolean(contato?.papeis.cliente);
        campos("papelFornecedor").disabled = Boolean(contato?.papeis.fornecedor);
        modal.showModal();
    }

    campos("buscarCnpjContato").addEventListener("click", async evento => {
        const botao = evento.currentTarget;
        const documento = campos("contato-cpfCnpj");
        const aviso = campos("statusContato");
        const cnpj = digitos(documento.value);
        const abertura = formularioAberto;
        if (cnpj.length !== 14) {
            aviso.textContent = "Informe os 14 dígitos do CNPJ.";
            return;
        }
        botao.disabled = true;
        aviso.textContent = "";
        const atual = () => modal.open && abertura === formularioAberto && digitos(documento.value) === cnpj;
        try {
            const dados = await consultarDadosCnpj(cnpj);
            if (!atual()) return;
            if (!dados) {
                aviso.textContent = "CNPJ não encontrado.";
                return;
            }
            const preenchimento = {
                nome: dados.razao_social, nomeFantasia: dados.nome_fantasia, telefone: dados.ddd_telefone_1,
                email: dados.email, cep: dados.cep, endereco: dados.logradouro, numero: dados.numero,
                complemento: dados.complemento, bairro: dados.bairro, cidade: dados.municipio, estado: dados.uf
            };
            for (const [campo, valor] of Object.entries(preenchimento)) {
                if (valor) campos(`contato-${campo}`).value = valor;
            }
        } catch {
            if (atual()) aviso.textContent = "Consulta indisponível. Você pode preencher os dados manualmente.";
        } finally {
            botao.disabled = false;
        }
    });
    campos("novoContato").addEventListener("click", () => abrir(null));
    campos("fecharContato").addEventListener("click", () => modal.close());
    campos("buscaContato").addEventListener("input", renderizar);
    campos("filtroPapel").addEventListener("change", renderizar);
    form.addEventListener("submit", async evento => {
        evento.preventDefault();
        botaoSalvar.disabled = true;
        try {
            const resposta = await post("/contatos", {
                ...Object.fromEntries(new FormData(form)),
                versoes: editando?.versoes,
                papeis: { cliente: campos("papelCliente").checked, fornecedor: campos("papelFornecedor").checked }
            });
            if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Não foi possível salvar o cadastro.");
            modal.close();
            await carregar();
        } catch (erro) {
            campos("statusContato").textContent = erro.message;
        } finally {
            botaoSalvar.disabled = false;
        }
    });
    carregar();
})();
