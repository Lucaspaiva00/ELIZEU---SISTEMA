(() => {
    const campos = id => document.getElementById(id);
    const lista = campos("listaContatos");
    const form = campos("formContato");
    const modal = campos("modalContato");
    const botaoSalvar = form.querySelector("[type=submit]");
    const digitos = valor => String(valor || "").replace(/\D/g, "");
    const papeis = { cliente: ["papelCliente", "clientes"], fornecedor: ["papelFornecedor", "fornecedores"] };
    let registros = [];
    let editando;
    let formularioAberto = 0;

    function renderizar() {
        const busca = campos("buscaContato").value.trim().toLowerCase();
        const buscaDocumento = digitos(busca);
        const papel = campos("filtroPapel").value;
        const filtrados = registros.filter(contato => {
            const ativo = contato.papeis.cliente || contato.papeis.fornecedor;
            const batePapel = papel === "ambos" ? contato.papeis.cliente && contato.papeis.fornecedor
                : papel === "inativos" ? !ativo : papel ? contato.papeis[papel] : ativo;
            return batePapel && (contato.nome.toLowerCase().includes(busca)
                || Boolean(buscaDocumento && contato.documento.includes(buscaDocumento)));
        });
        const linhas = filtrados.map(contato => {
            const linha = document.createElement("tr");
            for (const valor of [contato.nome, contato.chave.includes(":") ? "Sem documento válido" : contato.cpfCnpj, [contato.papeis.cliente && "Cliente", contato.papeis.fornecedor && "Fornecedor"].filter(Boolean).join(" · ") || "Inativo"]) {
                linha.insertCell().textContent = valor;
            }
            const acao = linha.insertCell();
            if (contato.conflito) {
                acao.textContent = "Confira os cadastros duplicados";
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
        const semDocumento = contato?.chave.includes(":");
        const documento = campos("contato-cpfCnpj");
        if (semDocumento) documento.value = "";
        documento.required = !semDocumento;
        documento.readOnly = Boolean(contato && !semDocumento);
        campos("buscarCnpjContato").hidden = documento.readOnly;
        for (const [papel, [id, permissao]] of Object.entries(papeis)) {
            const controle = campos(id);
            controle.checked = contato ? Boolean(contato.papeis[papel]) : papel === "cliente" && window.temPermissao?.("clientes.criar");
            controle.disabled = contato?.papeis[papel]
                ? !window.temPermissao?.(`${permissao}.excluir`)
                : !window.temPermissao?.(`${permissao}.${contato?.versoes[papel] ? "editar" : "criar"}`);
            for (const campo of campos(`dados-${papel}`).querySelectorAll("[data-campo]")) {
                campo.value = contato?.dadosPorPapel[papel]?.[campo.dataset.campo] ?? "";
            }
        }
        atualizarPapeis();
        modal.showModal();
    }

    function atualizarPapeis() {
        for (const [papel, [id]] of Object.entries(papeis)) {
            const painel = campos(`dados-${papel}`);
            painel.hidden = !campos(id).checked;
            painel.disabled = painel.hidden;
        }
    }

    for (const [id] of Object.values(papeis)) campos(id).addEventListener("change", atualizarPapeis);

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
                chave: editando?.chave,
                versoes: editando?.versoes,
                dadosPorPapel: Object.fromEntries(Object.keys(papeis).map(papel => [
                    papel, Object.fromEntries([...campos(`dados-${papel}`).querySelectorAll("[data-campo]")].map(campo => [campo.dataset.campo, campo.value]))
                ])),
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
