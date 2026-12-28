let orcamentos = [];
let ultimosVendidosOrcamento = {};
let clientes = [];
let produtos = [];
let servicos = [];
let itensOrcamento = [];
let custosInternos = [];
let itensPendentesSelecao = [];

let orcamentoEditandoId = null;
let orcamentoVisualizadoId = null;
let orcamentoAprovandoId = null;

let catalogoOrcamentoPrecisaAtualizar = false;
let atualizandoCatalogoOrcamento = false;
let orcamentoAlterado = false;
let clienteOrcamentoPrecisaAtualizar = false;
let clienteOrcamentoSelecionadoId = null;

const modalOrcamento = document.getElementById("modalOrcamento");
const modalSelecionarProduto = document.getElementById(
    "modalSelecionarProduto"
);
const formOrcamento = document.getElementById("formOrcamento");

document.addEventListener("DOMContentLoaded", async () => {
    configurarEventos();

    await Promise.all([
        carregarClientes(),
        carregarProdutos(),
        carregarServicos(),
        carregarOrcamentos()
    ]);
    if (!restaurarRascunhoCadastroAuxiliar()) abrirOrcamentoPeloAssistente();
});

function abrirOrcamentoPeloAssistente() {
    const parametros = new URLSearchParams(location.search);
    if (parametros.get("novo") !== "1" || !window.temPermissao?.("orcamentos.criar")) return;
    abrirModalOrcamento();
    const pesquisa = document.getElementById("pesquisaClienteOrcamento");
    pesquisa.value = parametros.get("cliente")?.slice(0, 120) || "";
    pesquisa.dispatchEvent(new Event("input", { bubbles: true }));
    pesquisa.focus();
    history.replaceState(null, "", location.pathname + location.hash);
}

window.addEventListener("message", async (evento) => {
    if (evento.origin !== window.location.origin) return;

    if (evento.data?.tipo === "elian:catalogo-atualizado") {
        catalogoOrcamentoPrecisaAtualizar = true;
        atualizarCatalogoOrcamento();
        return;
    }

    if (evento.data?.tipo === "elian:cliente-atualizado") {
        clienteOrcamentoPrecisaAtualizar = true;
        await carregarClientes();
        if (evento.data?.id) selecionarClienteOrcamento(Number(evento.data.id));
    }
});

window.addEventListener("storage", (evento) => {
    if (evento.key === "elian:catalogo-atualizado") {
        catalogoOrcamentoPrecisaAtualizar = true;
        return;
    }

    if (evento.key === "elian:cliente-atualizado") {
        clienteOrcamentoPrecisaAtualizar = true;
    }
});

window.addEventListener("focus", async () => {
    if (catalogoOrcamentoPrecisaAtualizar) {
        await atualizarCatalogoOrcamento();
    }

    if (clienteOrcamentoPrecisaAtualizar) {
        await carregarClientes();
        clienteOrcamentoPrecisaAtualizar = false;
    }
});

function configurarEventos() {
    if (window.temPermissao?.("orcamentos.aprovar") && window.temPermissao?.("vendas.faturar")) {
        document.getElementById("btnSalvarEConcluirOrcamento").style.display = "";
    }
    const pesquisaCatalogo = document.getElementById("pesquisaCatalogoOrcamento");
    const filtroCatalogo = document.getElementById("filtroTipoCatalogoOrcamento");

    pesquisaCatalogo?.addEventListener("input", renderizarCatalogoItensOrcamento);
    filtroCatalogo?.addEventListener("change", async () => {
        if (!filtroCatalogo.value.endsWith("_RECENTE")) return renderizarCatalogoItensOrcamento();
        try {
            const resposta = await get("/orcamentos/catalogo-recentes");
            if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Não foi possível consultar os itens vendidos.");
            ultimosVendidosOrcamento = resposta.recentes;
            renderizarCatalogoItensOrcamento();
        } catch (erro) {
            filtroCatalogo.value = "TODOS";
            renderizarCatalogoItensOrcamento();
            mostrarMensagem(erro.message);
        }
    });
    for (const campo of ["faturarAoAprovar", "receberAoAprovar", "aprovarParcelas"]) {
        document.getElementById(campo).addEventListener("change", configurarConclusaoOrcamento);
    }

    formOrcamento?.addEventListener("input", () => {
        if (modalOrcamento.classList.contains("active")) orcamentoAlterado = true;
    });
    formOrcamento?.addEventListener("change", () => {
        if (modalOrcamento.classList.contains("active")) orcamentoAlterado = true;
    });
}

function abrirCadastroAuxiliarOrcamento(tipo) {
    const configuracoes = {
        produto: {
            pagina: "produtos.html?novo=1&origem=orcamento",
            permissao: "produtos.criar",
            nome: "produto"
        },
        servico: {
            pagina: "servicos.html?novo=1&origem=orcamento",
            permissao: "servicos.gerenciar",
            nome: "serviço"
        }
    };

    const configuracao = configuracoes[tipo];
    if (!configuracao) return;

    if (typeof window.temPermissao === "function" && !window.temPermissao(configuracao.permissao)) {
        return mostrarMensagem(`Seu usuário não possui permissão para cadastrar ${configuracao.nome}.`);
    }

    if (modalOrcamento.classList.contains("active")) {
        const campos = Array.from(formOrcamento.elements)
            .filter(campo => campo.id && !campo.disabled && !["button", "submit", "file"].includes(campo.type))
            .map(campo => [campo.id, campo.type === "checkbox" ? campo.checked : campo.value]);
        try {
            sessionStorage.setItem("elian:rascunho-orcamento", JSON.stringify({
                usuarioId: usuarioAtualLocal()?.id, campos, itensOrcamento, custosInternos, orcamentoEditandoId
            }));
        } catch { /* A abertura em outra aba também mantém o formulário atual. */ }
    }
    const novaAba = window.open(configuracao.pagina, "_blank");

    if (!novaAba) {
        return mostrarMensagem("O navegador bloqueou a nova aba. Libere pop-ups para este sistema e tente novamente.");
    }

    catalogoOrcamentoPrecisaAtualizar = true;
}

function restaurarRascunhoCadastroAuxiliar() {
    let rascunho;
    try {
        const salvo = sessionStorage.getItem("elian:rascunho-orcamento");
        if (salvo) rascunho = JSON.parse(salvo);
    } catch { return; }
    const usuarioId = usuarioAtualLocal()?.id;
    if (!usuarioId || rascunho?.usuarioId !== usuarioId || !Array.isArray(rascunho.campos)) return;

    abrirModalOrcamento();
    orcamentoEditandoId = rascunho.orcamentoEditandoId;
    if (orcamentoEditandoId) {
        document.querySelector("#modalOrcamento .modal-title").textContent = "Editar Orçamento";
    }
    for (const [id, valor] of rascunho.campos) {
        const campo = document.getElementById(id);
        if (!campo || campo.form !== formOrcamento) continue;
        if (campo.type === "checkbox") campo.checked = Boolean(valor);
        else campo.value = valor;
    }
    const clienteId = Number(document.getElementById("clienteId").value);
    if (clienteId) selecionarClienteOrcamento(clienteId);
    itensOrcamento = rascunho.itensOrcamento || [];
    custosInternos = rascunho.custosInternos || [];
    renderizarItens();
    renderizarCustosInternos();
    calcularTotais();
    orcamentoAlterado = true;
    return true;
}

async function atualizarCatalogoOrcamento() {
    if (atualizandoCatalogoOrcamento) return;

    atualizandoCatalogoOrcamento = true;

    try {
        await Promise.all([carregarProdutos(), carregarServicos()]);
        catalogoOrcamentoPrecisaAtualizar = false;
        renderizarCatalogoItensOrcamento();
        renderizarItensPendentesSelecao();
    } catch (erro) {
        console.error("Erro ao atualizar catálogo do orçamento:", erro);
        mostrarMensagem("Não foi possível atualizar a lista de produtos e serviços.");
    } finally {
        atualizandoCatalogoOrcamento = false;
    }
}

async function carregarServicos() {
    try {
        const resposta = await get("/servicos");
        if (!resposta?.sucesso) return;
        servicos = resposta.servicos || [];
        renderizarCatalogoItensOrcamento();
    } catch (erro) {
        console.error(erro);
    }
}

async function carregarClientes() {
    try {
        const resposta = await get("/clientes");

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao carregar clientes."
            );

            return;
        }

        clientes = resposta.clientes || [];

        preencherSelectClientes();
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao carregar clientes.");
    }
}

function textoClienteOrcamento(valor) {
    return String(valor ?? "").trim();
}

function somenteDigitosClienteOrcamento(valor) {
    return textoClienteOrcamento(valor).replace(/\D/g, "");
}

function documentoTecnicoSacMaisClienteOrcamento(valor) {
    return /^SACMAIS-/i.test(textoClienteOrcamento(valor));
}

function nomeValidoClienteOrcamento(nome) {
    const valor = textoClienteOrcamento(nome);

    if (!valor || valor === "-" || valor === ".") {
        return false;
    }

    if (/^\+?[\d\s().-]+$/.test(valor)) {
        return false;
    }

    return /[A-Za-zÀ-ÿ]/.test(valor);
}

function nomeClienteOrcamento(cliente) {
    if (nomeValidoClienteOrcamento(cliente?.nome)) {
        return textoClienteOrcamento(cliente.nome);
    }

    return "Contato SacMais";
}

function formatarDocumentoClienteOrcamento(valor) {
    const original = textoClienteOrcamento(valor);

    if (!original || documentoTecnicoSacMaisClienteOrcamento(original)) {
        return "";
    }

    const digitos = somenteDigitosClienteOrcamento(original);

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

    return "";
}

function formatarTelefoneClienteOrcamento(valor) {
    let digitos = somenteDigitosClienteOrcamento(valor);

    if (!digitos) {
        return "";
    }

    if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) {
        digitos = digitos.slice(2);
    }

    if (digitos.length === 11) {
        return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
    }

    if (digitos.length === 10) {
        return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
    }

    return textoClienteOrcamento(valor);
}

function descricaoClienteSelect(cliente) {
    const nome = nomeClienteOrcamento(cliente);
    const documento = formatarDocumentoClienteOrcamento(cliente?.cpfCnpj);

    // No orçamento exibimos somente o que é dado real do cliente.
    // Identificadores técnicos como SACMAIS-5511999999999 nunca aparecem.
    if (documento) {
        return `${nome} - ${documento}`;
    }

    return nome;
}

function ordenarClientesParaSelect(lista) {
    return [...lista].sort((a, b) => {
        const aTemDocumento = formatarDocumentoClienteOrcamento(a?.cpfCnpj) ? 1 : 0;
        const bTemDocumento = formatarDocumentoClienteOrcamento(b?.cpfCnpj) ? 1 : 0;

        if (aTemDocumento !== bTemDocumento) {
            return bTemDocumento - aTemDocumento;
        }

        return descricaoClienteSelect(a).localeCompare(
            descricaoClienteSelect(b),
            "pt-BR",
            { sensitivity: "base" }
        );
    });
}

function preencherSelectClientes() {
    renderizarClientesRecentesOrcamento();

    if (clienteOrcamentoSelecionadoId) {
        const cliente = clientes.find((item) => Number(item.id) === Number(clienteOrcamentoSelecionadoId));
        if (cliente) selecionarClienteOrcamento(cliente.id, { fecharResultados: true });
    }
}

function normalizarBuscaClienteOrcamento(valor) {
    return textoClienteOrcamento(valor)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
}

function textoBuscaClienteOrcamento(cliente) {
    return normalizarBuscaClienteOrcamento([
        cliente?.id,
        cliente?.nome,
        cliente?.nomeFantasia,
        cliente?.cpfCnpj,
        formatarDocumentoClienteOrcamento(cliente?.cpfCnpj),
        cliente?.telefone,
        cliente?.celular,
        cliente?.email
    ].filter(Boolean).join(" "));
}

function clientesRecentesOrcamento() {
    return [...clientes]
        .filter((cliente) => cliente?.ativo !== false)
        .sort((a, b) => {
            const dataA = new Date(a?.criadoEm || 0).getTime();
            const dataB = new Date(b?.criadoEm || 0).getTime();

            if (dataA !== dataB) {
                return dataB - dataA;
            }

            return Number(b?.id || 0) - Number(a?.id || 0);
        })
        .slice(0, 8);
}

function renderizarClientesRecentesOrcamento() {
    const container = document.getElementById("clientesRecentesOrcamento");
    if (!container) return;

    const recentes = clientesRecentesOrcamento();

    container.innerHTML = recentes.length
        ? recentes.map((cliente) => `
            <button
                type="button"
                class="btn btn-light btn-sm"
                onclick="selecionarClienteOrcamento(${cliente.id})"
                title="${escaparHtml(descricaoClienteSelect(cliente))}">
                <i class="fas fa-clock-rotate-left"></i>
                #${cliente.id} ${escaparHtml(nomeClienteOrcamento(cliente))}
            </button>
        `).join("")
        : '<small style="color:#94a3b8;">Os clientes cadastrados ou usados recentemente aparecerão aqui.</small>';
}

function pesquisarClienteOrcamento() {
    const input = document.getElementById("pesquisaClienteOrcamento");
    const resultados = document.getElementById("resultadosClienteOrcamento");
    if (!input || !resultados) return;

    const termo = normalizarBuscaClienteOrcamento(input.value);
    const termoDigitos = somenteDigitosClienteOrcamento(input.value);

    let lista = termo
        ? clientes.filter((cliente) => {
            const texto = textoBuscaClienteOrcamento(cliente);
            const documento = somenteDigitosClienteOrcamento(cliente?.cpfCnpj);
            const telefone = somenteDigitosClienteOrcamento(cliente?.telefone || cliente?.celular);
            return texto.includes(termo)
                || String(cliente.id) === termo.replace(/^#/, "")
                || (termoDigitos && (documento.includes(termoDigitos) || telefone.includes(termoDigitos)));
        })
        : clientesRecentesOrcamento();

    lista = lista.slice(0, 12);

    resultados.innerHTML = lista.length
        ? lista.map((cliente) => {
            const documento = formatarDocumentoClienteOrcamento(cliente?.cpfCnpj);
            const telefone = formatarTelefoneClienteOrcamento(cliente?.telefone || cliente?.celular);
            return `
                <button type="button" onclick="selecionarClienteOrcamento(${cliente.id})"
                    style="display:block;width:100%;border:0;border-bottom:1px solid #f1f5f9;background:#fff;padding:11px 13px;text-align:left;cursor:pointer;">
                    <strong>#${cliente.id} — ${escaparHtml(nomeClienteOrcamento(cliente))}</strong>
                    <div style="font-size:12px;color:#64748b;margin-top:3px;">
                        ${[documento, telefone, cliente.email].filter(Boolean).map(escaparHtml).join(" • ") || "Cadastro sem documento/telefone informado"}
                    </div>
                </button>
            `;
        }).join("")
        : '<div style="padding:14px;color:#64748b;">Nenhum cliente encontrado.</div>';

    resultados.style.display = "block";
}

function selecionarClienteOrcamento(id, opcoes = {}) {
    const cliente = clientes.find((item) => Number(item.id) === Number(id));
    if (!cliente) return;

    clienteOrcamentoSelecionadoId = Number(cliente.id);

    const hidden = document.getElementById("clienteId");
    const input = document.getElementById("pesquisaClienteOrcamento");
    const resultados = document.getElementById("resultadosClienteOrcamento");

    if (hidden) hidden.value = cliente.id;
    if (input) input.value = `#${cliente.id} — ${descricaoClienteSelect(cliente)}`;
    if (resultados && opcoes.fecharResultados !== false) resultados.style.display = "none";

    orcamentoAlterado = true;
}

function limparClienteOrcamento() {
    clienteOrcamentoSelecionadoId = null;
    const hidden = document.getElementById("clienteId");
    const input = document.getElementById("pesquisaClienteOrcamento");
    const resultados = document.getElementById("resultadosClienteOrcamento");
    if (hidden) hidden.value = "";
    if (input) input.value = "";
    if (resultados) resultados.style.display = "none";
}

function abrirCadastroClienteOrcamento() {
    if (typeof window.temPermissao === "function" && !window.temPermissao("clientes.criar")) {
        return mostrarMensagem("Seu usuário não possui permissão para cadastrar clientes.");
    }

    const novaAba = window.open("clientes.html?novo=1&origem=orcamento", "_blank");
    if (!novaAba) {
        return mostrarMensagem("O navegador bloqueou a nova aba. Libere pop-ups e tente novamente.");
    }

    clienteOrcamentoPrecisaAtualizar = true;
}

async function carregarProdutos() {
    try {
        const resposta = await get("/produtos");

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao carregar produtos."
            );
            return;
        }

        produtos = resposta.produtos || [];
        renderizarCatalogoItensOrcamento();
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao carregar produtos.");
    }
}

async function carregarOrcamentos() {
    try {
        const resposta = await get("/orcamentos");

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao carregar orçamentos."
            );

            return;
        }

        orcamentos = resposta.orcamentos || [];

        renderizarTabelaOrcamentos(orcamentos);
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao carregar orçamentos.");
    }
}

function statusOrcamentoInfo(status) {
    const mapa = {
        RASCUNHO: { texto: "Rascunho", classe: "badge-warning" },
        ENVIADO: { texto: "Enviado", classe: "badge-info" },
        APROVADO: { texto: "Aprovado / venda gerada", classe: "badge-success" },
        REJEITADO: { texto: "Rejeitado", classe: "badge-danger" },
        CANCELADO: { texto: "Cancelado", classe: "badge-danger" },
        VENCIDO: { texto: "Vencido", classe: "badge-secondary" }
    };
    return mapa[status] || { texto: status || "Rascunho", classe: "badge-secondary" };
}

function renderizarTabelaOrcamentos(lista) {
    const tbody = document.getElementById("tabelaOrcamentos");
    tbody.innerHTML = "";

    if (!lista.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">Nenhum orçamento cadastrado.</td></tr>';
        return;
    }

    lista.forEach((orcamento) => {
        const st = statusOrcamentoInfo(orcamento.status);
        const podeEditar = !["APROVADO", "CANCELADO"].includes(orcamento.status);
        const podeAprovar = orcamento.itens?.length > 0 && !orcamento.venda && !["APROVADO", "CANCELADO", "REJEITADO", "VENCIDO"].includes(orcamento.status);
        const linha = document.createElement("tr");
        linha.innerHTML = `
            <td><strong>#${String(orcamento.numero).padStart(5, "0")}</strong></td>
            <td>${escaparHtml(orcamento.cliente?.nome || "-")}</td>
            <td>${data(orcamento.criadoEm)}</td>
            <td><strong>${moeda(orcamento.total)}</strong></td>
            <td><span class="badge ${st.classe}">${st.texto}</span></td>
            <td><div class="table-actions">
                <button type="button" class="btn btn-light" onclick="visualizarOrcamento(${orcamento.id})" title="Visualizar"><i class="fas fa-eye"></i></button>
                <button type="button" class="btn btn-light" onclick="gerarPdfOrcamento(${orcamento.id})" title="Gerar PDF"><i class="fas fa-file-pdf"></i></button>
                ${podeAprovar ? `<button type="button" class="btn btn-success" onclick="abrirModalAprovacao(${orcamento.id})" title="Aprovar e gerar venda"><i class="fas fa-check"></i></button>` : ""}
                ${podeEditar ? `<button type="button" class="btn btn-warning" onclick="editarOrcamento(${orcamento.id})" title="Editar"><i class="fas fa-edit"></i></button>` : ""}
                ${podeEditar ? `<button type="button" class="btn btn-danger" onclick="excluirOrcamento(${orcamento.id})" title="Excluir"><i class="fas fa-trash"></i></button>` : ""}
            </div></td>`;
        tbody.appendChild(linha);
    });
}

function abrirModalOrcamento() {
    orcamentoEditandoId = null;
    itensOrcamento = [];
    custosInternos = [];

    formOrcamento.reset();
    limparClienteOrcamento();
    renderizarClientesRecentesOrcamento();

    document.getElementById("numero").value =
        "Gerado automaticamente";

    document.getElementById("desconto").value = 0;
    document.getElementById("frete").value = 0;
    document.getElementById("outrasDespesas").value = 0;

    document.querySelector(
        "#modalOrcamento .modal-title"
    ).textContent = "Novo Orçamento";

    renderizarItens();
    renderizarCustosInternos();
    calcularTotais();

    orcamentoAlterado = false;
    modalOrcamento.classList.add("active");
}

async function fecharModalOrcamento(forcar = false) {
    if (
        modalOrcamento.classList.contains("active") &&
        orcamentoAlterado &&
        !forcar
    ) {
        const confirmou = await confirmarAcao(
            "Existem alterações não salvas neste orçamento. Deseja sair e perder essas alterações?"
        );
        if (!confirmou) return false;
    }

    modalOrcamento.classList.remove("active");
    try { sessionStorage.removeItem("elian:rascunho-orcamento"); } catch {}
    formOrcamento.reset();

    orcamentoEditandoId = null;
    itensOrcamento = [];
    custosInternos = [];
    orcamentoAlterado = false;

    renderizarItens();
    renderizarCustosInternos();
    calcularTotais();
    return true;
}

function abrirModalProduto() {
    if (!produtos.length && !servicos.length) {
        mostrarMensagem(
            "Cadastre ao menos um produto ou serviço antes de criar o orçamento."
        );
        return;
    }

    itensPendentesSelecao = [];

    const pesquisa = document.getElementById("pesquisaCatalogoOrcamento");
    const filtro = document.getElementById("filtroTipoCatalogoOrcamento");
    const selecionarTodos = document.getElementById("selecionarTodosCatalogoOrcamento");

    if (pesquisa) pesquisa.value = "";
    if (filtro) filtro.value = "TODOS";
    if (selecionarTodos) selecionarTodos.checked = false;

    renderizarCatalogoItensOrcamento();
    renderizarItensPendentesSelecao();

    modalSelecionarProduto.classList.add("active");
}

function fecharModalProduto() {
    modalSelecionarProduto.classList.remove("active");
    itensPendentesSelecao = [];

    const selecionarTodos = document.getElementById("selecionarTodosCatalogoOrcamento");
    if (selecionarTodos) selecionarTodos.checked = false;

    renderizarItensPendentesSelecao();
}

function chaveCatalogoItem(tipo, variacaoId) {
    return `${tipo}:${Number(variacaoId)}`;
}

function listarOpcoesCatalogoOrcamento() {
    const opcoes = [];

    produtos
        .filter((produto) => produto?.ativo !== false)
        .forEach((produto) => {
            (produto.variacoes || [])
                .filter((variacao) => variacao?.ativo !== false)
                .forEach((variacao) => {
                    opcoes.push({
                        chave: chaveCatalogoItem("PRODUTO", variacao.id),
                        tipo: "PRODUTO",
                        produtoId: produto.id,
                        variacaoProdutoId: variacao.id,
                        produto: produto.nome || "Produto sem nome",
                        codigo: (variacao.padrao ? produto.codigo : variacao.sku || produto.codigo) || "",
                        sku: variacao.sku || "",
                        descricao: [variacao.tamanho, variacao.saida]
                            .filter(Boolean)
                            .join(" | ") || "Padrão",
                        quantidade: 1,
                        valorUnitario: Number(variacao.precoVenda || 0),
                        custoUnitario: Number(variacao.precoCusto || 0)
                    });
                });
        });

    servicos
        .filter((servico) => servico?.ativo !== false)
        .forEach((servico) => {
            (servico.variacoes || [])
                .filter((variacao) => variacao?.ativo !== false)
                .forEach((variacao) => {
                    opcoes.push({
                        chave: chaveCatalogoItem("SERVICO", variacao.id),
                        tipo: "SERVICO",
                        servicoId: servico.id,
                        variacaoServicoId: variacao.id,
                        produto: servico.nome || "Serviço sem nome",
                        codigo: variacao.codigo || servico.codigo || "",
                        sku: variacao.codigo || "",
                        descricao: variacao.descricao || "Padrão",
                        quantidade: 1,
                        valorUnitario: Number(variacao.precoVenda || 0),
                        custoUnitario: Number(variacao.precoCusto || 0)
                    });
                });
        });

    return opcoes.sort((a, b) => {
        const porNome = String(a.produto).localeCompare(
            String(b.produto),
            "pt-BR",
            { sensitivity: "base" }
        );

        if (porNome !== 0) return porNome;

        return String(a.descricao || "").localeCompare(
            String(b.descricao || ""),
            "pt-BR",
            { sensitivity: "base" }
        );
    });
}

function chaveProdutosFixados() {
    const usuario = usuarioAtualLocal();
    return `elian:produtos-fixados:${usuario?.empresaId || ""}:${usuario?.id || ""}`;
}

function produtosFixados() {
    try {
        const itens = JSON.parse(localStorage.getItem(chaveProdutosFixados()) || "[]");
        return Array.isArray(itens) ? itens.filter(Number.isSafeInteger) : [];
    } catch {
        return [];
    }
}

function alternarProdutoFixado(id) {
    const ids = produtosFixados();
    if (!ids.includes(id) && ids.length >= 5) return mostrarMensagem("Você pode fixar até cinco produtos.");
    const novos = ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
    try {
        localStorage.setItem(chaveProdutosFixados(), JSON.stringify(novos));
        renderizarCatalogoItensOrcamento();
    } catch {
        mostrarMensagem("Não foi possível salvar o favorito neste navegador.");
    }
}

function obterOpcoesCatalogoFiltradas() {
    const pesquisa = String(
        document.getElementById("pesquisaCatalogoOrcamento")?.value || ""
    )
        .trim()
        .toLowerCase();

    const filtro = document.getElementById("filtroTipoCatalogoOrcamento")?.value || "TODOS";

    const fixados = produtosFixados();
    const recentes = filtro === "PRODUTO_RECENTE" ? ultimosVendidosOrcamento.produtos || []
        : filtro === "SERVICO_RECENTE" ? ultimosVendidosOrcamento.servicos || [] : [];
    const opcoes = listarOpcoesCatalogoOrcamento().filter((opcao) => {
        if (filtro === "FAVORITOS" && !fixados.includes(opcao.variacaoProdutoId)) return false;
        if (filtro === "PRODUTO_RECENTE" && !recentes.includes(opcao.variacaoProdutoId)) return false;
        if (filtro === "SERVICO_RECENTE" && !recentes.includes(opcao.variacaoServicoId)) return false;
        if (["PRODUTO", "SERVICO"].includes(filtro) && opcao.tipo !== filtro) return false;

        if (!pesquisa) return true;

        const texto = [
            opcao.produto,
            opcao.descricao,
            opcao.codigo,
            opcao.tipo === "SERVICO" ? "serviço servico" : "produto material"
        ]
            .join(" ")
            .toLowerCase();

        return texto.includes(pesquisa);
    });
    const ordem = filtro.endsWith("_RECENTE") ? recentes : fixados;
    const posicao = opcao => {
        const indice = ordem.indexOf(opcao.variacaoProdutoId ?? opcao.variacaoServicoId);
        return indice < 0 || (!filtro.endsWith("_RECENTE") && opcao.tipo === "SERVICO") ? Infinity : indice;
    };
    return opcoes.sort((a, b) => posicao(a) === posicao(b) ? 0 : posicao(a) - posicao(b));
}

function itemPendentePorChave(chave) {
    return itensPendentesSelecao.find(
        (item) => chaveCatalogoItem(
            item.tipo,
            item.tipo === "SERVICO"
                ? item.variacaoServicoId
                : item.variacaoProdutoId
        ) === chave
    );
}

function escaparAtributoCatalogo(valor) {
    return escaparHtml(String(valor ?? "")).replace(/"/g, "&quot;");
}

function renderizarCatalogoItensOrcamento() {
    const tbody = document.getElementById("catalogoItensOrcamento");
    const contador = document.getElementById("contadorCatalogoOrcamento");

    if (!tbody) return;

    const opcoes = obterOpcoesCatalogoFiltradas();

    if (contador) {
        contador.textContent = `${opcoes.length} opção(ões) disponível(is)`;
    }

    if (!opcoes.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-muted">
                    Nenhum produto ou serviço encontrado para este filtro.
                </td>
            </tr>
        `;
        return;
    }

    const fixados = produtosFixados();
    tbody.innerHTML = opcoes.map((opcao) => {
        const selecionado = itemPendentePorChave(opcao.chave);
        const quantidade = Number(selecionado?.quantidade ?? 1);
        const valorUnitario = Number(
            selecionado?.valorUnitario ?? opcao.valorUnitario ?? 0
        );

        return `
            <tr data-catalogo-item="${escaparAtributoCatalogo(opcao.chave)}">
                <td style="width:46px;text-align:center;">
                    <input
                        type="checkbox"
                        aria-label="Selecionar ${escaparAtributoCatalogo(opcao.produto)}"
                        ${selecionado ? "checked" : ""}
                        onchange="alternarSelecaoCatalogoOrcamento('${opcao.tipo}', ${opcao.tipo === "SERVICO" ? opcao.variacaoServicoId : opcao.variacaoProdutoId}, this.checked)">
                </td>
                <td>
                    <strong>${escaparHtml(opcao.produto)}</strong>
                    ${opcao.tipo === "PRODUTO" ? `<button type="button" class="btn btn-light btn-sm"
                        aria-pressed="${fixados.includes(opcao.variacaoProdutoId)}"
                        aria-label="${fixados.includes(opcao.variacaoProdutoId) ? "Desafixar" : "Fixar"} ${escaparAtributoCatalogo(opcao.produto)}"
                        onclick="alternarProdutoFixado(${opcao.variacaoProdutoId})">${fixados.includes(opcao.variacaoProdutoId) ? "★" : "☆"}</button>` : ""}
                    <small class="d-block text-muted">${opcao.tipo === "SERVICO" ? "Serviço" : "Produto"}</small>
                </td>
                <td>${escaparHtml(opcao.descricao || "Padrão")}</td>
                <td>${escaparHtml(opcao.codigo || "-")}</td>
                <td style="width:110px;">
                    <input
                        type="number"
                        min="0.5"
                        step="0.5"
                        class="form-control"
                        data-catalogo-quantidade="${escaparAtributoCatalogo(opcao.chave)}"
                        value="${quantidade}"
                        onchange="alterarCampoCatalogoOrcamento('${opcao.chave}', 'quantidade', this.value)">
                </td>
                <td style="width:140px;">
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        class="form-control"
                        data-catalogo-valor="${escaparAtributoCatalogo(opcao.chave)}"
                        value="${valorUnitario.toFixed(2)}"
                        onchange="alterarCampoCatalogoOrcamento('${opcao.chave}', 'valorUnitario', this.value)">
                </td>
                <td style="width:130px;"><strong>${moeda(quantidade * valorUnitario)}</strong></td>
            </tr>
        `;
    }).join("");

    atualizarCheckboxSelecionarTodosCatalogo();
}

function lerCamposLinhaCatalogo(chave, opcao) {
    const quantidadeInput = document.querySelector(
        `[data-catalogo-quantidade="${CSS.escape(chave)}"]`
    );
    const valorInput = document.querySelector(
        `[data-catalogo-valor="${CSS.escape(chave)}"]`
    );

    const quantidade = Number(quantidadeInput?.value ?? 1);
    const valorUnitario = Number(valorInput?.value ?? opcao.valorUnitario ?? 0);

    return {
        quantidade: Number.isFinite(quantidade) && quantidade > 0 ? quantidade : 1,
        valorUnitario: Number.isFinite(valorUnitario) && valorUnitario >= 0
            ? valorUnitario
            : Number(opcao.valorUnitario || 0)
    };
}

function transformarOpcaoCatalogoEmItem(opcao, quantidade, valorUnitario) {
    return {
        tipo: opcao.tipo,
        ...(opcao.tipo === "SERVICO"
            ? {
                servicoId: opcao.servicoId,
                variacaoServicoId: opcao.variacaoServicoId
            }
            : {
                produtoId: opcao.produtoId,
                variacaoProdutoId: opcao.variacaoProdutoId
            }),
        produto: opcao.produto,
        sku: opcao.sku,
        descricao: opcao.descricao,
        quantidade,
        valorUnitario,
        custoUnitario: Number(opcao.custoUnitario || 0),
        observacao: "",
        total: quantidade * valorUnitario
    };
}

function alternarSelecaoCatalogoOrcamento(tipo, variacaoId, marcado) {
    const chave = chaveCatalogoItem(tipo, variacaoId);
    const opcao = listarOpcoesCatalogoOrcamento().find(
        (item) => item.chave === chave
    );

    if (!opcao) return;

    const indiceExistente = itensPendentesSelecao.findIndex(
        (item) => chaveCatalogoItem(
            item.tipo,
            item.tipo === "SERVICO"
                ? item.variacaoServicoId
                : item.variacaoProdutoId
        ) === chave
    );

    if (!marcado) {
        if (indiceExistente >= 0) itensPendentesSelecao.splice(indiceExistente, 1);
        renderizarItensPendentesSelecao();
        atualizarCheckboxSelecionarTodosCatalogo();
        return;
    }

    const { quantidade, valorUnitario } = lerCamposLinhaCatalogo(chave, opcao);
    const novoItem = transformarOpcaoCatalogoEmItem(
        opcao,
        quantidade,
        valorUnitario
    );

    if (indiceExistente >= 0) {
        itensPendentesSelecao[indiceExistente] = novoItem;
    } else {
        itensPendentesSelecao.push(novoItem);
    }

    renderizarItensPendentesSelecao();
    atualizarCheckboxSelecionarTodosCatalogo();
}

function alterarCampoCatalogoOrcamento(chave, campo, valor) {
    const item = itemPendentePorChave(chave);
    if (!item) {
        renderizarCatalogoItensOrcamento();
        return;
    }

    const numero = Number(valor);

    if (campo === "quantidade") {
        if (!Number.isFinite(numero) || numero <= 0) {
            mostrarMensagem("Informe uma quantidade válida.");
            renderizarCatalogoItensOrcamento();
            return;
        }
        item.quantidade = numero;
    }

    if (campo === "valorUnitario") {
        if (!Number.isFinite(numero) || numero < 0) {
            mostrarMensagem("Informe um valor unitário válido.");
            renderizarCatalogoItensOrcamento();
            return;
        }
        item.valorUnitario = numero;
    }

    item.total = Number(item.quantidade) * Number(item.valorUnitario);

    renderizarItensPendentesSelecao();
    renderizarCatalogoItensOrcamento();
}

function alternarTodosCatalogoOrcamento(marcado) {
    const opcoes = obterOpcoesCatalogoFiltradas();

    opcoes.forEach((opcao) => {
        const existente = itemPendentePorChave(opcao.chave);

        if (!marcado) {
            if (!existente) return;

            itensPendentesSelecao = itensPendentesSelecao.filter(
                (item) => chaveCatalogoItem(
                    item.tipo,
                    item.tipo === "SERVICO"
                        ? item.variacaoServicoId
                        : item.variacaoProdutoId
                ) !== opcao.chave
            );
            return;
        }

        if (existente) return;

        const { quantidade, valorUnitario } = lerCamposLinhaCatalogo(
            opcao.chave,
            opcao
        );

        itensPendentesSelecao.push(
            transformarOpcaoCatalogoEmItem(
                opcao,
                quantidade,
                valorUnitario
            )
        );
    });

    renderizarCatalogoItensOrcamento();
    renderizarItensPendentesSelecao();
}

function atualizarCheckboxSelecionarTodosCatalogo() {
    const checkbox = document.getElementById("selecionarTodosCatalogoOrcamento");
    if (!checkbox) return;

    const opcoes = obterOpcoesCatalogoFiltradas();

    if (!opcoes.length) {
        checkbox.checked = false;
        checkbox.indeterminate = false;
        return;
    }

    const selecionados = opcoes.filter(
        (opcao) => Boolean(itemPendentePorChave(opcao.chave))
    ).length;

    checkbox.checked = selecionados === opcoes.length;
    checkbox.indeterminate = selecionados > 0 && selecionados < opcoes.length;
}

function renderizarItensPendentesSelecao() {
    const tbody = document.getElementById("tabelaItensSelecionados");
    const contador = document.getElementById("contadorItensSelecionados");
    const botaoConfirmar = document.getElementById("btnConfirmarItensSelecionados");

    if (contador) {
        const totalUnidades = itensPendentesSelecao.reduce(
            (soma, item) => soma + Number(item.quantidade || 0),
            0
        );
        contador.textContent = `${itensPendentesSelecao.length} item(ns) selecionado(s) • ${totalUnidades} unidade(s)`;
    }

    if (botaoConfirmar) {
        botaoConfirmar.disabled = !itensPendentesSelecao.length;
        botaoConfirmar.innerHTML = `<i class="fas fa-check"></i> Confirmar ${itensPendentesSelecao.length || ""} item(ns)`;
    }

    if (!tbody) return;

    if (!itensPendentesSelecao.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-muted">
                    Marque os produtos e serviços desejados na lista acima.
                    Você pode selecionar vários antes de confirmar.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = itensPendentesSelecao.map((item, index) => `
        <tr>
            <td>
                <strong>${escaparHtml(item.produto)}</strong>
                <small class="d-block text-muted">${item.tipo === "SERVICO" ? "Serviço" : "Produto"}</small>
            </td>
            <td>${escaparHtml(item.descricao || item.sku || "-")}</td>
            <td>${Number(item.quantidade)}</td>
            <td>${moeda(item.valorUnitario)}</td>
            <td><strong>${moeda(item.total)}</strong></td>
            <td style="width:70px;">
                <button
                    type="button"
                    class="btn btn-danger"
                    onclick="removerItemPendenteSelecao(${index})"
                    title="Remover da seleção">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>
    `).join("");
}

function removerItemPendenteSelecao(index) {
    itensPendentesSelecao.splice(index, 1);
    renderizarItensPendentesSelecao();
    renderizarCatalogoItensOrcamento();
}

function confirmarItensSelecionados() {
    if (!itensPendentesSelecao.length) {
        return mostrarMensagem(
            "Selecione pelo menos um produto ou serviço antes de confirmar."
        );
    }

    itensPendentesSelecao.forEach((novoItem) => {
        const existente = itensOrcamento.find((item) =>
            novoItem.tipo === "SERVICO"
                ? item.tipo === "SERVICO" &&
                    item.variacaoServicoId === novoItem.variacaoServicoId
                : item.tipo !== "SERVICO" &&
                    item.variacaoProdutoId === novoItem.variacaoProdutoId
        );

        if (existente) {
            existente.quantidade =
                Number(existente.quantidade) +
                Number(novoItem.quantidade);
            existente.valorUnitario = Number(novoItem.valorUnitario);
            existente.custoUnitario = Number(novoItem.custoUnitario || 0);
            existente.total =
                existente.quantidade * existente.valorUnitario;
        } else {
            itensOrcamento.push({ ...novoItem });
        }
    });

    const totalAdicionados = itensPendentesSelecao.length;
    itensPendentesSelecao = [];

    modalSelecionarProduto.classList.remove("active");
    orcamentoAlterado = true;
    renderizarItensPendentesSelecao();
    renderizarItens();
    calcularTotais();

    mostrarMensagem(
        totalAdicionados === 1
            ? "1 item adicionado ao orçamento."
            : `${totalAdicionados} itens adicionados ao orçamento.`
    );
}

function filtrarOrcamentos() {
    const pesquisa = document
        .getElementById("pesquisa")
        .value
        .trim()
        .toLowerCase();

    if (!pesquisa) {
        renderizarTabelaOrcamentos(orcamentos);
        return;
    }

    const filtrados = orcamentos.filter((orcamento) => {
        const numeroOrcamento = String(
            orcamento.numero || ""
        ).toLowerCase();

        const nomeCliente = String(
            orcamento.cliente?.nome || ""
        ).toLowerCase();

        const cpfCnpj = String(
            orcamento.cliente?.cpfCnpj || ""
        ).toLowerCase();

        return (
            numeroOrcamento.includes(pesquisa) ||
            nomeCliente.includes(pesquisa) ||
            cpfCnpj.includes(pesquisa)
        );
    });

    renderizarTabelaOrcamentos(filtrados);
}

function renderizarItens() {

    const tbody =
        document.getElementById("tabelaItens");

    tbody.innerHTML = "";

    if (!itensOrcamento.length) {

        tbody.innerHTML = `

            <tr>

                <td colspan="7" class="text-center">

                    Nenhum item adicionado.

                </td>

            </tr>

        `;

        return;

    }

    itensOrcamento.forEach((item, index) => {

        tbody.innerHTML += `

            <tr>

                <td>

                    <strong>

                        ${escaparHtml(item.produto)}

                    </strong>

                    <small class="d-block text-muted">${item.tipo === "SERVICO" ? "Serviço" : "Material"}</small>

                </td>

                <td>

                    ${escaparHtml(

            item.descricao ||

            item.sku

        )}

                </td>

                <td>

                    <input

                        type="number"

                        class="form-control"

                        min="0.5"

                        step="0.5"

                        value="${item.quantidade}"

                        onchange="alterarQuantidade(

                            ${index},

                            this.value

                        )">

                </td>

                <td>

                    <input

                        type="number"

                        class="form-control"

                        min="0"

                        step="0.01"

                        value="${item.valorUnitario}"

                        onchange="alterarValor(

                            ${index},

                            this.value

                        )">

                </td>

                <td>
                    <input
                        type="text"
                        class="form-control"
                        maxlength="500"
                        placeholder="Ex.: conferir medida / separar branco"
                        value="${escaparAtributoCatalogo(item.observacao || "")}"
                        oninput="alterarObservacaoItem(${index}, this.value)">
                </td>

                <td>

                    <strong>

                        ${moeda(item.total)}

                    </strong>

                </td>

                <td>

                    <button

                        class="btn btn-danger"

                        onclick="removerItem(

                            ${index}

                        )">

                        <i class="fas fa-trash"></i>

                    </button>

                </td>

            </tr>

        `;

    });

}

function alterarQuantidade(index, valor) {

    const quantidade = Number(valor);

    if (quantidade <= 0) {

        return;

    }

    itensOrcamento[index].quantidade = quantidade;

    itensOrcamento[index].total =

        quantidade *

        itensOrcamento[index].valorUnitario;

    orcamentoAlterado = true;
    renderizarItens();

    calcularTotais();

}

function alterarValor(index, valor) {

    const unitario = Number(valor);

    if (unitario < 0) {

        return;

    }

    itensOrcamento[index].valorUnitario = unitario;

    itensOrcamento[index].total =

        unitario *

        itensOrcamento[index].quantidade;

    orcamentoAlterado = true;
    renderizarItens();

    calcularTotais();

}

function alterarObservacaoItem(index, valor) {
    if (!itensOrcamento[index]) return;
    itensOrcamento[index].observacao = String(valor || "").slice(0, 500);
    orcamentoAlterado = true;
}

function removerItem(index) {

    itensOrcamento.splice(index, 1);
    orcamentoAlterado = true;

    renderizarItens();

    calcularTotais();

}

function adicionarCustoInterno() {
    custosInternos.push({
        categoria: "MATERIAL",
        descricao: "",
        quantidade: 1,
        valorUnitario: 0,
        total: 0
    });

    orcamentoAlterado = true;
    renderizarCustosInternos();
    calcularTotais();
}

function renderizarCustosInternos() {
    const tbody = document.getElementById("tabelaCustosInternos");
    if (!tbody) return;

    tbody.innerHTML = "";

    if (!custosInternos.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center">
                    Nenhum custo interno. Ex.: areia, cimento, combustível, pedágio.
                </td>
            </tr>
        `;
        return;
    }

    custosInternos.forEach((custo, index) => {
        const total = Number(custo.quantidade || 0) * Number(custo.valorUnitario || 0);
        custo.total = total;

        const linha = document.createElement("tr");
        linha.innerHTML = `
            <td>
                <select class="form-control" onchange="alterarCustoInterno(${index}, 'categoria', this.value)">
                    <option value="MATERIAL" ${custo.categoria === "MATERIAL" ? "selected" : ""}>Material</option>
                    <option value="COMBUSTIVEL" ${custo.categoria === "COMBUSTIVEL" ? "selected" : ""}>Combustível</option>
                    <option value="FRETE" ${custo.categoria === "FRETE" ? "selected" : ""}>Frete / deslocamento</option>
                    <option value="MAO_DE_OBRA" ${custo.categoria === "MAO_DE_OBRA" ? "selected" : ""}>Mão de obra</option>
                    <option value="OUTRO" ${custo.categoria === "OUTRO" ? "selected" : ""}>Outro</option>
                </select>
            </td>
            <td>
                <input class="form-control" value="${escaparHtml(custo.descricao || "")}" placeholder="Ex.: Areia" oninput="alterarCustoInterno(${index}, 'descricao', this.value)">
            </td>
            <td>
                <input type="number" class="form-control" min="0.5" step="0.5" value="${Number(custo.quantidade || 1)}" onchange="alterarCustoInterno(${index}, 'quantidade', this.value)">
            </td>
            <td>
                <input type="number" class="form-control" min="0" step="0.01" value="${Number(custo.valorUnitario || 0)}" onchange="alterarCustoInterno(${index}, 'valorUnitario', this.value)">
            </td>
            <td><strong>${moeda(total)}</strong></td>
            <td>
                <button type="button" class="btn btn-danger" onclick="removerCustoInterno(${index})" title="Remover custo">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        `;
        tbody.appendChild(linha);
    });
}

function alterarCustoInterno(index, campo, valor) {
    if (!custosInternos[index]) return;

    if (["quantidade", "valorUnitario"].includes(campo)) {
        custosInternos[index][campo] = Number(valor) || 0;
    } else {
        custosInternos[index][campo] = valor;
    }

    custosInternos[index].total =
        Number(custosInternos[index].quantidade || 0) *
        Number(custosInternos[index].valorUnitario || 0);

    if (["quantidade", "valorUnitario"].includes(campo)) {
        renderizarCustosInternos();
    }

    orcamentoAlterado = true;
    calcularTotais();
}

function removerCustoInterno(index) {
    custosInternos.splice(index, 1);
    orcamentoAlterado = true;
    renderizarCustosInternos();
    calcularTotais();
}

function obterCustoInternoTotal() {
    return custosInternos.reduce(
        (total, custo) => total + Number(custo.quantidade || 0) * Number(custo.valorUnitario || 0),
        0
    );
}

function copiarFreteInternoParaOrcamento() {
    const totalFrete = custosInternos
        .filter(custo => custo.categoria === "FRETE")
        .reduce((total, custo) => total + Number(custo.quantidade || 0) * Number(custo.valorUnitario || 0), 0);
    if (!Number.isFinite(totalFrete) || totalFrete <= 0) {
        mostrarMensagem("Adicione um valor em Custos internos → Frete / deslocamento para copiar.");
        return;
    }

    document.getElementById("frete").value = totalFrete.toFixed(2);
    orcamentoAlterado = true;
    calcularTotais();
}

function obterCustoItensTotal() {
    return itensOrcamento.reduce(
        (total, item) => total + Number(item.quantidade || 0) * Number(item.custoUnitario || 0),
        0
    );
}

function calcularTotais() {

    const subtotal = itensOrcamento.reduce(

        (total, item) => total + item.total,

        0

    );

    const desconto =

        Number(

            document.getElementById("desconto").value

        ) || 0;

    const frete =

        Number(

            document.getElementById("frete").value

        ) || 0;

    const outrasDespesas =

        Number(

            document.getElementById("outrasDespesas").value

        ) || 0;

    const total =

        subtotal -

        desconto +

        frete +

        outrasDespesas;

    document.getElementById("subtotal").value =

        subtotal.toFixed(2);

    document.getElementById("valorTotal").innerHTML =

        moeda(total);

    const subtotalItensResumo = document.getElementById("subtotalItensResumo");
    const totalItensResumo = document.getElementById("totalItensResumo");
    if (subtotalItensResumo) subtotalItensResumo.textContent = moeda(subtotal);
    if (totalItensResumo) totalItensResumo.textContent = moeda(total);

    const custoItensTotal = obterCustoItensTotal();
    const custoInternoTotal = obterCustoInternoTotal();
    const lucroEstimado = total - custoItensTotal - custoInternoTotal;

    const campoCustoItens = document.getElementById("custoItensResumo");
    const campoCustoInterno = document.getElementById("custoInternoResumo");
    const campoLucro = document.getElementById("lucroEstimadoResumo");

    if (campoCustoItens) campoCustoItens.textContent = moeda(custoItensTotal);
    if (campoCustoInterno) campoCustoInterno.textContent = moeda(custoInternoTotal);
    if (campoLucro) campoLucro.textContent = moeda(lucroEstimado);

}

async function salvarOrcamento(concluir = false) {

    const eraEdicao = Boolean(orcamentoEditandoId);

    const botao = document.getElementById("btnSalvarOrcamento");
    const botaoConcluir = document.getElementById("btnSalvarEConcluirOrcamento");
    if (botao.disabled) return;

    try {

        const dados = obterDadosFormulario();

        validarOrcamento(dados);
        if (concluir && !dados.itens.length) throw new Error("Adicione pelo menos um produto ou serviço para concluir a venda.");

        botao.disabled = true;
        botaoConcluir.disabled = true;

        botao.innerHTML = `
            <i class="fas fa-spinner fa-spin"></i>
            Salvando...
        `;

        let resposta;

        if (orcamentoEditandoId) {

            resposta = await put(
                `/orcamentos/${orcamentoEditandoId}`,
                dados
            );

        } else {

            resposta = await post(
                "/orcamentos",
                dados
            );

        }

        if (!resposta || !resposta.sucesso) {

            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao salvar orçamento."
            );

            return;

        }

        orcamentoAlterado = false;
        fecharModalOrcamento(true);

        await carregarOrcamentos();
        if (concluir && resposta.orcamento?.id) {
            abrirModalAprovacao(resposta.orcamento.id);
            document.getElementById("faturarAoAprovar").checked = true;
            configurarConclusaoOrcamento();
            return;
        }

        mostrarMensagem(

            eraEdicao

                ? "Orçamento atualizado com sucesso."

                : "Orçamento cadastrado com sucesso."

        );

    } catch (erro) {

        console.error(erro);

        mostrarMensagem(
            erro.message || "Erro ao salvar orçamento."
        );

    } finally {

        botao.disabled = false;
        botaoConcluir.disabled = false;

        botao.innerHTML = `
            <i class="fas fa-save"></i>
            Salvar Orçamento
        `;

    }

}

function obterDadosFormulario() {

    const subtotal = itensOrcamento.reduce(
        (total, item) => total + item.total,
        0
    );

    const desconto =
        Number(
            document.getElementById("desconto").value
        ) || 0;

    const frete =
        Number(
            document.getElementById("frete").value
        ) || 0;

    const outrasDespesas =
        Number(
            document.getElementById("outrasDespesas").value
        ) || 0;

    return {

        clienteId: Number(
            document.getElementById("clienteId").value
        ),

        subtotal,

        desconto,

        frete,

        outrasDespesas,

        total:

            subtotal -

            desconto +

            frete +

            outrasDespesas,

        observacoes:

            document
                .getElementById("observacoes")
                .value
                .trim(),

        custosInternos: custosInternos.map((custo) => ({
            categoria: custo.categoria || "OUTRO",
            descricao: String(custo.descricao || "").trim(),
            quantidade: Number(custo.quantidade || 0),
            valorUnitario: Number(custo.valorUnitario || 0),
            total: Number(custo.quantidade || 0) * Number(custo.valorUnitario || 0)
        })),

        itens: itensOrcamento.map(item => ({

            tipo: item.tipo || "PRODUTO",

            variacaoProdutoId:
                item.tipo === "SERVICO" ? null : item.variacaoProdutoId,

            variacaoServicoId:
                item.tipo === "SERVICO" ? item.variacaoServicoId : null,

            quantidade:
                item.quantidade,

            valorUnitario:
                item.valorUnitario,

            desconto: 0,

            observacao:
                String(item.observacao || "").trim(),

            total:
                item.total

        }))

    };

}

function validarOrcamento(orcamento) {

    if (!orcamento.clienteId) {

        throw new Error(
            "Selecione um cliente."
        );

    }



    orcamento.custosInternos.forEach((custo, index) => {
        // A descrição do custo é opcional. A categoria já identifica o tipo
        // de despesa quando o usuário não precisar detalhar.
        if (custo.quantidade <= 0) {
            throw new Error(`Informe uma quantidade válida no custo interno ${index + 1}.`);
        }
        if (custo.valorUnitario < 0) {
            throw new Error(`Informe um valor válido no custo interno ${index + 1}.`);
        }
    });

}

async function editarOrcamento(id) {

    const resposta = await get(`/orcamentos/${id}`);

    if (!resposta.sucesso) {

        mostrarMensagem(resposta.mensagem);

        return;

    }

    const orcamento = resposta.orcamento;

    orcamentoEditandoId = orcamento.id;

    selecionarClienteOrcamento(orcamento.clienteId, { fecharResultados: true });

    document.getElementById("numero").value =
        orcamento.numero;

    document.getElementById("desconto").value =
        orcamento.desconto;

    document.getElementById("frete").value =
        orcamento.frete;

    document.getElementById("outrasDespesas").value =
        orcamento.outrasDespesas;

    document.getElementById("observacoes").value =
        orcamento.observacoes || "";

    itensOrcamento = [];

    orcamento.itens.forEach(item => {

        if (item.tipo === "SERVICO") {
            itensOrcamento.push({
                tipo: "SERVICO",
                servicoId: item.variacaoServico.servico.id,
                variacaoServicoId: item.variacaoServico.id,
                produto: item.variacaoServico.servico.nome,
                sku: item.variacaoServico.codigo,
                descricao: item.variacaoServico.descricao || "Padrão",
                quantidade: Number(item.quantidade),
                valorUnitario: Number(item.valorUnitario),
                custoUnitario: Number(item.custoUnitario || 0),
                observacao: item.observacao || "",
                total: Number(item.total)
            });
            return;
        }

        itensOrcamento.push({

            tipo: "PRODUTO",

            produtoId:
                item.variacaoProduto.produto.id,

            variacaoProdutoId:
                item.variacaoProduto.id,

            produto:
                item.variacaoProduto.produto.nome,

            sku:
                item.variacaoProduto.sku,

            descricao:

                [

                    item.variacaoProduto.tamanho,

                    item.variacaoProduto.saida

                ]

                    .filter(Boolean)

                    .join(" | "),

            quantidade:
                Number(item.quantidade),

            valorUnitario:
                Number(item.valorUnitario),

            custoUnitario:
                Number(item.custoUnitario || 0),

            observacao:
                item.observacao || "",

            total:
                Number(item.total)

        });

    });

    custosInternos = Array.isArray(orcamento.custosInternos)
        ? orcamento.custosInternos.map((custo) => ({
            categoria: custo.categoria || "OUTRO",
            descricao: custo.descricao || "",
            quantidade: Number(custo.quantidade || 1),
            valorUnitario: Number(custo.valorUnitario || 0),
            total: Number(custo.total || 0)
        }))
        : [];

    renderizarItens();
    renderizarCustosInternos();

    calcularTotais();

    document.querySelector(
        "#modalOrcamento .modal-title"
    ).textContent = "Editar Orçamento";

    orcamentoAlterado = false;
    modalOrcamento.classList.add("active");

}

async function visualizarOrcamento(id) {

    const resposta = await get(`/orcamentos/${id}`);

    if (!resposta.sucesso) {

        mostrarMensagem(resposta.mensagem);

        return;

    }

    const o = resposta.orcamento;

    document.getElementById("viewNumero").value =
        o.numero;

    document.getElementById("viewCliente").value =
        o.cliente.nome;

    document.getElementById("viewStatus").value = statusOrcamentoInfo(o.status).texto;

    document.getElementById("viewObservacoes").value =
        o.observacoes || "";

    document.getElementById("viewTotal").innerHTML =
        moeda(o.total);

    const tbody =
        document.getElementById("viewTabelaItens");

    tbody.innerHTML = "";

    o.itens.forEach(item => {

        const servico = item.tipo === "SERVICO";
        const nome = servico ? item.variacaoServico.servico.nome : item.variacaoProduto.produto.nome;
        const variacao = servico
            ? (item.variacaoServico.descricao || item.variacaoServico.codigo)
            : `${item.variacaoProduto.tamanho || "-"} / ${item.variacaoProduto.saida || "-"}`;

        tbody.innerHTML += `

            <tr>

                <td>${escaparHtml(nome)}</td>

                <td>

                    ${escaparHtml(variacao)}

                </td>

                <td>${item.quantidade}</td>

                <td>${moeda(item.valorUnitario)}</td>

                <td>${escaparHtml(item.observacao || "-")}</td>

                <td>${moeda(item.total)}</td>

            </tr>

        `;

    });

    const custos = Array.isArray(o.custosInternos) ? o.custosInternos : [];
    const tbodyCustos = document.getElementById("viewCustosInternos");
    if (tbodyCustos) {
        tbodyCustos.innerHTML = custos.length
            ? custos.map((custo) => `
                <tr>
                    <td>${escaparHtml(custo.categoria || "OUTRO")}</td>
                    <td>${escaparHtml(custo.descricao || "-")}</td>
                    <td>${Number(custo.quantidade || 0)}</td>
                    <td>${moeda(custo.valorUnitario || 0)}</td>
                    <td>${moeda(custo.total || 0)}</td>
                </tr>
            `).join("")
            : '<tr><td colspan="5" class="text-center">Nenhum custo interno lançado.</td></tr>';
    }

    const viewCustoItens = document.getElementById("viewCustoItens");
    const viewCustoInterno = document.getElementById("viewCustoInterno");
    const viewLucro = document.getElementById("viewLucroEstimado");
    if (viewCustoItens) viewCustoItens.value = moeda(o.custoItensTotal || 0);
    if (viewCustoInterno) viewCustoInterno.value = moeda(o.custoInternoTotal || 0);
    if (viewLucro) viewLucro.value = moeda(o.lucroEstimado || 0);

    orcamentoVisualizadoId = o.id;
    const podeEditar = !["APROVADO", "CANCELADO"].includes(o.status);
    const podeAprovar = o.itens?.length > 0 && !o.venda && !["APROVADO", "CANCELADO", "REJEITADO", "VENCIDO"].includes(o.status);
    document.getElementById("btnEditarOrcamentoView").style.display = podeEditar ? "inline-flex" : "none";
    document.getElementById("btnAprovarOrcamentoView").style.display = podeAprovar ? "inline-flex" : "none";

    document.getElementById("modalVisualizarOrcamento").classList.add("active");

}

function fecharVisualizacaoOrcamento() {

    document
        .getElementById("modalVisualizarOrcamento")
        .classList
        .remove("active");

}

async function excluirOrcamento(id) {

    if (!await confirmarAcao(
        "Deseja realmente excluir este orçamento?"
    )) {

        return;

    }

    try {

        const resposta = await del(
            `/orcamentos/${id}`
        );

        if (!resposta.sucesso) {

            mostrarMensagem(
                resposta.mensagem
            );

            return;

        }

        await carregarOrcamentos();

        mostrarMensagem(
            "Orçamento removido com sucesso."
        );

    } catch (erro) {

        console.error(erro);

        mostrarMensagem(
            "Erro ao excluir orçamento."
        );

    }

}

function editarOrcamentoVisualizado() {
    if (!orcamentoVisualizadoId) return;
    const id = orcamentoVisualizadoId;
    fecharVisualizacaoOrcamento();
    editarOrcamento(id);
}

function abrirAprovacaoOrcamentoVisualizado() {
    if (!orcamentoVisualizadoId) return;
    fecharVisualizacaoOrcamento();
    abrirModalAprovacao(orcamentoVisualizadoId);
}

function gerarPdfOrcamentoVisualizado() {
    if (orcamentoVisualizadoId) gerarPdfOrcamento(orcamentoVisualizadoId);
}


async function configurarConclusaoOrcamento() {
    const faturar = document.getElementById("faturarAoAprovar").checked;
    const receber = document.getElementById("receberAoAprovar");
    const disponivel = faturar && window.temPermissao?.("contas_receber.receber")
        && Number(document.getElementById("aprovarParcelas").value) === 1;
    document.getElementById("recebimentoVendaOrcamento").style.display = disponivel ? "" : "none";
    if (!disponivel) receber.checked = false;
    document.getElementById("dadosRecebimentoOrcamento").style.display = receber.checked ? "" : "none";
    document.getElementById("btnConfirmarAprovacao").textContent = receber.checked
        ? "Faturar e registrar pagamento" : faturar ? "Aprovar e faturar" : "Aprovar e gerar venda";
    if (!receber.checked) return;

    const campo = document.getElementById("contaRecebimentoOrcamento");
    try {
        const resposta = await get("/contas-financeiras");
        if (!resposta?.sucesso) throw new Error(resposta?.mensagem || "Não foi possível consultar as contas.");
        campo.replaceChildren(new Option("Selecione a conta", ""));
        for (const conta of resposta.contasFinanceiras || []) {
            if (conta.ativa !== false) campo.add(new Option(conta.nome, conta.id, false, !!conta.padrao));
        }
    } catch (erro) {
        campo.replaceChildren(new Option("Selecione a conta", ""));
        mostrarMensagem(erro.message);
    }
}

function abrirModalAprovacao(id) {
    orcamentoAprovandoId = id;
    const hoje = new Date();
    const yyyy = hoje.getFullYear();
    const mm = String(hoje.getMonth() + 1).padStart(2, "0");
    const dd = String(hoje.getDate()).padStart(2, "0");
    document.getElementById("aprovarFormaPagamento").value = "PIX";
    document.getElementById("aprovarParcelas").value = 1;
    document.getElementById("aprovarPeriodicidade").value = "MENSAL";
    document.getElementById("aprovarPrimeiroVencimento").value = `${yyyy}-${mm}-${dd}`;
    document.getElementById("conclusaoVendaOrcamento").style.display = window.temPermissao?.("vendas.faturar") ? "" : "none";
    document.getElementById("faturarAoAprovar").checked = false;
    document.getElementById("receberAoAprovar").checked = false;
    document.getElementById("dataRecebimentoOrcamento").value = `${yyyy}-${mm}-${dd}`;
    configurarConclusaoOrcamento();
    document.getElementById("modalAprovarOrcamento").classList.add("active");
}

function fecharModalAprovacao() {
    document.getElementById("modalAprovarOrcamento").classList.remove("active");
    orcamentoAprovandoId = null;
}

async function confirmarAprovacaoOrcamento() {
    if (!orcamentoAprovandoId) return;
    const botao = document.getElementById("btnConfirmarAprovacao");
    if (botao.disabled) return;
    const dados = {
        formaPagamento: document.getElementById("aprovarFormaPagamento").value,
        quantidadeParcelas: Number(document.getElementById("aprovarParcelas").value),
        periodicidadeParcelas: document.getElementById("aprovarPeriodicidade").value,
        primeiroVencimento: document.getElementById("aprovarPrimeiroVencimento").value
    };
    if (!dados.primeiroVencimento) return mostrarMensagem("Informe o primeiro vencimento.");
    const faturar = document.getElementById("faturarAoAprovar").checked;
    const receber = faturar && document.getElementById("receberAoAprovar").checked;
    if (receber) {
        dados.contaFinanceiraId = Number(document.getElementById("contaRecebimentoOrcamento").value);
        dados.dataRecebimento = document.getElementById("dataRecebimentoOrcamento").value;
        if (!dados.contaFinanceiraId || !dados.dataRecebimento) return mostrarMensagem("Informe a conta e a data do recebimento.");
    }
    dados.receberAgora = receber;
    const acao = faturar ? "concluir-venda" : "aprovar";
    try {
        botao.disabled = true;
        botao.textContent = "Salvando…";
        const r = await put(`/orcamentos/${orcamentoAprovandoId}/${acao}`, dados);
        if (!r?.sucesso) return mostrarMensagem(r?.mensagem || "Erro ao aprovar orçamento.");
        fecharModalAprovacao();
        await carregarOrcamentos();
        const numero = String(r.venda?.numero || "").padStart(5, "0");
        const situacao = r.recebida ? "faturada e recebida" : faturar ? "faturada" : "criada e aguardando faturamento";
        mostrarMensagem(`Venda #${numero} ${situacao}.`);
    } catch (e) {
        console.error(e);
        mostrarMensagem(e.message || "Erro ao aprovar orçamento.");
    } finally {
        botao.disabled = false;
        botao.textContent = receber ? "Faturar e registrar pagamento" : faturar ? "Aprovar e faturar" : "Aprovar e gerar venda";
    }
}

async function gerarPdfOrcamento(id) {
    try {
        const resposta = await get(`/orcamentos/${id}`);
        if (!resposta?.sucesso) {
            return mostrarMensagem(resposta?.mensagem || "Erro ao carregar orçamento.");
        }
        await imprimirDocumentoComercial(resposta.orcamento);
    } catch (erro) {
        mostrarMensagem(erro.message || "Não foi possível gerar o PDF do orçamento.");
    }
}

window.addEventListener("beforeunload", (event) => {
    if (modalOrcamento.classList.contains("active") && orcamentoAlterado) {
        event.preventDefault();
        event.returnValue = "";
    }
});

modalOrcamento.addEventListener(
    "click",
    (event) => {

        if (event.target === modalOrcamento) {

            fecharModalOrcamento();

        }

    }
);

modalSelecionarProduto.addEventListener(
    "click",
    (event) => {

        if (event.target === modalSelecionarProduto) {

            fecharModalProduto();

        }

    }
);

document.addEventListener(
    "keydown",
    (event) => {

        if (event.key !== "Escape") {

            return;

        }

        if (
            modalSelecionarProduto.classList.contains(
                "active"
            )
        ) {

            fecharModalProduto();

            return;

        }

        if (
            modalOrcamento.classList.contains(
                "active"
            )
        ) {

            fecharModalOrcamento();

        }

    }
);

document.addEventListener("click", (evento) => {
    const resultadosCliente = document.getElementById("resultadosClienteOrcamento");
    const inputCliente = document.getElementById("pesquisaClienteOrcamento");
    if (!resultadosCliente || !inputCliente) return;
    if (resultadosCliente.contains(evento.target) || inputCliente.contains(evento.target)) return;
    resultadosCliente.style.display = "none";
});
