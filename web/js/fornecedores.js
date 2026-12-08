let fornecedores = [];
let fornecedorEditandoId = null;
let consultaCnpjFornecedor = null;

document.addEventListener("DOMContentLoaded", () => {
    const documento = document.getElementById("fornecedorCpfCnpj");
    documento.addEventListener("input", () => {
        mostrarFornecedoresComMesmoDocumento();
        buscarCnpjFornecedor();
    });
    documento.addEventListener("blur", () => buscarCnpjFornecedor());
    document.getElementById("fornecedorTipoPessoa").addEventListener("change", () => buscarCnpjFornecedor());
    document.getElementById("btnBuscarCnpjFornecedor").addEventListener("click", () => buscarCnpjFornecedor(true));
    carregarFornecedores();
});

function mostrarFornecedoresComMesmoDocumento() {
    const documento = campoF("fornecedorCpfCnpj").replace(/\D/g, "");
    const aviso = document.getElementById("fornecedoresMesmoDocumento");
    const encontrados = [11, 14].includes(documento.length) ? fornecedores.filter(f =>
        f.id !== fornecedorEditandoId && String(f.cpfCnpj || "").replace(/\D/g, "") === documento
    ) : [];
    aviso.textContent = encontrados.length
        ? "Já cadastrado: " + encontrados.map(f => f.nomeFantasia || f.nome).join(", ")
        : "";
}

function escF(valor) {
    return String(valor ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;");
}

async function carregarFornecedores() {
    try {
        const r = await get("/fornecedores");
        if (!r?.sucesso) throw new Error(r?.mensagem || "Erro ao carregar fornecedores.");
        fornecedores = r.fornecedores || [];
        renderizarFornecedores();
    } catch (e) {
        console.error(e);
        mostrarMensagem(e.message || "Erro ao carregar fornecedores.");
    }
}

function renderizarFornecedores() {
    const tbody = document.getElementById("tabelaFornecedores");
    const busca = (document.getElementById("pesquisaFornecedor")?.value || "").trim().toLowerCase();
    const lista = fornecedores.filter(f => !busca || [f.nome,f.nomeFantasia,f.cpfCnpj,f.email,f.telefone,f.celular].some(v => String(v||"").toLowerCase().includes(busca)));
    if (!lista.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center">Nenhum fornecedor cadastrado.</td></tr>';
        return;
    }
    tbody.innerHTML = lista.map(f => `<tr>
        <td><strong>${escF(f.nomeFantasia || f.nome)}</strong><div style="font-size:12px;opacity:.65;">${escF(f.nome)}</div></td>
        <td>${escF(f.cpfCnpj)}</td>
        <td>${escF(f.email || f.celular || f.telefone || "—")}</td>
        <td>${f.pixChave ? '<span class="badge badge-success">Pix cadastrado</span>' : '<span class="badge badge-secondary">Não cadastrado</span>'}</td>
        <td><span class="badge ${f.ativo ? "badge-success" : "badge-danger"}">${f.ativo ? "Ativo" : "Inativo"}</span></td>
        <td><div class="table-actions"><button class="btn btn-light" title="Histórico" onclick="abrirHistoricoFornecedor(${f.id})"><i class="fas fa-chart-line"></i></button><button class="btn btn-warning" onclick="editarFornecedor(${f.id})"><i class="fas fa-edit"></i></button><button class="btn btn-danger" onclick="excluirFornecedor(${f.id})"><i class="fas fa-trash"></i></button></div></td>
    </tr>`).join("");
}

function campoF(id) { return document.getElementById(id)?.value?.trim() || ""; }
function optF(id) { const v=campoF(id); return v || null; }
function setF(id,v) { const el=document.getElementById(id); if(el) el.value=v ?? ""; }

async function buscarCnpjFornecedor(manual = false) {
    const documento = () => campoF("fornecedorCpfCnpj").replace(/\D/g, "");
    const cnpj = documento();

    if (cnpj.length !== 14 || (!manual && campoF("fornecedorTipoPessoa") !== "JURIDICA")) {
        consultaCnpjFornecedor = null;
        if (manual) mostrarMensagem("Informe os 14 dígitos do CNPJ para consultar.");
        return;
    }

    if (consultaCnpjFornecedor?.cnpj === cnpj && (consultaCnpjFornecedor.pendente || !manual)) return;
    const consulta = { cnpj, pendente: true };
    consultaCnpjFornecedor = consulta;
    const atual = () => consultaCnpjFornecedor === consulta && documento() === cnpj
        && document.getElementById("modalFornecedor").classList.contains("active");
    const indisponivel = "Consulta de CNPJ indisponível. Tente novamente ou preencha os dados manualmente.";

    try {
        const empresa = await consultarDadosCnpj(cnpj);
        if (!empresa) {
            if (atual()) mostrarMensagem("CNPJ não encontrado. Confira o número informado.");
            return;
        }
        if (!atual()) return;

        setF("fornecedorTipoPessoa", "JURIDICA");
        const campos = {
            fornecedorNome: empresa.razao_social,
            fornecedorNomeFantasia: empresa.nome_fantasia,
            fornecedorTelefone: empresa.ddd_telefone_1,
            fornecedorEmail: empresa.email,
            fornecedorCep: empresa.cep,
            fornecedorEndereco: empresa.logradouro,
            fornecedorNumero: empresa.numero,
            fornecedorComplemento: empresa.complemento,
            fornecedorBairro: empresa.bairro,
            fornecedorCidade: empresa.municipio,
            fornecedorEstado: empresa.uf
        };
        for (const [id, valor] of Object.entries(campos)) {
            if (String(valor ?? "").trim()) setF(id, valor);
        }
    } catch {
        if (atual()) mostrarMensagem(indisponivel);
    } finally {
        consulta.pendente = false;
    }
}

function abrirModalFornecedor() {
    consultaCnpjFornecedor = null;
    fornecedorEditandoId = null;
    document.getElementById("formFornecedor").reset();
    mostrarFornecedoresComMesmoDocumento();
    document.getElementById("fornecedorTipoPessoa").value = "JURIDICA";
    document.getElementById("tituloModalFornecedor").textContent = "Cadastro de Fornecedor";
    document.getElementById("modalFornecedor").classList.add("active");
}
function fecharModalFornecedor() { consultaCnpjFornecedor = null; document.getElementById("modalFornecedor").classList.remove("active"); fornecedorEditandoId=null; }

function payloadFornecedor() {
    return {
        tipoPessoa: campoF("fornecedorTipoPessoa"), nome: campoF("fornecedorNome"), nomeFantasia: optF("fornecedorNomeFantasia"),
        cpfCnpj: campoF("fornecedorCpfCnpj"), inscricaoEstadual: optF("fornecedorInscricaoEstadual"), email: optF("fornecedorEmail"),
        telefone: optF("fornecedorTelefone"), celular: optF("fornecedorCelular"), cep: optF("fornecedorCep"), endereco: optF("fornecedorEndereco"),
        numero: optF("fornecedorNumero"), complemento: optF("fornecedorComplemento"), bairro: optF("fornecedorBairro"), cidade: optF("fornecedorCidade"),
        estado: optF("fornecedorEstado")?.toUpperCase(), pixTipo: optF("fornecedorPixTipo"), pixChave: optF("fornecedorPixChave"),
        bancoNome: optF("fornecedorBancoNome"), bancoAgencia: optF("fornecedorBancoAgencia"), bancoConta: optF("fornecedorBancoConta"),
        observacoes: optF("fornecedorObservacoes"), ativo: true
    };
}

async function salvarFornecedor() {
    try {
        const dados=payloadFornecedor();
        if(!dados.nome) throw new Error("Informe o nome/razão social.");
        if(!dados.cpfCnpj) throw new Error("Informe o CPF/CNPJ.");
        const r=fornecedorEditandoId ? await put(`/fornecedores/${fornecedorEditandoId}`,dados) : await post("/fornecedores",dados);
        if(!r?.sucesso) throw new Error(r?.mensagem || "Erro ao salvar fornecedor.");
        fecharModalFornecedor(); await carregarFornecedores(); mostrarMensagem("Fornecedor salvo com sucesso.");
    } catch(e) { mostrarMensagem(e.message || "Erro ao salvar fornecedor."); }
}

function editarFornecedor(id) {
    const f=fornecedores.find(x=>x.id===id); if(!f) return;
    consultaCnpjFornecedor = null;
    fornecedorEditandoId=id;
    const mapa={fornecedorTipoPessoa:f.tipoPessoa,fornecedorNome:f.nome,fornecedorNomeFantasia:f.nomeFantasia,fornecedorCpfCnpj:f.cpfCnpj,fornecedorInscricaoEstadual:f.inscricaoEstadual,fornecedorEmail:f.email,fornecedorTelefone:f.telefone,fornecedorCelular:f.celular,fornecedorCep:f.cep,fornecedorEndereco:f.endereco,fornecedorNumero:f.numero,fornecedorComplemento:f.complemento,fornecedorBairro:f.bairro,fornecedorCidade:f.cidade,fornecedorEstado:f.estado,fornecedorPixTipo:f.pixTipo,fornecedorPixChave:f.pixChave,fornecedorBancoNome:f.bancoNome,fornecedorBancoAgencia:f.bancoAgencia,fornecedorBancoConta:f.bancoConta,fornecedorObservacoes:f.observacoes};
    Object.entries(mapa).forEach(([id,v])=>setF(id,v));
    mostrarFornecedoresComMesmoDocumento();
    document.getElementById("tituloModalFornecedor").textContent="Editar Fornecedor";
    document.getElementById("modalFornecedor").classList.add("active");
}

async function excluirFornecedor(id) {
    if(!await confirmarAcao("Deseja remover este fornecedor?")) return;
    try { const r=await del(`/fornecedores/${id}`); if(!r?.sucesso) throw new Error(r?.mensagem||"Erro."); await carregarFornecedores(); mostrarMensagem(r.mensagem||"Fornecedor removido."); } catch(e){ mostrarMensagem(e.message); }
}

function moedaF(valor){ return Number(valor||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }

async function abrirHistoricoFornecedor(id) {
    try {
        const r = await get(`/compras/fornecedor/${id}/resumo`);
        if (!r?.sucesso) throw new Error(r?.mensagem || "Erro ao carregar histórico.");
        const dados = r.resumo;
        const f = dados.fornecedor;
        document.getElementById("historicoFornecedorTitulo").textContent = f.nomeFantasia || f.nome;
        document.getElementById("histTotalComprado").textContent = moedaF(dados.indicadores.totalComprado);
        document.getElementById("histQtdCompras").textContent = dados.indicadores.quantidadeCompras || 0;
        document.getElementById("histEmAberto").textContent = moedaF(dados.indicadores.emAberto);
        document.getElementById("histVencido").textContent = moedaF(dados.indicadores.vencido);
        document.getElementById("histDadosPagamento").innerHTML = [
            f.pixChave ? `<p><strong>Pix:</strong> ${escF(f.pixTipo || "")} — ${escF(f.pixChave)}</p>` : "<p>Pix não cadastrado.</p>",
            f.bancoNome ? `<p><strong>Banco:</strong> ${escF(f.bancoNome)} | Ag. ${escF(f.bancoAgencia || "—")} | Conta ${escF(f.bancoConta || "—")}</p>` : ""
        ].join("");
        document.getElementById("histProdutosFornecedor").innerHTML = (dados.produtosMaisComprados || []).length
            ? dados.produtosMaisComprados.map(p=>`<tr><td>${escF(p.nome)}</td><td>${Number(p.quantidade||0).toLocaleString("pt-BR")}</td><td>${moedaF(p.valor)}</td></tr>`).join("")
            : '<tr><td colspan="3" class="text-center">Sem compras registradas.</td></tr>';
        document.getElementById("histComprasFornecedor").innerHTML = (dados.comprasRecentes || []).length
            ? dados.comprasRecentes.map(c=>`<tr><td>#${String(c.numero).padStart(5,"0")}</td><td>${new Date(c.dataCompra).toLocaleDateString("pt-BR")}</td><td>${c.itens?.length||0}</td><td><strong>${moedaF(c.total)}</strong></td></tr>`).join("")
            : '<tr><td colspan="4" class="text-center">Sem compras registradas.</td></tr>';
        document.getElementById("modalHistoricoFornecedor").classList.add("active");
    } catch (e) {
        mostrarMensagem(e.message || "Erro ao carregar histórico do fornecedor.");
    }
}

function fecharHistoricoFornecedor(){ document.getElementById("modalHistoricoFornecedor").classList.remove("active"); }
