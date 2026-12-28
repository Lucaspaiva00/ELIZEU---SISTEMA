let produtos = [];
let categorias = [];
let produtoEditandoId = null;
let produtoDetalhesId = null;
let produtoEstoquePrincipalId = null;
let variacoes = [];
let composicao = [];
let fornecedoresEstoquePrincipal = [];

const modalProduto = document.getElementById("modalProduto");
const modalDetalhesProduto = document.getElementById(
    "modalDetalhesProduto"
);
const formProduto = document.getElementById("formProduto");
const modalEstoquePrincipal = document.getElementById("modalEstoquePrincipal");

document.addEventListener("DOMContentLoaded", async () => {
    configurarSalvamentoClassificacaoFiscal();
    await carregarClassificacoesRtc();
    await carregarCategorias();
    await carregarProdutos();
    abrirNovoProdutoPorUrl();
});

function abrirNovoProdutoPorUrl() {
    const parametros = new URLSearchParams(window.location.search);
    if (parametros.get("novo") !== "1") return;

    if (typeof window.temPermissao === "function" && !window.temPermissao("produtos.criar")) {
        return;
    }

    abrirModalProduto();

    const url = new URL(window.location.href);
    url.searchParams.delete("novo");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function notificarCatalogoAtualizado(tipo, registro = null) {
    const mensagem = {
        tipo: "elian:catalogo-atualizado",
        cadastro: tipo,
        id: registro?.id || null,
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
        localStorage.setItem("elian:catalogo-atualizado", JSON.stringify(mensagem));
    } catch (_) {}
}

async function carregarCategorias() {
    try {
        const resposta = await get("/categorias");

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao carregar categorias."
            );

            return;
        }

        categorias = resposta.categorias || [];

        preencherCategorias();
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao carregar categorias.");
    }
}

function preencherCategorias() {
    const select = document.getElementById("categoriaId");

    select.innerHTML = `
        <option value="">
            Selecione uma categoria
        </option>
    `;

    categorias.forEach((categoria) => {
        const option = document.createElement("option");

        option.value = categoria.id;
        option.textContent = categoria.nome;

        select.appendChild(option);
    });
}

function configurarSalvamentoClassificacaoFiscal() {
    const ncm = document.getElementById("ncm");
    const origem = document.getElementById("origemMercadoria");
    const grupo = origem?.closest(".form-group");
    if (!ncm || !grupo) return;
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "btn btn-light";
    botao.textContent = "Salvar apenas NCM e origem";
    grupo.after(botao);
    botao.addEventListener("click", async () => {
        const id = produtoEditandoId;
        if (!id) return mostrarMensagem("Cadastre o produto antes de salvar somente os dados fiscais.");
        botao.disabled = true;
        try {
            const resposta = await put(`/produtos/${id}/classificacao-fiscal`, {
                ncm: ncm.value.trim(),
                origemMercadoria: origem.value
            });
            if (!resposta?.sucesso) return mostrarMensagem(resposta?.mensagem || "Erro ao salvar a classificação fiscal.", { tipo: "erro" });
            await carregarProdutos();
            if (produtoEditandoId === id) fecharModalProduto();
            mostrarMensagem("Classificação fiscal salva com sucesso.");
        } finally {
            botao.disabled = false;
        }
    });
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

        renderizarTabela(produtos);
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao carregar produtos.");
    }
}

function renderizarTabela(lista) {
    const tbody = document.getElementById("tabelaProdutos");

    tbody.innerHTML = "";

    if (!lista.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center">
                    Nenhum produto cadastrado.
                </td>
            </tr>
        `;

        return;
    }

    lista.forEach((produto) => {
        const quantidadeVariacoes =
            produto.variacoes?.filter(variacao => !variacao.padrao).length || 0;

        const linha = document.createElement("tr");

        linha.innerHTML = `
            <td>
                ${escaparHtml(produto.codigo)}
            </td>

            <td>
                <button
                    type="button"
                    class="produto-link"
                    onclick="visualizarProduto(${produto.id})"
                    title="Visualizar detalhes">

                    ${escaparHtml(produto.nome)}

                </button>
                <small title="${escaparAtributo((produto.fiscalCadastro?.pendencias || []).join(" | "))}">${produto.fiscalCadastro?.completo ? "Cadastro fiscal completo" : "Fiscal pendente"}</small>
            </td>

            <td>
                ${escaparHtml(produto.categoria?.nome || "-")}
            </td>

            <td>
                ${escaparHtml(produto.marca || "-")}
            </td>

            <td>
                <span class="badge badge-primary">
                    ${quantidadeVariacoes}
                    ${quantidadeVariacoes === 1
                ? "variação"
                : "variações"}
                </span>
            </td>

            <td>
                <span class="badge ${Number(produto.estoqueAtual || 0) <= Number(produto.estoqueMinimo || 0) ? "badge-warning" : "badge-success"}">
                    ${numero(produto.estoqueAtual || 0)} ${escaparHtml(produto.unidadeMedida || "UN")}
                </span>
            </td>

            <td>
                ${moeda(Number(produto.custoMedio || produto.ultimoCusto || 0))}
            </td>

            <td>
                <strong>${moeda(Number(produto.estoqueAtual || 0) * Number(produto.custoMedio || produto.ultimoCusto || 0))}</strong>
            </td>

            <td>

                <div class="table-actions">

                    <button
                        type="button"
                        class="btn btn-light"
                        onclick="visualizarProduto(${produto.id})"
                        title="Visualizar produto">

                        <i class="fas fa-eye"></i>

                    </button>

                    <button
                        type="button"
                        class="btn btn-success"
                        data-permission="produtos.movimentar_estoque"
                        onclick="abrirModalEstoquePrincipal(${produto.id})"
                        title="Movimentar estoque principal">

                        <i class="fas fa-boxes-stacked"></i>

                    </button>

                    <button
                        type="button"
                        class="btn btn-warning"
                        onclick="editarProduto(${produto.id})"
                        title="Editar produto">

                        <i class="fas fa-edit"></i>

                    </button>

                    <button
                        type="button"
                        class="btn btn-danger"
                        onclick="excluirProduto(${produto.id})"
                        title="Excluir produto">

                        <i class="fas fa-trash"></i>

                    </button>

                </div>

            </td>
        `;

        tbody.appendChild(linha);
    });
}

function abrirModalProduto() {
    produtoEditandoId = null;
    variacoes = [];
    composicao = [];

    formProduto.reset();

    document.getElementById("codigoAutomatico").checked = true;
    alternarCodigoAutomatico();

    document.getElementById("controlaEstoque").checked = true;
    document.getElementById(
        "permiteVendaSemEstoque"
    ).checked = false;
    preencherCampoProduto("estoqueAtualPrincipal", 0);
    preencherCampoProduto("estoqueMinimoPrincipal", 0);
    const botaoEstoqueNovo = document.getElementById("btnMovimentarEstoqueProdutoEdicao");
    if (botaoEstoqueNovo) botaoEstoqueNovo.style.display = "none";
    preencherCampoProduto("margemLucroPadrao", 0);

    document.querySelector(
        "#modalProduto .modal-title"
    ).textContent = "Cadastro de Produto";

    renderizarVariacoes();
    renderizarComposicao();

    modalProduto.classList.add("active");
}

function fecharModalProduto() {
    modalProduto.classList.remove("active");

    formProduto.reset();

    produtoEditandoId = null;
    variacoes = [];
    composicao = [];

    renderizarVariacoes();
    renderizarComposicao();
}

function adicionarVariacao() {
    if (produtoSimples()) {
        variacoes = [{ ...dadosProdutoSimples(), padrao: false }];
        renderizarVariacoes();
        return;
    }
    variacoes.push({
        id: null,
        sku: "",
        codigoBarras: "",
        descricao: "",
        saida: "",
        tamanho: "",
        imagemPrincipal: "",
        gtin: "",
        localizacaoEstoque: "",
        peso: null,
        precoCusto: 0,
        precoVenda: 0,
        estoqueAtual: 0,
        estoqueMinimo: 0,
        ativo: true
    });

    renderizarVariacoes();
}

function produtoSimples() {
    return variacoes.length === 0 || (variacoes.length === 1 && variacoes[0].padrao);
}

function dadosProdutoSimples() {
    return {
        ...variacoes[0],
        padrao: true,
        precoCusto: Number(document.getElementById("custoProdutoSimples").value || 0),
        precoVenda: Number(document.getElementById("vendaProdutoSimples").value || 0)
    };
}

function renderizarVariacoes() {
    const tbody = document.getElementById("tabelaVariacoes");

    tbody.innerHTML = "";

    document.getElementById("precosProdutoSimples").style.display = produtoSimples() ? "" : "none";
    if (produtoSimples()) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center">
                    Produto simples. Informe os preços na aba Dados ou adicione uma variação.
                </td>
            </tr>
        `;

        return;
    }

    variacoes.forEach((variacao, index) => {
        const linha = document.createElement("tr");

        linha.innerHTML = `
            <td>
                <input
                    type="text"
                    class="form-control"
                    value="${escaparAtributo(variacao.sku)}"
                    oninput="atualizarVariacao(
                        ${index},
                        'sku',
                        this.value
                    )"
                    placeholder="Gerado ao salvar">
            </td>

            <td>
                <input
                    type="text"
                    class="form-control"
                    value="${escaparAtributo(variacao.tamanho)}"
                    oninput="atualizarVariacao(
                        ${index},
                        'tamanho',
                        this.value
                    )"
                    placeholder="Ex.: 5m / 7m">
            </td>

            <td>
                <input
                    type="text"
                    class="form-control"
                    value="${escaparAtributo(variacao.saida)}"
                    oninput="atualizarVariacao(
                        ${index},
                        'saida',
                        this.value
                    )"
                    placeholder="Ex.: Aérea / Subterrânea">
            </td>

            <td>
                <input
                    type="text"
                    class="form-control"
                    value="${escaparAtributo(
            variacao.codigoBarras
        )}"
                    oninput="atualizarVariacao(
                        ${index},
                        'codigoBarras',
                        this.value
                    )"
                    placeholder="Código">
            </td>

            <td>
                <input
                    type="number"
                    min="0"
                    step="0.01"
                    class="form-control"
                    value="${numeroInput(variacao.precoCusto)}"
                    oninput="atualizarVariacaoNumero(
                        ${index},
                        'precoCusto',
                        this.value
                    )">
            </td>

            <td>
                <input
                    type="number"
                    min="0"
                    step="0.01"
                    class="form-control"
                    value="${numeroInput(variacao.precoVenda)}"
                    oninput="atualizarVariacaoNumero(
                        ${index},
                        'precoVenda',
                        this.value
                    )">
            </td>

            <td>
                <input
                    type="number"
                    min="0"
                    step="0.001"
                    class="form-control"
                    value="${numeroInput(variacao.estoqueAtual)}"
                    oninput="atualizarVariacaoNumero(
                        ${index},
                        'estoqueAtual',
                        this.value
                    )">
            </td>

            <td>
                <button
                    type="button"
                    class="btn btn-danger"
                    onclick="removerVariacao(${index})"
                    title="Remover variação">

                    <i class="fas fa-trash"></i>

                </button>
            </td>
        `;

        tbody.appendChild(linha);
    });
}

function atualizarVariacao(index, campo, valor) {
    if (!variacoes[index]) {
        return;
    }

    variacoes[index][campo] = valor;
}

function atualizarVariacaoNumero(index, campo, valor) {
    if (!variacoes[index]) {
        return;
    }

    const numero = Number(valor);

    variacoes[index][campo] = Number.isNaN(numero)
        ? 0
        : numero;
}

function removerVariacao(index) {
    variacoes.splice(index, 1);

    renderizarVariacoes();
}

function variacoesAtivasProdutoComposicao(produto) {
    return (produto?.variacoes || [])
        .filter((variacao) => variacao.ativo !== false)
        .sort((a, b) =>
            rotuloVariacaoComposicao(a).localeCompare(
                rotuloVariacaoComposicao(b),
                "pt-BR",
                { sensitivity: "base" }
            )
        );
}

function rotuloVariacaoComposicao(variacao) {
    if (!variacao) return "Variação";

    const partes = [
        variacao.tamanho,
        variacao.saida,
        variacao.descricao
    ]
        .map((valor) => String(valor || "").trim())
        .filter(Boolean);

    const unicas = [...new Set(partes)];

    if (unicas.length) {
        return unicas.join(" / ");
    }

    return String(variacao.sku || "Variação").trim();
}

function custoSugeridoVariacaoComposicao(variacao) {
    return Number(variacao?.precoCusto || 0);
}

function adicionarComponente() {
    composicao.push({
        produtoId: null,
        variacaoProdutoId: null,
        variacaoNome: "",
        sku: "",
        nome: "",
        quantidade: 1,
        custoUnitario: 0,
        total: 0
    });

    renderizarComposicao();
}

function produtosDisponiveisParaComposicao() {
    return [...produtos]
        .filter((produto) => Number(produto.id) !== Number(produtoEditandoId))
        .sort((a, b) =>
            String(a.nome || "").localeCompare(
                String(b.nome || ""),
                "pt-BR",
                { sensitivity: "base" }
            )
        );
}

function opcoesProdutosComposicao(produtoSelecionadoId) {
    const atual = Number(produtoSelecionadoId) || 0;

    return `
        <option value="">Item manual</option>
        ${produtosDisponiveisParaComposicao()
            .map((produto) => `
                <option
                    value="${produto.id}"
                    ${Number(produto.id) === atual ? "selected" : ""}
                >
                    ${escaparHtml(produto.nome || "Produto")}
                </option>
            `)
            .join("")}
    `;
}

function produtoDaComposicao(produtoId) {
    const id = Number(produtoId);
    if (!Number.isInteger(id) || id <= 0) return null;

    return produtos.find(
        (produto) => Number(produto.id) === id
    ) || null;
}

function variacaoDaComposicao(produtoId, variacaoProdutoId) {
    const produto = produtoDaComposicao(produtoId);
    if (!produto) return null;

    const id = Number(variacaoProdutoId);
    if (!Number.isInteger(id) || id <= 0) return null;

    return (produto.variacoes || []).find(
        (variacao) => Number(variacao.id) === id
    ) || null;
}

function opcoesVariacoesComposicao(produtoId, variacaoSelecionadaId) {
    const produto = produtoDaComposicao(produtoId);

    if (!produto) {
        return '<option value="">Selecione um produto primeiro</option>';
    }

    const variacoesProduto = variacoesAtivasProdutoComposicao(produto);
    const atual = Number(variacaoSelecionadaId) || 0;

    if (!variacoesProduto.length) {
        return '<option value="">Produto sem variações ativas</option>';
    }

    return `
        <option value="">Selecione a variação</option>
        ${variacoesProduto
            .map((variacao) => `
                <option
                    value="${variacao.id}"
                    ${Number(variacao.id) === atual ? "selected" : ""}
                >
                    ${escaparHtml(rotuloVariacaoComposicao(variacao))}
                </option>
            `)
            .join("")}
    `;
}

function renderizarComposicao() {
    const tbody = document.getElementById("tabelaComposicao");

    if (!tbody) return;

    tbody.innerHTML = "";

    if (!composicao.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center">
                    Nenhum item na composição. Use esta área quando o produto for um padrão composto por materiais.
                </td>
            </tr>
        `;
        atualizarResumoComposicao();
        return;
    }

    composicao.forEach((item, index) => {
        const quantidade = Number(item.quantidade || 0);
        const custoUnitario = Number(item.custoUnitario || 0);
        item.total = quantidade * custoUnitario;

        const produtoSelecionado = produtoDaComposicao(item.produtoId);
        const usaProdutoCadastrado = Boolean(produtoSelecionado);

        const linha = document.createElement("tr");
        linha.innerHTML = `
            <td>
                <select
                    class="form-control"
                    onchange="selecionarProdutoComposicao(${index}, this.value)"
                >
                    ${opcoesProdutosComposicao(item.produtoId)}
                </select>
            </td>

            <td>
                <select
                    class="form-control"
                    ${usaProdutoCadastrado ? "" : "disabled"}
                    onchange="selecionarVariacaoComposicao(${index}, this.value)"
                    title="Escolha exatamente a variação que compõe este padrão"
                >
                    ${opcoesVariacoesComposicao(item.produtoId, item.variacaoProdutoId)}
                </select>
            </td>

            <td>
                <input
                    type="text"
                    class="form-control"
                    value="${escaparAtributo(item.nome || "")}"
                    placeholder="Ex.: Caixa, cabo, disjuntor..."
                    ${usaProdutoCadastrado ? "readonly" : ""}
                    oninput="atualizarComponente(${index}, 'nome', this.value)"
                >
            </td>

            <td>
                <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    class="form-control"
                    value="${numeroInput(item.quantidade || 1)}"
                    onchange="atualizarComponenteNumero(${index}, 'quantidade', this.value)"
                >
            </td>

            <td>
                <input
                    type="number"
                    min="0"
                    step="0.01"
                    class="form-control"
                    value="${numeroInput(item.custoUnitario || 0)}"
                    ${item.variacaoProdutoId ? "readonly" : ""}
                    onchange="atualizarComponenteNumero(${index}, 'custoUnitario', this.value)"
                    title="${item.variacaoProdutoId ? "Custo atualizado automaticamente pela variação selecionada" : "Informe o custo do item manual"}"
                >
            </td>

            <td>
                <strong>${moeda(item.total || 0)}</strong>
            </td>

            <td>
                <button
                    type="button"
                    class="btn btn-danger"
                    onclick="removerComponente(${index})"
                    title="Remover item da composição"
                >
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        `;

        tbody.appendChild(linha);
    });

    atualizarResumoComposicao();
}

function selecionarProdutoComposicao(index, valor) {
    const item = composicao[index];
    if (!item) return;

    const produtoId = Number(valor);

    if (!Number.isInteger(produtoId) || produtoId <= 0) {
        item.produtoId = null;
        item.variacaoProdutoId = null;
        item.variacaoNome = "";
        item.sku = "";
        item.nome = "";
        item.custoUnitario = 0;
        item.total = 0;
        renderizarComposicao();
        return;
    }

    const produto = produtoDaComposicao(produtoId);
    if (!produto) return;

    item.produtoId = produto.id;
    item.nome = produto.nome || "";
    item.variacaoProdutoId = null;
    item.variacaoNome = "";
    item.sku = "";
    item.custoUnitario = 0;

    const variacoesProduto = variacoesAtivasProdutoComposicao(produto);

    // Se houver uma única opção, seleciona automaticamente.
    // Com duas ou mais opções (ex.: Monofásico / Trifásico), o usuário escolhe.
    if (variacoesProduto.length === 1) {
        const variacao = variacoesProduto[0];
        item.variacaoProdutoId = variacao.id;
        item.variacaoNome = rotuloVariacaoComposicao(variacao);
        item.sku = variacao.sku || "";
        item.custoUnitario = custoSugeridoVariacaoComposicao(variacao);
    }

    item.total = Number(item.quantidade || 1) * Number(item.custoUnitario || 0);

    renderizarComposicao();
}

function selecionarVariacaoComposicao(index, valor) {
    const item = composicao[index];
    if (!item) return;

    const variacaoId = Number(valor);

    if (!Number.isInteger(variacaoId) || variacaoId <= 0) {
        item.variacaoProdutoId = null;
        item.variacaoNome = "";
        item.sku = "";
        item.custoUnitario = 0;
        item.total = 0;
        renderizarComposicao();
        return;
    }

    const variacao = variacaoDaComposicao(item.produtoId, variacaoId);

    if (!variacao) {
        mostrarMensagem("A variação selecionada não pertence ao produto escolhido.");
        return;
    }

    item.variacaoProdutoId = variacao.id;
    item.variacaoNome = rotuloVariacaoComposicao(variacao);
    item.sku = variacao.sku || "";
    item.custoUnitario = custoSugeridoVariacaoComposicao(variacao);
    item.total = Number(item.quantidade || 1) * Number(item.custoUnitario || 0);

    renderizarComposicao();
}

function atualizarComponente(index, campo, valor) {
    if (!composicao[index]) return;
    composicao[index][campo] = valor;
}

function atualizarComponenteNumero(index, campo, valor) {
    if (!composicao[index]) return;

    const numero = Number(valor);
    composicao[index][campo] = Number.isFinite(numero) ? numero : 0;
    composicao[index].total =
        Number(composicao[index].quantidade || 0) *
        Number(composicao[index].custoUnitario || 0);

    renderizarComposicao();
}

function removerComponente(index) {
    composicao.splice(index, 1);
    renderizarComposicao();
}

function calcularCustoComposicao() {
    return composicao.reduce(
        (total, item) =>
            total +
            Number(item.quantidade || 0) *
            Number(item.custoUnitario || 0),
        0
    );
}

function acrescimoComposicao() {
    const campo = document.getElementById("margemLucroPadrao");
    const margem = Number(campo?.value || 0);
    return Number.isFinite(margem) ? Math.max(0, Math.min(margem, 99.99)) : 0;
}

function calcularPrecoVendaSugerido(custoBase, acrescimo = acrescimoComposicao()) {
    const custo = Number(custoBase || 0);
    if (!Number.isFinite(custo) || custo <= 0) return 0;
    if (!Number.isFinite(acrescimo) || acrescimo <= 0) return custo;
    if (acrescimo >= 100) return 0;

    return Math.round(((custo * (1 + acrescimo / 100)) + Number.EPSILON) * 100) / 100;
}

function atualizarResumoComposicao() {
    const custoBase = calcularCustoComposicao();
    const precoSugerido = calcularPrecoVendaSugerido(custoBase);
    const elemento = document.getElementById("custoComposicaoResumo");
    const preco = document.getElementById("precoVendaSugeridoResumo");

    if (elemento) elemento.textContent = moeda(custoBase);
    if (preco) preco.textContent = moeda(precoSugerido);
}

function aplicarCustoComposicaoNasVariacoes() {
    const custoBase = calcularCustoComposicao();
    const margem = acrescimoComposicao();
    const precoSugerido = calcularPrecoVendaSugerido(custoBase, margem);

    if (!composicao.length) {
        mostrarMensagem("Adicione os itens que compõem o padrão antes de calcular o custo base.");
        return;
    }

    if (produtoSimples()) {
        preencherCampoProduto("custoProdutoSimples", custoBase);
        mostrarMensagem(`Custo aplicado. Preço de venda sugerido: ${moeda(precoSugerido)}.`);
        return;
    }

    variacoes.forEach((variacao) => {
        variacao.precoCusto = custoBase;
    });
    renderizarVariacoes();
    mostrarMensagem(`Custo aplicado às variações. Preço mínimo sugerido: ${moeda(precoSugerido)}. Informe o preço de venda em cada variação e salve.`);
}

function alternarCodigoAutomatico() {
    const checkbox = document.getElementById("codigoAutomatico");
    const campo = document.getElementById("codigo");

    if (!checkbox || !campo) return;

    campo.readOnly = checkbox.checked;
    campo.placeholder = checkbox.checked
        ? "Gerado automaticamente ao salvar"
        : "Digite o código do produto";

    if (checkbox.checked && !produtoEditandoId) {
        campo.value = "";
    }
}

async function salvarProduto() {
    const botaoSalvar = document.querySelector(
        "#modalProduto .modal-footer .btn-primary"
    );

    const estavaEditando = Boolean(produtoEditandoId);

    try {
        const dados = obterDadosFormulario();

        validarProduto(dados);

        if (botaoSalvar) {
            botaoSalvar.disabled = true;
            botaoSalvar.innerHTML = `
                <i class="fas fa-spinner fa-spin"></i>
                Salvando...
            `;
        }

        let resposta;

        if (produtoEditandoId) {
            resposta = await put(
                `/produtos/${produtoEditandoId}`,
                dados
            );
        } else {
            resposta = await post("/produtos", dados);
        }

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao salvar produto."
            );

            return;
        }

        const produtoSalvo = resposta.produto;

        fecharModalProduto();

        await carregarProdutos();
        notificarCatalogoAtualizado("produto", produtoSalvo);

        mostrarMensagem(
            estavaEditando
                ? "Produto atualizado com sucesso."
                : "Produto cadastrado com sucesso."
        );
    } catch (erro) {
        console.error(erro);

        mostrarMensagem(
            erro.message || "Erro ao salvar produto."
        );
    } finally {
        if (botaoSalvar) {
            botaoSalvar.disabled = false;
            botaoSalvar.innerHTML = `
                <i class="fas fa-save"></i>
                Salvar Produto
            `;
        }
    }
}

function obterDadosFormulario() {
    const codigoAutomatico = document.getElementById("codigoAutomatico").checked;

    return {
        codigo: codigoAutomatico ? null : valorCampoProduto("codigo"),
        codigoAutomatico,
        nome: valorCampoProduto("nome"),
        categoriaId: Number(
            document.getElementById("categoriaId").value
        ),
        descricao:
            valorCampoProduto("descricao") || null,
        marca:
            valorCampoProduto("marca") || null,
        unidadeMedida:
            document.getElementById("unidadeMedida").value,
        controlaEstoque:
            document.getElementById("controlaEstoque").checked,
        permiteVendaSemEstoque:
            document.getElementById(
                "permiteVendaSemEstoque"
            ).checked,
        estoqueMinimo: Number(document.getElementById("estoqueMinimoPrincipal")?.value || 0),
        ncm:
            valorCampoProduto("ncm") || null,
        cfopPadrao:
            valorCampoProduto("cfopPadrao") || null,
        origemMercadoria:
            valorCampoProduto("origemMercadoria") || null,
        ibsCbsSituacaoTributaria:
            valorCampoProduto("ibsCbsSituacaoTributaria") || null,
        ibsCbsClassificacaoTributaria:
            valorCampoProduto("ibsCbsClassificacaoTributaria") || null,
        isSituacaoTributaria:
            valorCampoProduto("isSituacaoTributaria") || null,
        isClassificacaoTributaria:
            valorCampoProduto("isClassificacaoTributaria") || null,
        isAliquota:
            valorCampoProduto("isAliquota") === "" ? null : Number(valorCampoProduto("isAliquota")),
        margemLucroPadrao: Number(document.getElementById("margemLucroPadrao")?.value || 0),
        ativo: true,
        composicao: composicao
            .map((item) => ({
                produtoId: item.produtoId || null,
                variacaoProdutoId: item.variacaoProdutoId || null,
                variacaoNome: String(item.variacaoNome || "").trim() || null,
                sku: String(item.sku || "").trim() || null,
                nome: String(item.nome || "").trim(),
                quantidade: Number(item.quantidade || 0),
                custoUnitario: Number(item.custoUnitario || 0),
                total: Number(item.quantidade || 0) * Number(item.custoUnitario || 0)
            }))
            .filter((item) =>
                item.produtoId ||
                item.nome ||
                item.custoUnitario > 0
            ),
        variacoes: (produtoSimples() ? [dadosProdutoSimples()] : variacoes).map((variacao) => ({
            padrao: variacao.padrao === true,
            id: variacao.id || null,
            sku: String(variacao.sku || "").trim(),
            codigoBarras:
                String(variacao.codigoBarras || "").trim() ||
                null,
            descricao:
                String(variacao.descricao || "").trim() ||
                null,
            saida:
                String(variacao.saida || "").trim() || null,
            tamanho:
                String(variacao.tamanho || "").trim() ||
                null,
            imagemPrincipal:
                variacao.imagemPrincipal || null,
            gtin:
                variacao.gtin || null,
            localizacaoEstoque:
                variacao.localizacaoEstoque || null,
            peso:
                variacao.peso === "" ||
                    variacao.peso === null
                    ? null
                    : Number(variacao.peso),
            precoCusto:
                Number(variacao.precoCusto) || 0,
            precoVenda:
                Number(variacao.precoVenda) || 0,
            estoqueAtual:
                Number(variacao.estoqueAtual) || 0,
            estoqueMinimo:
                Number(variacao.estoqueMinimo) || 0,
            ativo:
                variacao.ativo !== false
        }))
    };
}

function validarProduto(produto) {
    if (!produto.codigoAutomatico && !produto.codigo) {
        throw new Error("Informe o código do produto ou marque a geração automática.");
    }

    if (!produto.nome) {
        throw new Error("Informe o nome do produto.");
    }

    if (!produto.categoriaId) {
        throw new Error("Selecione uma categoria.");
    }

    if (!Number.isFinite(produto.margemLucroPadrao) || produto.margemLucroPadrao < 0 || produto.margemLucroPadrao >= 100) {
        throw new Error("O acréscimo deve estar entre 0% e 99,99%.");
    }

    if (!Number.isFinite(produto.estoqueMinimo) || produto.estoqueMinimo < 0) {
        throw new Error("Informe um estoque mínimo válido para o material principal.");
    }

    if (produto.ibsCbsSituacaoTributaria && !/^\d{3}$/.test(produto.ibsCbsSituacaoTributaria)) {
        throw new Error("O CST IBS/CBS deve possuir 3 dígitos.");
    }

    if (produto.ibsCbsClassificacaoTributaria && !/^\d{6}$/.test(produto.ibsCbsClassificacaoTributaria)) {
        throw new Error("O cClassTrib IBS/CBS deve possuir 6 dígitos.");
    }

    if (
        produto.ibsCbsSituacaoTributaria &&
        produto.ibsCbsClassificacaoTributaria &&
        !produto.ibsCbsClassificacaoTributaria.startsWith(produto.ibsCbsSituacaoTributaria)
    ) {
        throw new Error("Os 3 primeiros dígitos do cClassTrib devem coincidir com o CST IBS/CBS.");
    }

    const informouIs =
        produto.isSituacaoTributaria ||
        produto.isClassificacaoTributaria ||
        produto.isAliquota !== null;

    if (informouIs) {
        if (!/^\d{3}$/.test(produto.isSituacaoTributaria || "")) {
            throw new Error("O CST do Imposto Seletivo deve possuir 3 dígitos.");
        }
        if (!/^\d{6}$/.test(produto.isClassificacaoTributaria || "")) {
            throw new Error("O cClassTrib do Imposto Seletivo deve possuir 6 dígitos.");
        }
        if (!Number.isFinite(produto.isAliquota) || produto.isAliquota < 0) {
            throw new Error("Informe uma alíquota válida para o Imposto Seletivo.");
        }
    }

    produto.composicao.forEach((item, index) => {
        if (!item.nome) {
            throw new Error(`Informe o item/material da composição ${index + 1}.`);
        }

        if (item.produtoId && !item.variacaoProdutoId) {
            const produtoComponente = produtoDaComposicao(item.produtoId);
            const quantidadeVariacoes = variacoesAtivasProdutoComposicao(produtoComponente).length;

            if (quantidadeVariacoes > 0) {
                throw new Error(
                    `Selecione a variação do item ${item.nome} na composição ${index + 1}.`
                );
            }
        }

        if (!Number.isFinite(item.quantidade) || item.quantidade <= 0) {
            throw new Error(`Informe uma quantidade válida na composição ${index + 1}.`);
        }

        if (!Number.isFinite(item.custoUnitario) || item.custoUnitario < 0) {
            throw new Error(`Informe um custo válido na composição ${index + 1}.`);
        }
    });

    const skus = new Set();

    produto.variacoes.forEach((variacao, index) => {
        const numeroVariacao = index + 1;

        const skuNormalizado = variacao.sku.toLowerCase();
        if (skuNormalizado && skus.has(skuNormalizado)) {
            throw new Error(`O SKU ${variacao.sku} está repetido.`);
        }
        if (skuNormalizado) skus.add(skuNormalizado);

        if (variacao.precoCusto < 0) {
            throw new Error(
                `O custo da variação ${numeroVariacao} é inválido.`
            );
        }

        if (variacao.precoVenda <= 0) {
            throw new Error(
                `Informe o preço de venda da variação ${numeroVariacao}.`
            );
        }

        if (variacao.estoqueAtual < 0) {
            throw new Error(
                `O estoque da variação ${numeroVariacao} é inválido.`
            );
        }
    });
}

function editarProduto(id) {
    const produto = produtos.find(
        (item) => item.id === id
    );

    if (!produto) {
        mostrarMensagem("Produto não encontrado.");
        return;
    }

    produtoEditandoId = produto.id;

    document.getElementById("codigoAutomatico").checked = false;
    preencherCampoProduto("codigo", produto.codigo);
    alternarCodigoAutomatico();
    preencherCampoProduto("nome", produto.nome);
    preencherCampoProduto(
        "categoriaId",
        produto.categoriaId
    );
    preencherCampoProduto(
        "descricao",
        produto.descricao
    );
    preencherCampoProduto("marca", produto.marca);
    preencherCampoProduto(
        "unidadeMedida",
        produto.unidadeMedida || "UN"
    );
    preencherCampoProduto("ncm", produto.ncm);
    preencherCampoProduto(
        "cfopPadrao",
        produto.cfopPadrao
    );
    preencherCampoProduto(
        "origemMercadoria",
        produto.origemMercadoria
    );
    preencherCampoProduto("ibsCbsSituacaoTributaria", produto.ibsCbsSituacaoTributaria);
    atualizarClassificacoesRtc();
    preencherCampoProduto("ibsCbsClassificacaoTributaria", produto.ibsCbsClassificacaoTributaria);
    preencherCampoProduto("isSituacaoTributaria", produto.isSituacaoTributaria);
    preencherCampoProduto("isClassificacaoTributaria", produto.isClassificacaoTributaria);
    preencherCampoProduto("isAliquota", produto.isAliquota ?? "");
    preencherCampoProduto(
        "margemLucroPadrao",
        Number(produto.margemLucroPadrao || 0)
    );

    document.getElementById(
        "controlaEstoque"
    ).checked = produto.controlaEstoque !== false;

    document.getElementById(
        "permiteVendaSemEstoque"
    ).checked = Boolean(
        produto.permiteVendaSemEstoque
    );

    preencherCampoProduto("estoqueAtualPrincipal", numeroInput(produto.estoqueAtual));
    preencherCampoProduto("estoqueMinimoPrincipal", numeroInput(produto.estoqueMinimo));
    const botaoEstoqueEdicao = document.getElementById("btnMovimentarEstoqueProdutoEdicao");
    if (botaoEstoqueEdicao) {
        botaoEstoqueEdicao.style.display = "inline-flex";
        botaoEstoqueEdicao.hidden = typeof window.temPermissao === "function"
            ? !window.temPermissao("produtos.movimentar_estoque")
            : false;
    }

    composicao = Array.isArray(produto.composicao)
        ? produto.composicao.map((item) => {
            const produtoComponente = produtoDaComposicao(item?.produtoId);
            let variacaoProdutoId = item?.variacaoProdutoId || null;
            let variacaoNome = item?.variacaoNome || "";
            let sku = item?.sku || "";

            // Compatibilidade com composições antigas, gravadas antes da escolha de variação.
            // Se o produto possui uma única variação, ela é assumida automaticamente.
            if (produtoComponente && !variacaoProdutoId) {
                const opcoes = variacoesAtivasProdutoComposicao(produtoComponente);
                if (opcoes.length === 1) {
                    variacaoProdutoId = opcoes[0].id;
                    variacaoNome = rotuloVariacaoComposicao(opcoes[0]);
                    sku = opcoes[0].sku || "";
                }
            }

            const variacaoAtual = variacaoProdutoId
                ? variacaoDaComposicao(item?.produtoId, variacaoProdutoId)
                : null;
            const custoAtual = variacaoAtual
                ? custoSugeridoVariacaoComposicao(variacaoAtual)
                : Number(item?.custoUnitario || 0);

            return {
                produtoId: item?.produtoId || null,
                variacaoProdutoId,
                variacaoNome: variacaoAtual ? rotuloVariacaoComposicao(variacaoAtual) : variacaoNome,
                sku: variacaoAtual?.sku || sku,
                nome: item?.nome || "",
                quantidade: Number(item?.quantidade || 1),
                custoUnitario: custoAtual,
                total: Number(item?.quantidade || 1) * custoAtual
            };
        })
        : [];

    renderizarComposicao();

    variacoes = (produto.variacoes || []).map(
        (variacao) => ({
            id: variacao.id,
            padrao: variacao.padrao === true,
            sku: variacao.sku || "",
            codigoBarras:
                variacao.codigoBarras || "",
            descricao:
                variacao.descricao || "",
            saida:
                variacao.saida || "",
            tamanho:
                variacao.tamanho || "",
            imagemPrincipal:
                variacao.imagemPrincipal || "",
            gtin:
                variacao.gtin || "",
            localizacaoEstoque:
                variacao.localizacaoEstoque || "",
            peso:
                variacao.peso ?? null,
            precoCusto:
                Number(variacao.precoCusto) || 0,
            precoVenda:
                Number(variacao.precoVenda) || 0,
            estoqueAtual:
                Number(variacao.estoqueAtual) || 0,
            estoqueMinimo:
                Number(variacao.estoqueMinimo) || 0,
            ativo:
                variacao.ativo !== false
        })
    );

    if (!variacoes.length) {
        adicionarVariacao();
    } else {
        preencherCampoProduto("custoProdutoSimples", produtoSimples() ? variacoes[0]?.precoCusto || 0 : 0);
    preencherCampoProduto("vendaProdutoSimples", produtoSimples() ? variacoes[0]?.precoVenda || 0 : 0);
    renderizarVariacoes();
    }

    document.querySelector(
        "#modalProduto .modal-title"
    ).textContent = "Editar Produto";

    fecharDetalhesProduto();

    modalProduto.classList.add("active");
}

function visualizarProduto(id) {
    const produto = produtos.find(
        (item) => item.id === id
    );

    if (!produto) {
        mostrarMensagem("Produto não encontrado.");
        return;
    }

    produtoDetalhesId = produto.id;

    definirTexto(
        "detalheCodigo",
        produto.codigo
    );

    definirTexto(
        "detalheNome",
        produto.nome
    );

    definirTexto(
        "detalheCategoria",
        produto.categoria?.nome || "-"
    );

    definirTexto(
        "detalheMarca",
        produto.marca || "-"
    );

    definirTexto(
        "detalheUnidade",
        produto.unidadeMedida || "-"
    );

    definirTexto(
        "detalheDescricao",
        produto.descricao || "Sem descrição."
    );

    definirTexto(
        "detalheNcm",
        produto.ncm || "-"
    );

    definirTexto(
        "detalheCfop",
        produto.cfopPadrao || "-"
    );

    definirTexto("detalheCstIbsCbs", produto.ibsCbsSituacaoTributaria || "-");
    definirTexto("detalheClassTribIbsCbs", produto.ibsCbsClassificacaoTributaria || "-");
    definirTexto(
        "detalheImpostoSeletivo",
        produto.isSituacaoTributaria
            ? `${produto.isSituacaoTributaria} / ${produto.isClassificacaoTributaria || "-"} / ${Number(produto.isAliquota || 0).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`
            : "Não informado / não aplicável"
    );

    document.getElementById(
        "detalheStatus"
    ).innerHTML = `
        <span class="badge ${produto.ativo
            ? "badge-success"
            : "badge-danger"
        }">
            ${produto.ativo ? "Ativo" : "Inativo"}
        </span>
    `;

    definirTexto("detalheEstoquePrincipal", numero(produto.estoqueAtual || 0));
    definirTexto("detalheEstoqueMinimoPrincipal", numero(produto.estoqueMinimo || 0));
    definirTexto("detalheUnidadeEstoquePrincipal", produto.unidadeMedida || "UN");

    const botaoMovimentarDetalhes = document.getElementById("btnMovimentarEstoqueDetalhes");
    if (botaoMovimentarDetalhes) {
        botaoMovimentarDetalhes.onclick = () => abrirModalEstoquePrincipal(produto.id);
    }

    const quantidade =
        produto.variacoes?.filter(variacao => !variacao.padrao).length || 0;

    definirTexto(
        "detalheQuantidadeVariacoes",
        `${quantidade} ${quantidade === 1
            ? "variação"
            : "variações"
        }`
    );

    renderizarDetalhesComposicao(
        Array.isArray(produto.composicao) ? produto.composicao : [],
        Number(produto.custoComposicao || 0),
        Number(produto.margemLucroPadrao || 0)
    );

    renderizarDetalhesVariacoes(
        produto.variacoes || []
    );

    const botaoEditar = document.getElementById(
        "btnEditarDetalhesProduto"
    );

    botaoEditar.onclick = () => {
        editarProduto(produto.id);
    };

    modalDetalhesProduto.classList.add("active");
}

function renderizarDetalhesComposicao(lista, custoTotal, margem = 0) {
    const tbody = document.getElementById("tabelaDetalhesComposicao");
    const custo = document.getElementById("detalheCustoComposicao");
    const margemElemento = document.getElementById("detalheMargemComposicao");
    const precoElemento = document.getElementById("detalhePrecoSugeridoComposicao");
    const precoSugerido = calcularPrecoVendaSugerido(custoTotal, margem);

    if (custo) custo.textContent = moeda(custoTotal || 0);
    if (margemElemento) margemElemento.textContent = `${Number(margem || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
    if (precoElemento) precoElemento.textContent = moeda(precoSugerido);
    if (!tbody) return;

    tbody.innerHTML = "";

    if (!lista.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center">
                    Nenhum item de composição cadastrado.
                </td>
            </tr>
        `;
        return;
    }

    lista.forEach((item) => {
        const total =
            Number(item.quantidade || 0) *
            Number(item.custoUnitario || 0);

        const linha = document.createElement("tr");
        const variacao = item.variacaoNome || item.sku || "-";

        linha.innerHTML = `
            <td>${escaparHtml(item.nome || "-")}</td>
            <td>${escaparHtml(variacao)}</td>
            <td>${numero(item.quantidade || 0)}</td>
            <td>${moeda(item.custoUnitario || 0)}</td>
            <td><strong>${moeda(item.total ?? total)}</strong></td>
        `;
        tbody.appendChild(linha);
    });
}

function renderizarDetalhesVariacoes(lista) {
    const tbody = document.getElementById(
        "tabelaDetalhesVariacoes"
    );

    tbody.innerHTML = "";

    if (!lista.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center">
                    Nenhuma variação cadastrada.
                </td>
            </tr>
        `;

        return;
    }

    lista.forEach((variacao) => {
        const linha = document.createElement("tr");

        linha.innerHTML = `
            <td>
                <strong>
                    ${escaparHtml(variacao.sku)}
                </strong>
            </td>

            <td>
                ${escaparHtml(
            variacao.descricao || "-"
        )}
            </td>

            <td>
                ${escaparHtml(
            variacao.tamanho || "-"
        )}
            </td>

            <td>
                ${escaparHtml(variacao.saida || "-")}
            </td>

            <td>
                ${escaparHtml(
            variacao.codigoBarras || "-"
        )}
            </td>

            <td>
                ${moeda(variacao.precoCusto)}
            </td>

            <td>
                <strong>
                    ${moeda(variacao.precoVenda)}
                </strong>
            </td>

            <td>
                <span class="badge ${Number(variacao.estoqueAtual) <=
                Number(variacao.estoqueMinimo)
                ? "badge-warning"
                : "badge-success"
            }">
                    ${numero(variacao.estoqueAtual)}
                </span>
            </td>
        `;

        tbody.appendChild(linha);
    });
}

function produtoEstoquePrincipalAtual() {
    return produtos.find((produto) => produto.id === produtoEstoquePrincipalId) || null;
}

function atualizarResumoEstoquePrincipal(produto) {
    if (!produto) return;

    definirTexto("estoquePrincipalProdutoNome", `${produto.codigo || ""} - ${produto.nome || "Produto"}`.replace(/^\s*-\s*/, ""));
    definirTexto("estoquePrincipalSaldoAtual", numero(produto.estoqueAtual || 0));
    definirTexto("estoquePrincipalSaldoMinimo", numero(produto.estoqueMinimo || 0));
    definirTexto("estoquePrincipalUnidade", produto.unidadeMedida || "UN");

    if (produtoEditandoId === produto.id) {
        preencherCampoProduto("estoqueAtualPrincipal", numeroInput(produto.estoqueAtual));
    }

    if (produtoDetalhesId === produto.id) {
        definirTexto("detalheEstoquePrincipal", numero(produto.estoqueAtual || 0));
        definirTexto("detalheEstoqueMinimoPrincipal", numero(produto.estoqueMinimo || 0));
        definirTexto("detalheUnidadeEstoquePrincipal", produto.unidadeMedida || "UN");
    }
}

async function abrirModalEstoquePrincipal(id) {
    const produto = produtos.find((item) => item.id === Number(id));
    if (!produto) {
        mostrarMensagem("Produto não encontrado.");
        return;
    }

    if (typeof window.temPermissao === "function" && !window.temPermissao("produtos.movimentar_estoque")) {
        mostrarMensagem("Seu usuário não possui permissão para movimentar o estoque principal.");
        return;
    }

    if (produto.controlaEstoque === false) {
        mostrarMensagem("Ative o controle de estoque deste produto antes de registrar entradas ou ajustes.");
        return;
    }

    produtoEstoquePrincipalId = produto.id;
    document.getElementById("estoquePrincipalOperacao").value = "ENTRADA";
    document.getElementById("estoquePrincipalQuantidade").value = "";
    document.getElementById("estoquePrincipalNovoSaldo").value = "";
    document.getElementById("estoquePrincipalObservacoes").value = "";
    document.getElementById("estoquePrincipalGerarContaPagar").checked = false;
    document.getElementById("estoquePrincipalFornecedor").value = "";
    document.getElementById("estoquePrincipalFormaPagamento").value = "";
    document.getElementById("estoquePrincipalValorTotal").value = "";
    document.getElementById("estoquePrincipalVencimento").value = "";
    document.getElementById("estoquePrincipalNumeroDocumento").value = "";
    alternarOperacaoEstoquePrincipal();
    alternarFinanceiroEstoquePrincipal();
    atualizarResumoEstoquePrincipal(produto);
    modalEstoquePrincipal.classList.add("active");
    await Promise.all([
        carregarMovimentacoesEstoquePrincipal(),
        carregarFornecedoresEstoquePrincipal()
    ]);
}

function fecharModalEstoquePrincipal() {
    modalEstoquePrincipal?.classList.remove("active");
    produtoEstoquePrincipalId = null;
}

function alternarOperacaoEstoquePrincipal() {
    const operacao = document.getElementById("estoquePrincipalOperacao")?.value || "ENTRADA";
    const entrada = document.getElementById("campoEntradaEstoquePrincipal");
    const ajuste = document.getElementById("campoAjusteEstoquePrincipal");
    const financeiro = document.getElementById("blocoFinanceiroEstoquePrincipal");
    if (entrada) entrada.style.display = operacao === "ENTRADA" ? "block" : "none";
    if (ajuste) ajuste.style.display = operacao === "AJUSTE" ? "block" : "none";
    if (financeiro) financeiro.style.display = operacao === "ENTRADA" ? "block" : "none";
    if (operacao !== "ENTRADA") {
        document.getElementById("estoquePrincipalGerarContaPagar").checked = false;
    }
    alternarFinanceiroEstoquePrincipal();
}

function alternarFinanceiroEstoquePrincipal() {
    const marcado = Boolean(document.getElementById("estoquePrincipalGerarContaPagar")?.checked);
    const campos = document.getElementById("camposFinanceiroEstoquePrincipal");
    if (campos) campos.style.display = marcado ? "block" : "none";
}

async function carregarFornecedoresEstoquePrincipal() {
    try {
        const resposta = await get("/produtos/estoque/fornecedores");
        fornecedoresEstoquePrincipal = resposta?.fornecedores || [];
        const select = document.getElementById("estoquePrincipalFornecedor");
        if (!select) return;
        select.innerHTML = '<option value="">Selecione o fornecedor</option>' + fornecedoresEstoquePrincipal
            .map(item => `<option value="${item.id}">${escaparHtml(item.nomeFantasia || item.nome)} — ${escaparHtml(item.cpfCnpj || "")}</option>`)
            .join("");
        select.onchange = atualizarPixFornecedorEstoquePrincipal;
    } catch (erro) {
        console.error(erro);
    }
}

function atualizarPixFornecedorEstoquePrincipal() {
    const id = Number(document.getElementById("estoquePrincipalFornecedor")?.value);
    const fornecedor = fornecedoresEstoquePrincipal.find(item => item.id === id);
    const info = document.getElementById("estoquePrincipalPixFornecedor");
    if (!info) return;
    if (!fornecedor) {
        info.textContent = "";
        return;
    }
    const partes = [];
    if (fornecedor.pixChave) partes.push(`Pix: ${fornecedor.pixTipo || "chave"} — ${fornecedor.pixChave}`);
    if (fornecedor.bancoNome) partes.push(`Banco: ${fornecedor.bancoNome}`);
    info.textContent = partes.join(" • ") || "Fornecedor sem dados bancários cadastrados.";
}

function nomeTipoMovimentacaoEstoquePrincipal(tipo) {
    const mapa = {
        ENTRADA: "Entrada",
        AJUSTE_ENTRADA: "Ajuste +",
        AJUSTE_SAIDA: "Ajuste -",
        SAIDA: "Saída"
    };
    return mapa[tipo] || tipo || "-";
}

function dataHoraEstoquePrincipal(valor) {
    if (!valor) return "-";
    const dataMovimento = new Date(valor);
    if (Number.isNaN(dataMovimento.getTime())) return "-";
    return dataMovimento.toLocaleString("pt-BR");
}

async function carregarMovimentacoesEstoquePrincipal() {
    if (!produtoEstoquePrincipalId) return;

    const tbody = document.getElementById("tabelaMovimentacoesEstoquePrincipal");
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center">Carregando...</td></tr>';

    try {
        const resposta = await get(`/produtos/${produtoEstoquePrincipalId}/estoque-principal/movimentacoes?limite=50`);
        if (!resposta?.sucesso) {
            throw new Error(resposta?.mensagem || "Erro ao carregar histórico de estoque.");
        }

        const movimentacoes = resposta.movimentacoes || [];
        if (!tbody) return;

        if (!movimentacoes.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">Nenhuma movimentação registrada.</td></tr>';
            return;
        }

        tbody.innerHTML = movimentacoes.map((movimento) => `
            <tr>
                <td>${escaparHtml(dataHoraEstoquePrincipal(movimento.dataMovimentacao))}</td>
                <td>${escaparHtml(nomeTipoMovimentacaoEstoquePrincipal(movimento.tipo))}</td>
                <td>${numero(movimento.quantidade || 0)}</td>
                <td>${numero(movimento.saldoAnterior || 0)}</td>
                <td><strong>${numero(movimento.saldoPosterior || 0)}</strong></td>
                <td>${escaparHtml(movimento.responsavel?.nome || "-")}</td>
                <td>${escaparHtml(movimento.observacoes || "-")}</td>
            </tr>
        `).join("");
    } catch (erro) {
        console.error(erro);
        if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="text-center">${escaparHtml(erro.message || "Erro ao carregar histórico.")}</td></tr>`;
    }
}

async function salvarMovimentacaoEstoquePrincipal() {
    if (!produtoEstoquePrincipalId) return;

    const operacao = document.getElementById("estoquePrincipalOperacao").value;
    const observacoes = document.getElementById("estoquePrincipalObservacoes").value.trim();
    const botao = document.getElementById("btnSalvarMovimentacaoEstoquePrincipal");

    let rota;
    let dados;

    if (operacao === "AJUSTE") {
        const novoSaldo = Number(document.getElementById("estoquePrincipalNovoSaldo").value);
        if (!Number.isFinite(novoSaldo) || novoSaldo < 0) {
            mostrarMensagem("Informe um novo saldo válido.");
            return;
        }
        if (!observacoes) {
            mostrarMensagem("Informe o motivo do ajuste de estoque.");
            return;
        }
        rota = `/produtos/${produtoEstoquePrincipalId}/estoque-principal/ajuste`;
        dados = { novoSaldo, observacoes };
    } else {
        const quantidade = Number(document.getElementById("estoquePrincipalQuantidade").value);
        if (!Number.isFinite(quantidade) || quantidade <= 0) {
            mostrarMensagem("Informe a quantidade que está entrando no estoque.");
            return;
        }
        rota = `/produtos/${produtoEstoquePrincipalId}/estoque-principal/entrada`;
        dados = { quantidade, observacoes };

        if (document.getElementById("estoquePrincipalGerarContaPagar")?.checked) {
            const fornecedorId = Number(document.getElementById("estoquePrincipalFornecedor").value);
            const valorTotal = Number(document.getElementById("estoquePrincipalValorTotal").value);
            const formaPagamento = document.getElementById("estoquePrincipalFormaPagamento").value;
            const dataVencimento = document.getElementById("estoquePrincipalVencimento").value;

            if (!fornecedorId) {
                mostrarMensagem("Selecione o fornecedor da compra.");
                return;
            }
            if (!Number.isFinite(valorTotal) || valorTotal <= 0) {
                mostrarMensagem("Informe o valor total da compra.");
                return;
            }
            if (!formaPagamento) {
                mostrarMensagem("Selecione a forma de pagamento.");
                return;
            }
            if (!dataVencimento) {
                mostrarMensagem("Informe o vencimento da compra.");
                return;
            }

            dados = {
                ...dados,
                gerarContaPagar: true,
                fornecedorId,
                valorTotal,
                formaPagamento,
                dataVencimento,
                numeroDocumento: document.getElementById("estoquePrincipalNumeroDocumento").value.trim() || null
            };
        }
    }

    try {
        botao.disabled = true;
        botao.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Registrando...';

        const resposta = await post(rota, dados);
        if (!resposta?.sucesso) {
            throw new Error(resposta?.mensagem || "Não foi possível registrar a movimentação.");
        }

        const id = produtoEstoquePrincipalId;
        await carregarProdutos();
        const atualizado = produtos.find((produto) => produto.id === id);
        atualizarResumoEstoquePrincipal(atualizado);
        document.getElementById("estoquePrincipalQuantidade").value = "";
        document.getElementById("estoquePrincipalNovoSaldo").value = "";
        document.getElementById("estoquePrincipalObservacoes").value = "";
        await carregarMovimentacoesEstoquePrincipal();
        mostrarMensagem(resposta.mensagem || "Movimentação registrada com sucesso.");
    } catch (erro) {
        console.error(erro);
        mostrarMensagem(erro.message || "Erro ao registrar movimentação de estoque.");
    } finally {
        botao.disabled = false;
        botao.innerHTML = '<i class="fas fa-check"></i> Registrar movimentação';
    }
}

function fecharDetalhesProduto() {
    modalDetalhesProduto.classList.remove("active");
    produtoDetalhesId = null;
}

async function excluirProduto(id) {
    const produto = produtos.find(
        (item) => item.id === id
    );

    const nome = produto?.nome || "este produto";

    const confirmou = await confirmarAcao(
        `Deseja realmente excluir ${nome}?`
    );

    if (!confirmou) {
        return;
    }

    try {
        const resposta = await del(
            `/produtos/${id}`
        );

        if (!resposta || !resposta.sucesso) {
            mostrarMensagem(
                resposta?.mensagem ||
                "Erro ao excluir produto."
            );

            return;
        }

        fecharDetalhesProduto();

        await carregarProdutos();

        mostrarMensagem(
            "Produto removido com sucesso."
        );
    } catch (erro) {
        console.error(erro);
        mostrarMensagem("Erro ao excluir produto.");
    }
}

function filtrarProdutos() {
    const pesquisa = document
        .getElementById("pesquisa")
        .value
        .trim()
        .toLowerCase();

    const base = document.getElementById("somenteFiscalPendente")?.checked
        ? produtos.filter(p => !p.fiscalCadastro?.completo) : produtos;
    if (!pesquisa) {
        renderizarTabela(base);
        return;
    }

    const filtrados = base.filter((produto) => {
        const codigo = String(
            produto.codigo || ""
        ).toLowerCase();

        const nome = String(
            produto.nome || ""
        ).toLowerCase();

        const marca = String(
            produto.marca || ""
        ).toLowerCase();

        const categoria = String(
            produto.categoria?.nome || ""
        ).toLowerCase();

        const possuiSku = (
            produto.variacoes || []
        ).some((variacao) =>
            String(variacao.sku || "")
                .toLowerCase()
                .includes(pesquisa)
        );

        return (
            codigo.includes(pesquisa) ||
            nome.includes(pesquisa) ||
            marca.includes(pesquisa) ||
            categoria.includes(pesquisa) ||
            possuiSku
        );
    });

    renderizarTabela(filtrados);
}

function preencherCampoProduto(id, valor) {
    const campo = document.getElementById(id);

    if (campo) {
        if (["ibsCbsSituacaoTributaria", "ibsCbsClassificacaoTributaria"].includes(id) && valor && ![...campo.options].some(o => o.value === valor)) {
            campo.add(new Option(`${valor} — cadastro anterior; revisar tabela oficial`, valor));
        }
        campo.value = valor ?? "";
    }
}

function valorCampoProduto(id) {
    const campo = document.getElementById(id);

    return campo
        ? String(campo.value || "").trim()
        : "";
}

function definirTexto(id, valor) {
    const elemento = document.getElementById(id);

    if (elemento) {
        elemento.textContent = valor ?? "-";
    }
}

function numeroInput(valor) {
    const numeroConvertido = Number(valor);

    return Number.isNaN(numeroConvertido)
        ? 0
        : numeroConvertido;
}

function escaparHtml(valor) {
    return String(valor ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function escaparAtributo(valor) {
    return escaparHtml(valor);
}

modalProduto.addEventListener("click", (event) => {
    if (event.target === modalProduto) {
        fecharModalProduto();
    }
});

modalDetalhesProduto.addEventListener(
    "click",
    (event) => {
        if (event.target === modalDetalhesProduto) {
            fecharDetalhesProduto();
        }
    }
);

modalEstoquePrincipal?.addEventListener("click", (event) => {
    if (event.target === modalEstoquePrincipal) {
        fecharModalEstoquePrincipal();
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") {
        return;
    }

    if (modalEstoquePrincipal?.classList.contains("active")) {
        fecharModalEstoquePrincipal();
        return;
    }

    if (
        modalDetalhesProduto.classList.contains(
            "active"
        )
    ) {
        fecharDetalhesProduto();
        return;
    }

    if (modalProduto.classList.contains("active")) {
        fecharModalProduto();
    }
});

let classificacoesRtc = [];
async function carregarClassificacoesRtc() {
    try {
        const resposta = await get('/produtos/classificacoes-rtc');
        classificacoesRtc = resposta.classificacoes || [];
        const campo = document.getElementById('ibsCbsSituacaoTributaria');
        const csts = new Map(classificacoesRtc.map(c => [c.cst, c.descricaoCst]));
        campo.innerHTML = '<option value="">Selecione</option>' + [...csts].map(([codigo, descricao]) =>
            `<option value="${escaparAtributo(codigo)}">${escaparHtml(codigo + ' — ' + descricao)}</option>`).join('');
    } catch (erro) {
        console.error('Catálogo fiscal indisponível:', erro);
    }
}
function atualizarClassificacoesRtc() {
    const cst = document.getElementById('ibsCbsSituacaoTributaria').value;
    const campo = document.getElementById('ibsCbsClassificacaoTributaria');
    campo.innerHTML = '<option value="">Selecione</option>' + classificacoesRtc.filter(c => c.cst === cst).map(c =>
        `<option value="${escaparAtributo(c.codigo)}">${escaparHtml(c.codigo + ' — ' + c.descricao)}</option>`).join('');
}
