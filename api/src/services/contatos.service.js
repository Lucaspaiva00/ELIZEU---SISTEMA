const prisma = require("../config/prisma");
const papeis = { cliente: "clientes", fornecedor: "fornecedores" };
const camposComuns = ["nome", "nomeFantasia", "inscricaoEstadual", "telefone", "celular", "email", "cep",
    "endereco", "numero", "complemento", "bairro", "cidade", "estado"];
const camposPorPapel = {
    cliente: ["quadra", "lote", "limiteCredito", "prazoPagamentoPadrao", "observacoes"],
    fornecedor: ["pixTipo", "pixChave", "bancoNome", "bancoAgencia", "bancoConta", "observacoes"]
};
const select = Object.fromEntries([...camposComuns, "id", "cpfCnpj", "tipoPessoa", "ativo", "atualizadoEm"].map(campo => [campo, true]));
const digitos = valor => String(valor || "").replace(/\D/g, "");
const documentoValido = valor => /^(\d{11}|\d{14})$/.test(valor);
const falhar = (status, mensagem) => { throw Object.assign(new Error(mensagem), { status }); };
const versao = registro => registro ? `${registro.id}:${registro.atualizadoEm.toISOString()}` : null;

async function carregarRegistros(db, empresaId) {
    const [clientes, fornecedores] = await Promise.all(Object.keys(papeis).map(papel =>
        db[papel].findMany({ where: { empresaId }, select: { ...select, ...Object.fromEntries(camposPorPapel[papel].map(campo => [campo, true])) }, orderBy: { id: "asc" } })
    ));
    return { cliente: clientes, fornecedor: fornecedores };
}

async function listar(empresaId) {
    const contatos = new Map();
    for (const [papel, registros] of Object.entries(await carregarRegistros(prisma, empresaId))) {
        for (const registro of registros) {
            const documento = documentoDoRegistro(registro.cpfCnpj);
            const chave = documentoValido(documento) ? documento : `${papel}:${registro.id}`;
            const resumo = Object.fromEntries(Object.keys(select).map(campo => [campo, registro[campo]]));
            const contato = contatos.get(chave) || { ...resumo, chave, documento, papeis: {}, versoes: {}, dadosPorPapel: {}, conflito: false };
            const registroPrioritario = (registro.ativo && !contato.ativo)
                || (registro.ativo === contato.ativo && registro.atualizadoEm > contato.atualizadoEm);
            const alternativo = registroPrioritario ? { ...contato } : resumo;
            if (registroPrioritario) Object.assign(contato, resumo);
            for (const campo of camposComuns) {
                if (!contato[campo] && alternativo[campo]) contato[campo] = alternativo[campo];
            }
            if (Object.hasOwn(contato.versoes, papel)) contato.conflito = true;
            contato.papeis[papel] ||= registro.ativo;
            contato.versoes[papel] = versao(registro);
            contato.dadosPorPapel[papel] = Object.fromEntries(camposPorPapel[papel].map(campo => [campo, registro[campo]]));
            contatos.set(chave, contato);
        }
    }
    return [...contatos.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

async function salvar(usuario, entrada) {
    const documento = documentoDoRegistro(entrada.cpfCnpj);
    const chaveLegada = /^(cliente|fornecedor):([1-9]\d*)$/.exec(entrada.chave || "");
    if (!documentoValido(documento) && (!chaveLegada || String(entrada.cpfCnpj || "").trim())) {
        falhar(400, "Informe um CPF de 11 dígitos ou um CNPJ de 14 dígitos.");
    }

    const dados = Object.fromEntries(camposComuns.map(campo => [campo, String(entrada[campo] ?? "").trim() || null]));
    const tipoPessoa = documento.length === 14 ? "JURIDICA" : "FISICA";
    if (!dados.nome) falhar(400, "Informe o nome ou a razão social.");
    if (dados.estado) dados.estado = dados.estado.toUpperCase();

    await prisma.$transaction(async tx => {
        const registros = await carregarRegistros(tx, usuario.empresaId);
        const legado = chaveLegada && registros[chaveLegada[1]].find(registro =>
            registro.id === Number(chaveLegada[2]) && !documentoValido(documentoDoRegistro(registro.cpfCnpj))
        );
        if (chaveLegada && !legado) falhar(409, "O cadastro mudou. Reabra o contato para continuar.");
        const alteracoes = [];
        for (const [papel, permissao] of Object.entries(papeis)) {
            const correspondencias = registros[papel].filter(registro =>
                (legado && chaveLegada[1] === papel && registro.id === legado.id)
                || (documentoValido(documento) && documentoDoRegistro(registro.cpfCnpj) === documento)
            );
            if (correspondencias.length > 1) falhar(409, "Há cadastros duplicados com este documento. Confira os registros antes de editar.");
            const registro = correspondencias[0];
            if (versao(registro) !== (entrada.versoes?.[papel] || null)) {
                falhar(409, "Já existe um cadastro ou ele foi alterado. Reabra o contato na lista para continuar.");
            }
            const selecionado = entrada.papeis?.[papel] === true;
            if (!selecionado && !registro?.ativo) continue;
            if (selecionado && !registro && !documentoValido(documento)) {
                falhar(400, "Informe CPF ou CNPJ antes de adicionar um novo papel.");
            }
            const operacao = selecionado ? (registro ? "editar" : "criar") : "excluir";
            if (usuario.perfil !== "ADMIN" && !(Array.isArray(usuario.permissoes) && usuario.permissoes.includes(`${permissao}.${operacao}`))) {
                falhar(403, "Seu usuário não tem permissão para salvar todos os papéis selecionados.");
            }
            alteracoes.push({ papel, registro, selecionado });
        }
        if (!alteracoes.length) falhar(400, "Selecione Cliente, Fornecedor ou ambos.");

        for (const { papel, registro, selecionado } of alteracoes) {
            const campos = selecionado
                ? { ...dados, tipoPessoa: documento ? tipoPessoa : registro.tipoPessoa, ativo: true,
                    ...prepararDadosDoPapel(papel, entrada.dadosPorPapel?.[papel]) }
                : { ativo: false };
            if (selecionado && legado && documento) campos.cpfCnpj = documento;
            if (registro) {
                await tx[papel].update({ where: { id: registro.id }, data: campos });
            } else {
                await tx[papel].create({ data: { ...campos, cpfCnpj: documento, empresaId: usuario.empresaId } });
            }
        }
    }, { isolationLevel: "Serializable" });
}

function prepararDadosDoPapel(papel, entrada = {}) {
    const dados = {};
    entrada ||= {};
    for (const campo of camposPorPapel[papel]) {
        if (!Object.hasOwn(entrada, campo)) continue;
        const valor = String(entrada[campo] ?? "").trim();
        if (["limiteCredito", "prazoPagamentoPadrao"].includes(campo)) {
            const formato = campo === "limiteCredito" ? /^\d{1,10}(\.\d{1,2})?$/ : /^\d{1,9}$/;
            if (valor && !formato.test(valor)) falhar(400, "Informe um limite de crédito ou prazo de pagamento válido.");
            dados[campo] = valor ? Number(valor) : null;
        } else {
            dados[campo] = valor || null;
        }
    }
    return dados;
}

async function localizarPorDocumento(db, papel, empresaId, documento) {
    if (!documentoValido(documento)) return [];
    if (papel === "cliente") {
        return db.$queryRaw`SELECT * FROM "Cliente"
            WHERE "empresaId" = ${empresaId} AND regexp_replace("cpfCnpj", '[^0-9]', '', 'g') = ${documento}
            AND "cpfCnpj" NOT LIKE 'SACMAIS-%' LIMIT 2`;
    }
    return db.$queryRaw`SELECT * FROM "Fornecedor"
        WHERE "empresaId" = ${empresaId} AND regexp_replace("cpfCnpj", '[^0-9]', '', 'g') = ${documento} LIMIT 2`;
}

async function salvarPapel(papel, dados, id, db = prisma) {
    const executar = async tx => {
        const modelo = tx[papel];
        const existente = id ? await modelo.findFirst({ where: { id, empresaId: dados.empresaId } }) : null;
        if (id && !existente) falhar(404, "Cadastro não encontrado para esta empresa.");

        const documento = documentoDoRegistro(dados.cpfCnpj ?? existente?.cpfCnpj);
        const duplicados = await localizarPorDocumento(tx, papel, dados.empresaId, documento);
        if (duplicados.some(registro => registro.id !== id)) falhar(409, "Já existe um cadastro com este CPF/CNPJ.");

        const outroPapel = papel === "cliente" ? "fornecedor" : "cliente";
        const anterior = documentoDoRegistro(existente?.cpfCnpj);
        const [outros, anteriores] = await Promise.all([
            localizarPorDocumento(tx, outroPapel, dados.empresaId, documento),
            anterior && anterior !== documento ? localizarPorDocumento(tx, outroPapel, dados.empresaId, anterior) : []
        ]);
        if (anteriores.length || outros.length > 1) {
            falhar(409, "Confira o documento e os papéis do contato no Cadastro unificado.");
        }
        const outro = outros[0];
        const campos = { ...dados };
        if (outro) {
            const comuns = {};
            for (const campo of [...camposComuns, "tipoPessoa"]) {
                if (existente && Object.hasOwn(dados, campo) && dados[campo] !== existente[campo]) {
                    comuns[campo] = dados[campo];
                } else if (!existente && (outro[campo] == null || outro[campo] === "") && dados[campo] != null) {
                    comuns[campo] = dados[campo];
                } else if (!existente && outro[campo] != null && outro[campo] !== "") {
                    campos[campo] = outro[campo];
                }
            }
            if (Object.keys(comuns).length) {
                await tx[outroPapel].update({ where: { id: outro.id }, data: comuns });
            }
        }
        if (existente) return modelo.update({ where: { id }, data: campos });
        return modelo.create({ data: campos });
    };
    if (db !== prisma) return executar(db);
    return prisma.$transaction(executar, { isolationLevel: "Serializable" });
}

function documentoDoRegistro(valor) {
    return String(valor || "").startsWith("SACMAIS-") ? "" : digitos(valor);
}

module.exports = { listar, salvar, salvarPapel, localizarPorDocumento };
