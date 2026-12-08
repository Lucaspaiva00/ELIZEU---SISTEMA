const prisma = require("../config/prisma");
const papeis = { cliente: "clientes", fornecedor: "fornecedores" };
const camposComuns = ["nome", "nomeFantasia", "inscricaoEstadual", "telefone", "celular", "email", "cep",
    "endereco", "numero", "complemento", "bairro", "cidade", "estado"];
const select = Object.fromEntries([...camposComuns, "id", "cpfCnpj", "tipoPessoa", "ativo", "atualizadoEm"].map(campo => [campo, true]));
const digitos = valor => String(valor || "").replace(/\D/g, "");
const documentoValido = valor => /^(\d{11}|\d{14})$/.test(valor);
const falhar = (status, mensagem) => { throw Object.assign(new Error(mensagem), { status }); };
const versao = registro => registro ? `${registro.id}:${registro.atualizadoEm.toISOString()}` : null;

async function carregarRegistros(db, empresaId) {
    const [clientes, fornecedores] = await Promise.all(Object.keys(papeis).map(papel =>
        db[papel].findMany({ where: { empresaId }, select, orderBy: { id: "asc" } })
    ));
    return { cliente: clientes, fornecedor: fornecedores };
}

async function listar(empresaId) {
    const contatos = new Map();
    for (const [papel, registros] of Object.entries(await carregarRegistros(prisma, empresaId))) {
        for (const registro of registros) {
            const documento = digitos(registro.cpfCnpj);
            const chave = documentoValido(documento) ? documento : `${papel}:${registro.id}`;
            const contato = contatos.get(chave) || { ...registro, documento, papeis: {}, versoes: {}, conflito: false };
            if (registro.ativo && (!contato.ativo || registro.atualizadoEm > contato.atualizadoEm)) {
                Object.assign(contato, registro);
            }
            if (Object.hasOwn(contato.versoes, papel)) contato.conflito = true;
            contato.papeis[papel] ||= registro.ativo;
            contato.versoes[papel] = versao(registro);
            contatos.set(chave, contato);
        }
    }
    return [...contatos.values()].filter(contato => Object.values(contato.papeis).some(Boolean))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

async function salvar(usuario, entrada) {
    const documento = digitos(entrada.cpfCnpj);
    if (!documentoValido(documento)) falhar(400, "Informe um CPF de 11 dígitos ou um CNPJ de 14 dígitos.");

    const dados = Object.fromEntries(camposComuns.map(campo => [campo, String(entrada[campo] ?? "").trim() || null]));
    const tipoPessoa = documento.length === 14 ? "JURIDICA" : "FISICA";
    if (!dados.nome) falhar(400, "Informe o nome ou a razão social.");
    if (dados.estado) dados.estado = dados.estado.toUpperCase();

    await prisma.$transaction(async tx => {
        const registros = await carregarRegistros(tx, usuario.empresaId);
        const alteracoes = [];
        for (const [papel, permissao] of Object.entries(papeis)) {
            const correspondencias = registros[papel].filter(registro => digitos(registro.cpfCnpj) === documento);
            if (correspondencias.length > 1) falhar(409, "Há cadastros duplicados com este documento. Confira os registros antes de editar.");
            const registro = correspondencias[0];
            if (versao(registro) !== (entrada.versoes?.[papel] || null)) {
                falhar(409, "Já existe um cadastro ou ele foi alterado. Reabra o contato na lista para continuar.");
            }
            const selecionado = entrada.papeis?.[papel] === true;
            if (registro?.ativo && !selecionado) falhar(400, "Mantenha os papéis ativos neste cadastro.");
            if (!selecionado) continue;
            const operacao = registro ? "editar" : "criar";
            if (usuario.perfil !== "ADMIN" && !(Array.isArray(usuario.permissoes) && usuario.permissoes.includes(`${permissao}.${operacao}`))) {
                falhar(403, "Seu usuário não tem permissão para salvar todos os papéis selecionados.");
            }
            alteracoes.push({ papel, registro });
        }
        if (!alteracoes.length) falhar(400, "Selecione Cliente, Fornecedor ou ambos.");

        for (const { papel, registro } of alteracoes) {
            const campos = { ...dados, tipoPessoa, ativo: true };
            if (registro) {
                await tx[papel].update({ where: { id: registro.id }, data: campos });
            } else {
                await tx[papel].create({ data: { ...campos, cpfCnpj: documento, empresaId: usuario.empresaId } });
            }
        }
    }, { isolationLevel: "Serializable" });
}

module.exports = { listar, salvar };
