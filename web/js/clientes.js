let clientes = [];
let clienteEditandoId = null;
let consultaCnpj = null;
let paginaAtualClientes = 1;
const clientesPorPagina = 20;
let atualizacaoAutomaticaClientesTimer = null;

const modalCliente = document.getElementById("modalCliente");
const formCliente = document.getElementById("formCliente");

document.addEventListener("DOMContentLoaded", async () => {
    configurarEventosFormulario();
    if (window.temPermissao?.("clientes.importar")) {
        document.getElementById("sacMaisIndividual").hidden = false;
        document.getElementById("formSacMaisIndividual").addEventListener("submit", importarSacMaisIndividual);
    }
    const exportar = document.getElementById("exportarClientesExcel");
    if (usuarioAtualLocal()?.perfil === "ADMIN") {
        exportar.classList.remove("d-none");
        exportar.addEventListener("click", exportarClientesExcel);
    }
    await carregarClientes();
    iniciarAtualizacaoAutomaticaClientes();
    abrirNovoClientePorUrl();
});

async function exportarClientesExcel(evento) {
    const botao = evento.currentTarget;
    botao.disabled = true;
    try {
        const resposta = await fetch(`${API}/clientes/exportar-excel`, {
            method: "POST",
            headers: { Authorization: `Bearer ${getToken()}` }
        });
        if (!resposta.ok || !resposta.headers.get("Content-Type")?.includes("spreadsheetml.sheet")) {
            const erro = await resposta.json().catch(() => null);
            throw new Error(erro?.mensagem || "Não foi possível exportar os clientes.");
        }
        const url = URL.createObjectURL(await resposta.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = "clientes.xlsx";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (erro) {
        mostrarMensagem(erro.message);
    } finally {
        botao.disabled = false;
    }
}

function abrirNovoClientePorUrl() {
    const parametros = new URLSearchParams(window.location.search);
    if (parametros.get("novo") !== "1") return;

    abrirModal();

    const url = new URL(window.location.href);
    url.searchParams.delete("novo");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function notificarClienteAtualizado(cliente) {
    if (!cliente?.id) return;

    const mensagem = {
        tipo: "elian:cliente-atualizado",
        id: cliente.id,
        nome: cliente.nome || "",
        em: Date.now()
    };

    try {
        if (window.opener && !window.opener.closed) {
            window.opener.postMessage(mensagem, window.location.origin);
        }
    } catch (erro) {
        console.warn("Não foi possível notificar a aba do orçamento.", erro);
    }

    try {
        localStorage.setItem("elian:cliente-atualizado", JSON.stringify(mensagem));
    } catch (_) {}
}

function iniciarAtualizacaoAutomaticaClientes() {
    if (atualizacaoAutomaticaClientesTimer) {
        clearInterval(atualizacaoAutomaticaClientesTimer);
    }

    atualizacaoAutomaticaClientesTimer = setInterval(() => {
        if (document.hidden) return;
        if (modalCliente?.classList.contains("active")) return;

        carregarClientes({ silencioso: true });
    }, 10000);
}


async function importarSacMaisIndividual(evento) {
    evento.preventDefault();
    const botao = evento.currentTarget.querySelector("[type=submit]");
    const status = document.getElementById("statusSacMaisIndividual");
    const numero = document.getElementById("numeroSacMais").value.replace(/\D/g, "");
    if (!/^\d{8,15}$/.test(numero)) {
        status.textContent = "Informe um telefone entre 8 e 15 dígitos, incluindo o DDD.";
        return;
    }
    botao.disabled = true;
    status.textContent = "Consultando o SacMais…";
    try {
        const resposta = await post(`/integracoes/sacmais/contatos/${numero}/importar`, {});
        if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Falha na importação.");
        const cliente = resposta.cliente;
        status.textContent = `${cliente.nome} · Cliente #${cliente.id} · ${cliente.ativo ? "Cadastro ativo" : "Cadastro inativo no ERP"}`;
        await carregarClientes();
    } catch (erro) {
        status.textContent = erro.message;
    } finally {
        botao.disabled = false;
    }
}

async function importarHistoricoSacMais() {
    const botao = document.getElementById("btnSacMais");
    const htmlOriginal = botao?.innerHTML;

    let pagina = 1;
    const limite = 50;
    let totalCriados = 0;
    let totalAtualizados = 0;
    let totalIgnorados = 0;
    let ultimaAssinatura = null;

    try {
        if (botao) botao.disabled = true;

        console.log("[SacMais] Iniciando importação dos contatos históricos via tickets...");

        while (pagina <= 200) {
            if (botao) {
                botao.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Importando ${pagina}...`;
            }

            const resposta = await post("/integracoes/sacmais/contatos/importar-historico", {
                pagina,
                limite
            });

            console.log(`[SacMais] Página ${pagina}:`, resposta);

            if (!resposta || !resposta.sucesso) {
                throw new Error(resposta?.mensagem || `Erro ao importar página ${pagina}.`);
            }

            // Proteção caso a API ignore o parâmetro de página e devolva sempre o mesmo lote.
            if (resposta.assinatura && resposta.assinatura === ultimaAssinatura) {
                console.warn("[SacMais] A API repetiu a mesma página. Importação encerrada para evitar loop.");
                break;
            }
            ultimaAssinatura = resposta.assinatura || null;

            totalCriados += Number(resposta.criados || 0);
            totalAtualizados += Number(resposta.atualizados || 0);
            totalIgnorados += Number(resposta.ignorados || 0);

            await carregarClientes();

            if (!resposta.temProximaPagina || Number(resposta.ticketsRecebidos || 0) === 0) {
                break;
            }

            pagina++;
        }

        const mensagem =
            `Importação SacMais concluída. Novos: ${totalCriados}, ` +
            `atualizados: ${totalAtualizados}, ignorados: ${totalIgnorados}.`;

        console.log("[SacMais]", mensagem);
        mostrarMensagem(mensagem);
    } catch (erro) {
        console.error("[SacMais] Falha na importação histórica:", erro);
        mostrarMensagem(erro.message || "Erro ao importar contatos existentes do SacMais.");
    } finally {
        if (botao) {
            botao.disabled = false;
            botao.innerHTML = htmlOriginal;
        }
    }
}

async function carregarClientes(opcoes = {}) {
    const silencioso = Boolean(opcoes.silencioso);

    try {
        const resposta = await get("/clientes");

        if (!resposta || !resposta.sucesso) {
            if (!silencioso) {
                mostrarMensagem(resposta?.mensagem || "Erro ao carregar clientes.");
            }
            return;
        }

        clientes = ordenarClientesParaTabela(resposta.clientes || []);
        renderizarTabela(clientes);
    } catch (erro) {
        console.error(erro);
        if (!silencioso) {
            mostrarMensagem("Erro ao carregar clientes.");
        }
    }
}

function configurarEventosFormulario() {
    const campoCnpj = document.getElementById("cpfCnpj");

    const tipoPessoa = document.getElementById("tipoPessoa");

    campoCnpj.addEventListener("blur", () => buscarCnpj());
    campoCnpj.addEventListener("input", () => buscarCnpj());
    tipoPessoa.addEventListener("change", () => buscarCnpj());
    document.getElementById("btnBuscarCnpj").addEventListener("click", () => buscarCnpj(true));
}

async function buscarCnpj(manual = false) {
    const tipoPessoa = document.getElementById("tipoPessoa");
    const campoCnpj = document.getElementById("cpfCnpj");
    const cnpj = somenteDigitos(campoCnpj.value);

    if (cnpj.length !== 14 || (!manual && tipoPessoa.value !== "JURIDICA")) {
        consultaCnpj = null;
        if (manual) mostrarMensagem("Informe os 14 dígitos do CNPJ para consultar.");
        return;
    }

    if (consultaCnpj?.cnpj === cnpj && (consultaCnpj.pendente || !manual)) return;
    const consulta = { cnpj, pendente: true };
    consultaCnpj = consulta;
    const aindaAtual = () => consultaCnpj === consulta
        && somenteDigitos(campoCnpj.value) === cnpj
        && modalCliente.classList.contains("active");

    try {
        const empresa = await consultarDadosCnpj(cnpj);
        if (!empresa) {
            if (aindaAtual()) mostrarMensagem("CNPJ não encontrado. Confira o número informado.");
            return;
        }
        if (!aindaAtual()) return;

        tipoPessoa.value = "JURIDICA";
        preencherCampo("nome", empresa.razao_social);
        preencherCampo("nomeFantasia", empresa.nome_fantasia);
        preencherCampo("telefone", empresa.ddd_telefone_1);
        preencherCampo("email", empresa.email);
        preencherCampo("cep", empresa.cep);
        preencherCampo("numero", empresa.numero);
        preencherCampo("complemento", empresa.complemento);
        preencherCampo("endereco", empresa.logradouro);
        preencherCampo("bairro", empresa.bairro);
        preencherCampo("cidade", empresa.municipio);
        preencherCampo("estado", empresa.uf);
    } catch (erro) {
        if (aindaAtual()) mostrarMensagem("Não foi possível consultar o CNPJ. Tente novamente ou preencha o cadastro manualmente.");
    } finally {
        consulta.pendente = false;
    }
}

function textoLimpo(valor) {
    return String(valor ?? "").trim();
}

function somenteDigitos(valor) {
    return textoLimpo(valor).replace(/\D/g, "");
}

function nomeEhValido(nome) {
    const valor = textoLimpo(nome);

    if (!valor || valor === "-" || valor === ".") {
        return false;
    }

    // Nome composto apenas por números/telefone não é nome de cadastro.
    if (/^\+?[\d\s().-]+$/.test(valor)) {
        return false;
    }

    return /[A-Za-zÀ-ÿ]/.test(valor);
}

function nomeParaTabela(cliente) {
    if (nomeEhValido(cliente.nome)) {
        return textoLimpo(cliente.nome);
    }

    return "Contato SacMais";
}

function documentoEhTecnicoSacMais(valor) {
    return /^SACMAIS-/i.test(textoLimpo(valor));
}

function formatarDocumento(valor) {
    const original = textoLimpo(valor);

    if (!original || documentoEhTecnicoSacMais(original)) {
        return "—";
    }

    const digitos = somenteDigitos(original);

    if (digitos.length === 11) {
        return digitos.replace(
            /(\d{3})(\d{3})(\d{3})(\d{2})/,
            "$1.$2.$3-$4"
        );
    }

    if (digitos.length === 14) {
        return digitos.replace(
            /(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/,
            "$1.$2.$3/$4-$5"
        );
    }

    return original;
}

function formatarTelefone(valor) {
    let digitos = somenteDigitos(valor);

    if (!digitos) {
        return "—";
    }

    // Remove o DDI 55 somente para aplicar a máscara brasileira.
    if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) {
        digitos = digitos.slice(2);
    }

    if (digitos.length === 11) {
        return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
    }

    if (digitos.length === 10) {
        return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
    }

    return textoLimpo(valor);
}

function origemParaTabela(cliente) {
    const origem = textoLimpo(cliente.origemCadastro).toUpperCase();

    if (origem === "SACMAIS" || documentoEhTecnicoSacMais(cliente.cpfCnpj) || cliente.sacmaisId) {
        return "SACMAIS";
    }

    return "ERP";
}

function ordenarClientesParaTabela(lista) {
    return [...lista].sort((a, b) => {
        const aTemNome = nomeEhValido(a.nome) ? 1 : 0;
        const bTemNome = nomeEhValido(b.nome) ? 1 : 0;

        if (aTemNome !== bTemNome) {
            return bTemNome - aTemNome;
        }

        return nomeParaTabela(a).localeCompare(
            nomeParaTabela(b),
            "pt-BR",
            { sensitivity: "base" }
        );
    });
}

function renderizarTabela(lista) {
    const tbody = document.getElementById("tabelaClientes");

    if (!tbody) {
        return;
    }

    tbody.innerHTML = "";

    const listaOrdenada = ordenarClientesParaTabela(lista);
    const totalRegistros = listaOrdenada.length;
    const totalPaginas = Math.max(1, Math.ceil(totalRegistros / clientesPorPagina));

    if (paginaAtualClientes > totalPaginas) {
        paginaAtualClientes = totalPaginas;
    }

    if (paginaAtualClientes < 1) {
        paginaAtualClientes = 1;
    }

    if (!totalRegistros) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center">
                    Nenhum cliente cadastrado.
                </td>
            </tr>
        `;
        renderizarPaginacaoClientes(0, 1);
        return;
    }

    const inicio = (paginaAtualClientes - 1) * clientesPorPagina;
    const fim = inicio + clientesPorPagina;
    const clientesDaPagina = listaOrdenada.slice(inicio, fim);

    clientesDaPagina.forEach((cliente) => {
        const linha = document.createElement("tr");

        const nome = nomeParaTabela(cliente);
        const telefone = formatarTelefone(cliente.telefone || cliente.celular);
        const documento = formatarDocumento(cliente.cpfCnpj);
        const email = textoLimpo(cliente.email) || "—";
        const origem = origemParaTabela(cliente);

        linha.innerHTML = `
            <td>
                <strong>${escaparHtml(nome)}</strong>
                ${
                    nome === "Contato SacMais" && telefone !== "—"
                        ? `<div style="font-size:12px; opacity:.65; margin-top:2px;">Cadastro sem nome informado</div>`
                        : ""
                }
            </td>
            <td>${escaparHtml(telefone)}</td>
            <td>${escaparHtml(documento)}</td>
            <td>${escaparHtml(email)}</td>
            <td>
                <span class="badge ${origem === "SACMAIS" ? "badge-info" : "badge-secondary"}">
                    ${origem === "SACMAIS" ? "SacMais" : "ERP"}
                </span>
            </td>
            <td>
                <span class="badge ${cliente.ativo ? "badge-success" : "badge-danger"}">
                    ${cliente.ativo ? "Ativo" : "Inativo"}
                </span>
            </td>
            <td>
                <div class="table-actions">
                    <button
                        type="button"
                        class="btn btn-light"
                        onclick="abrirCliente360(${cliente.id})"
                        title="Visão 360º"
                    >
                        <i class="fas fa-chart-line"></i>
                    </button>

                    <button
                        type="button"
                        class="btn btn-warning"
                        onclick="editarCliente(${cliente.id})"
                        title="Editar cliente"
                    >
                        <i class="fas fa-edit"></i>
                    </button>

                    <button
                        type="button"
                        class="btn btn-danger"
                        onclick="excluirCliente(${cliente.id})"
                        title="Excluir cliente"
                    >
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </td>
        `;

        tbody.appendChild(linha);
    });

    renderizarPaginacaoClientes(totalRegistros, totalPaginas);
}

function renderizarPaginacaoClientes(totalRegistros, totalPaginas) {
    const container = document.getElementById("paginacaoClientes");

    if (!container) {
        return;
    }

    if (!totalRegistros) {
        container.innerHTML = "";
        return;
    }

    const inicio = (paginaAtualClientes - 1) * clientesPorPagina + 1;
    const fim = Math.min(paginaAtualClientes * clientesPorPagina, totalRegistros);

    let primeiraPagina = Math.max(1, paginaAtualClientes - 2);
    let ultimaPagina = Math.min(totalPaginas, paginaAtualClientes + 2);

    if (paginaAtualClientes <= 3) {
        ultimaPagina = Math.min(totalPaginas, 5);
    }

    if (paginaAtualClientes >= totalPaginas - 2) {
        primeiraPagina = Math.max(1, totalPaginas - 4);
    }

    let botoesPaginas = "";

    if (primeiraPagina > 1) {
        botoesPaginas += `
            <button
                type="button"
                class="btn btn-light"
                onclick="irParaPaginaClientes(1)"
                style="min-width:42px;"
            >
                1
            </button>
        `;

        if (primeiraPagina > 2) {
            botoesPaginas += `<span class="paginacao-reticencias">...</span>`;
        }
    }

    for (let pagina = primeiraPagina; pagina <= ultimaPagina; pagina++) {
        botoesPaginas += `
            <button
                type="button"
                class="btn ${pagina === paginaAtualClientes ? "btn-primary" : "btn-light"}"
                onclick="irParaPaginaClientes(${pagina})"
                style="min-width:42px;"
                ${pagina === paginaAtualClientes ? 'aria-current="page"' : ""}
            >
                ${pagina}
            </button>
        `;
    }

    if (ultimaPagina < totalPaginas) {
        if (ultimaPagina < totalPaginas - 1) {
            botoesPaginas += `<span class="paginacao-reticencias">...</span>`;
        }

        botoesPaginas += `
            <button
                type="button"
                class="btn btn-light"
                onclick="irParaPaginaClientes(${totalPaginas})"
                style="min-width:42px;"
            >
                ${totalPaginas}
            </button>
        `;
    }

    container.innerHTML = `
        <div class="paginacao-clientes-info">
            Mostrando <strong>${inicio}</strong> até <strong>${fim}</strong>
            de <strong>${totalRegistros}</strong> clientes
        </div>

        <div class="paginacao-clientes-botoes">
            <button
                type="button"
                class="btn btn-light"
                onclick="paginaAnteriorClientes()"
                ${paginaAtualClientes <= 1 ? "disabled" : ""}
            >
                <i class="fas fa-chevron-left"></i>
                Anterior
            </button>

            ${botoesPaginas}

            <button
                type="button"
                class="btn btn-light"
                onclick="proximaPaginaClientes()"
                ${paginaAtualClientes >= totalPaginas ? "disabled" : ""}
            >
                Próxima
                <i class="fas fa-chevron-right"></i>
            </button>
        </div>
    `;
}

function obterClientesFiltrados() {
    const pesquisa = document
        .getElementById("pesquisa")
        ?.value
        ?.trim()
        ?.toLowerCase() || "";

    if (!pesquisa) {
        return clientes;
    }

    return clientes.filter((cliente) => {
        const nome = nomeParaTabela(cliente).toLowerCase();
        const cpfCnpj = formatarDocumento(cliente.cpfCnpj).toLowerCase();
        const email = textoLimpo(cliente.email).toLowerCase();
        const telefone = formatarTelefone(
            cliente.telefone || cliente.celular || ""
        ).toLowerCase();
        const origem = origemParaTabela(cliente).toLowerCase();

        return (
            nome.includes(pesquisa) ||
            cpfCnpj.includes(pesquisa) ||
            email.includes(pesquisa) ||
            telefone.includes(pesquisa) ||
            origem.includes(pesquisa)
        );
    });
}

function irParaPaginaClientes(pagina) {
    const lista = obterClientesFiltrados();
    const totalPaginas = Math.max(1, Math.ceil(lista.length / clientesPorPagina));

    paginaAtualClientes = Math.min(Math.max(1, pagina), totalPaginas);
    renderizarTabela(lista);

    const tabela = document.querySelector(".table-responsive");

    if (tabela) {
        tabela.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    }
}

function paginaAnteriorClientes() {
    if (paginaAtualClientes <= 1) {
        return;
    }

    irParaPaginaClientes(paginaAtualClientes - 1);
}

function proximaPaginaClientes() {
    const lista = obterClientesFiltrados();
    const totalPaginas = Math.max(1, Math.ceil(lista.length / clientesPorPagina));

    if (paginaAtualClientes >= totalPaginas) {
        return;
    }

    irParaPaginaClientes(paginaAtualClientes + 1);
}

function abrirModal() {
    consultaCnpj = null;
    clienteEditandoId = null;
    formCliente.reset();

    const titulo = document.querySelector("#modalCliente .modal-title");

    if (titulo) {
        titulo.textContent = "Cadastro de Cliente";
    }

    modalCliente.classList.add("active");
}

function fecharModal() {
    consultaCnpj = null;
    modalCliente.classList.remove("active");
    formCliente.reset();
    clienteEditandoId = null;
}

async function salvarCliente() {
    const botaoSalvar = document.querySelector(
        "#modalCliente .modal-footer .btn-primary"
    );

    try {
        const dados = obterDadosFormulario();

        validarCliente(dados);

        if (botaoSalvar) {
            botaoSalvar.disabled = true;
            botaoSalvar.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Salvando...
            `;
        }

        let resposta;

        if (clienteEditandoId) {
            resposta = await put(`/clientes/${clienteEditandoId}`, dados);
        } else {
            resposta = await post("/clientes", dados);
        }

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(resposta?.mensagem || "Erro ao salvar cliente.");
            return;
        }

        notificarClienteAtualizado(resposta.cliente);
        fecharModal();
        await carregarClientes();

        mostrarMensagem(
            clienteEditandoId
                ? "Cadastro atualizado com sucesso."
                : "Cadastro realizado com sucesso."
        );
    } catch (erro) {
        console.error(erro);
        mostrarMensagem(erro.message || "Erro ao salvar cliente.");
    } finally {
        if (botaoSalvar) {
            botaoSalvar.disabled = false;
            botaoSalvar.innerHTML = `
                <i class="fas fa-save"></i>
                Salvar Cliente
            `;
        }
    }
}

function editarCliente(id) {
    consultaCnpj = null;
    const cliente = clientes.find((item) => item.id === id);

    if (!cliente) {
        mostrarMensagem("Cliente não encontrado.");
        return;
    }

    clienteEditandoId = id;

    preencherCampo("tipoPessoa", cliente.tipoPessoa);
    preencherCampo("nome", cliente.nome);
    preencherCampo("nomeFantasia", cliente.nomeFantasia);
    preencherCampo("cpfCnpj", documentoEhTecnicoSacMais(cliente.cpfCnpj) ? "" : cliente.cpfCnpj);
    preencherCampo("inscricaoEstadual", cliente.inscricaoEstadual);
    preencherCampo("telefone", cliente.telefone);
    preencherCampo("celular", cliente.celular);
    preencherCampo("email", cliente.email);
    preencherCampo("cep", cliente.cep);
    preencherCampo("endereco", cliente.endereco);
    preencherCampo("numero", cliente.numero);
    preencherCampo("complemento", cliente.complemento);
    preencherCampo("quadra", cliente.quadra);
    preencherCampo("lote", cliente.lote);
    preencherCampo("bairro", cliente.bairro);
    preencherCampo("cidade", cliente.cidade);
    preencherCampo("estado", cliente.estado);
    preencherCampo("limiteCredito", cliente.limiteCredito);
    preencherCampo(
        "prazoPagamentoPadrao",
        cliente.prazoPagamentoPadrao
    );
    preencherCampo("observacoes", cliente.observacoes);

    const titulo = document.querySelector("#modalCliente .modal-title");

    if (titulo) {
        titulo.textContent = "Editar Cliente";
    }

    modalCliente.classList.add("active");
}

async function excluirCliente(id) {
    const cliente = clientes.find((item) => item.id === id);

    const nome = cliente?.nome || "este cliente";

    const confirmou = await confirmarAcao(
        `Deseja realmente excluir ${nome}?`
    );

    if (!confirmou) {
        return;
    }

    try {
        const resposta = await del(`/clientes/${id}`);

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(resposta?.mensagem || "Erro ao excluir cliente.");
            return;
        }

        await carregarClientes();
        mostrarMensagem(
            resposta.mensagem ||
            (resposta.inativado
                ? "Cliente possui histórico e foi inativado para preservar os registros."
                : "Cliente removido com sucesso.")
        );
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao excluir cliente.");
    }
}

function filtrarClientes() {
    paginaAtualClientes = 1;
    renderizarTabela(obterClientesFiltrados());
}

function obterDadosFormulario() {
    return {
        tipoPessoa: valorCampo("tipoPessoa"),
        nome: valorCampo("nome"),
        nomeFantasia: valorOpcional("nomeFantasia"),
        cpfCnpj: valorCampo("cpfCnpj"),
        inscricaoEstadual: valorOpcional("inscricaoEstadual"),
        telefone: valorOpcional("telefone"),
        celular: valorOpcional("celular"),
        email: valorOpcional("email"),
        cep: valorOpcional("cep"),
        endereco: valorOpcional("endereco"),
        numero: valorOpcional("numero"),
        complemento: valorOpcional("complemento"),
        quadra: valorOpcional("quadra"),
        lote: valorOpcional("lote"),
        bairro: valorOpcional("bairro"),
        cidade: valorOpcional("cidade"),
        estado: valorOpcional("estado")?.toUpperCase(),
        limiteCredito: numeroOpcional("limiteCredito"),
        prazoPagamentoPadrao: inteiroOpcional(
            "prazoPagamentoPadrao"
        ),
        observacoes: valorOpcional("observacoes"),
        ativo: true
    };
}

function validarCliente(dados) {
    if (!dados.tipoPessoa) {
        throw new Error("Selecione o tipo de pessoa.");
    }

    if (!dados.nome) {
        throw new Error("Informe o nome do cliente.");
    }

    if (!dados.cpfCnpj) {
        throw new Error("Informe o CPF ou CNPJ.");
    }

    if (dados.estado && dados.estado.length !== 2) {
        throw new Error("O estado deve conter duas letras.");
    }

    if (
        dados.limiteCredito !== null &&
        dados.limiteCredito < 0
    ) {
        throw new Error("O limite de crédito não pode ser negativo.");
    }

    if (
        dados.prazoPagamentoPadrao !== null &&
        dados.prazoPagamentoPadrao < 0
    ) {
        throw new Error("O prazo de pagamento não pode ser negativo.");
    }
}

function preencherCampo(id, valor) {
    const campo = document.getElementById(id);

    if (campo) {
        campo.value = valor ?? "";
    }
}

function valorCampo(id) {
    const campo = document.getElementById(id);

    return campo ? campo.value.trim() : "";
}

function valorOpcional(id) {
    const valor = valorCampo(id);

    return valor === "" ? null : valor;
}

function numeroOpcional(id) {
    const valor = valorCampo(id);

    if (valor === "") {
        return null;
    }

    const numero = Number(valor);

    if (Number.isNaN(numero)) {
        throw new Error("Informe um valor numérico válido.");
    }

    return numero;
}

function inteiroOpcional(id) {
    const valor = valorCampo(id);

    if (valor === "") {
        return null;
    }

    const numero = Number.parseInt(valor, 10);

    if (Number.isNaN(numero)) {
        throw new Error("Informe um prazo válido.");
    }

    return numero;
}

function escaparHtml(valor) {
    return String(valor ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

modalCliente.addEventListener("click", (event) => {
    if (event.target === modalCliente) {
        fecharModal();
    }
});

document.addEventListener("keydown", (event) => {
    if (
        event.key === "Escape" &&
        modalCliente.classList.contains("active")
    ) {
        fecharModal();
    }
});

function moedaCliente360(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function dataCliente360(valor) {
    return valor ? new Date(valor).toLocaleDateString("pt-BR") : "—";
}

async function abrirCliente360(id) {
    try {
        const resposta = await get(`/clientes/${id}/resumo`);
        if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Erro ao carregar visão 360º.");

        const dados = resposta.resumo;
        const i = dados.indicadores || {};
        document.getElementById("cliente360Titulo").textContent = `Cliente 360º — ${dados.cliente?.nomeFantasia || dados.cliente?.nome || "Cliente"}`;
        document.getElementById("c360Total").textContent = moedaCliente360(i.totalComprado);
        document.getElementById("c360Vendas").textContent = i.quantidadeVendas || 0;
        document.getElementById("c360Ticket").textContent = moedaCliente360(i.ticketMedio);
        document.getElementById("c360Recebido").textContent = moedaCliente360(i.recebido);
        document.getElementById("c360Aberto").textContent = moedaCliente360(i.emAberto);
        document.getElementById("c360Vencido").textContent = moedaCliente360(i.vencido);

        const timeline = dados.timeline || [];
        document.getElementById("cliente360Timeline").innerHTML = timeline.length
            ? timeline.map(item => `<div style="display:flex;gap:12px;padding:12px 0;border-bottom:1px solid #eef2f7">
                <div style="width:38px;height:38px;border-radius:10px;background:#f1f5f9;display:flex;align-items:center;justify-content:center">
                    <i class="fas ${item.tipo === "VENDA" ? "fa-cart-shopping" : item.tipo === "RECEBIMENTO" ? "fa-hand-holding-dollar" : "fa-file-signature"}"></i>
                </div>
                <div style="flex:1">
                    <strong>${escaparHtml(item.titulo || "")}</strong>
                    <div style="font-size:12px;color:#64748b">${dataCliente360(item.data)} • ${escaparHtml(item.descricao || "")}</div>
                </div>
                <strong>${moedaCliente360(item.valor)}</strong>
            </div>`).join("")
            : '<div class="text-muted">Sem histórico comercial ainda.</div>';

        const contas = dados.contas || [];
        document.getElementById("cliente360Contas").innerHTML = contas.length
            ? contas.map(c => {
                const saldo = Math.max(0, Number(c.valorOriginal || 0) - Number(c.valorRecebido || 0));
                return `<tr>
                    <td>${escaparHtml(c.descricao || "—")}</td>
                    <td>${dataCliente360(c.dataVencimento)}</td>
                    <td><span class="badge ${c.status === "ATRASADO" ? "badge-danger" : c.status === "PAGO" ? "badge-success" : "badge-warning"}">${escaparHtml(c.status || "")}</span></td>
                    <td><strong>${moedaCliente360(saldo)}</strong></td>
                </tr>`;
            }).join("")
            : '<tr><td colspan="4" class="text-center">Sem títulos financeiros.</td></tr>';

        document.getElementById("modalCliente360").classList.add("active");
    } catch (erro) {
        console.error(erro);
        mostrarMensagem(erro.message || "Erro ao carregar visão 360º.");
    }
}

function fecharCliente360() {
    document.getElementById("modalCliente360")?.classList.remove("active");
}
