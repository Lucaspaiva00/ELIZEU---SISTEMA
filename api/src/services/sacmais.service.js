const prisma = require("../config/prisma");
const { salvarPapel, localizarPorDocumento } = require("./contatos.service");

const BASE_URL = (process.env.SACMAIS_API_URL || "https://api1.sacmais.com.br/api").replace(/\/$/, "");

function texto(valor) {
    if (valor === undefined || valor === null) return null;
    const normalizado = String(valor).trim();
    return normalizado || null;
}

function somenteDigitos(valor) {
    const normalizado = texto(valor);
    return normalizado ? normalizado.replace(/\D/g, "") : null;
}

function chaveCampo(valor) {
    return String(valor || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function mapearCamposExtras(...fontes) {
    const mapa = {};

    const adicionar = (chaveOriginal, valorOriginal) => {
        const chave = chaveCampo(chaveOriginal);
        const valor = texto(valorOriginal);
        if (chave && valor && !mapa[chave]) mapa[chave] = valor;
    };

    for (const fonte of fontes) {
        if (!fonte) continue;

        if (Array.isArray(fonte)) {
            for (const item of fonte) {
                if (!item || typeof item !== "object") continue;

                const chave = primeiro(
                    item.name,
                    item.label,
                    item.key,
                    typeof item.field === "string" ? item.field : null,
                    item.campo,
                    item.title,
                    item?.field?.name,
                    item?.field?.label
                );

                const valor = primeiro(
                    item.value,
                    item.valor,
                    item.text,
                    item.content,
                    item.answer,
                    item.resposta
                );

                adicionar(chave, valor);
            }
            continue;
        }

        if (typeof fonte === "object") {
            for (const [chave, valor] of Object.entries(fonte)) {
                if (valor && typeof valor === "object" && !Array.isArray(valor)) {
                    adicionar(
                        primeiro(valor.name, valor.label, valor.key, chave),
                        primeiro(valor.value, valor.valor, valor.text, valor.content, valor.answer)
                    );
                } else {
                    adicionar(chave, valor);
                }
            }
        }
    }

    return mapa;
}

function valorExtra(mapa, ...aliases) {
    for (const alias of aliases) {
        const valor = mapa[chaveCampo(alias)];
        if (texto(valor)) return texto(valor);
    }
    return null;
}

function primeiro(...valores) {
    return valores.find((valor) => texto(valor));
}

function contatoDoPayload(payload) {
    if (payload?.data?.contact) return payload.data.contact;
    if (payload?.contact) return payload.contact;
    if (payload?.data && !payload?.data?.contact) return payload.data;
    return payload || {};
}

function normalizarDocumento(valor) {
    const digitos = somenteDigitos(valor);
    return digitos && [11, 14].includes(digitos.length) ? digitos : null;
}

function mapearContato(payload) {
    const contato = contatoDoPayload(payload);
    const extras = mapearCamposExtras(
        contato.additionalFields,
        contato.additional_fields,
        contato.extraInfo,
        contato.extra_info,
        contato.customFields,
        contato.custom_fields,
        contato.fields,
        contato.attributes
    );

    const nome = primeiro(
        contato.name,
        contato.nome,
        contato.fullName,
        contato.full_name,
        valorExtra(extras, "nome", "nome completo", "cliente")
    );

    const telefoneBruto = primeiro(
        contato.number,
        contato.contactNumber,
        contato.contact_number,
        contato.phone,
        contato.telefone,
        contato.whatsapp,
        valorExtra(extras, "telefone", "celular", "whatsapp", "numero", "número")
    );

    const telefone = texto(telefoneBruto);
    const telefoneId = somenteDigitos(telefoneBruto);

    const documento = normalizarDocumento(primeiro(
        contato.document,
        contato.documento,
        contato.cpfCnpj,
        contato.cpf_cnpj,
        contato.cpf,
        contato.cnpj,
        contato.documentNumber,
        contato.document_number,
        contato.taxId,
        contato.tax_id,
        valorExtra(
            extras,
            "cpf/cnpj",
            "cpf cnpj",
            "cpf_cnpj",
            "cpfcnpj",
            "cpf",
            "cnpj",
            "documento",
            "document",
            "documento cpf cnpj"
        )
    ));

    // Alguns contatos chegam no webhook antes de o operador registrar o nome.
    // Não perdemos o lead por isso; o ERP permite completar o cadastro depois.
    const nomeUtilizavel = nome && /[A-Za-zÀ-ÿ]/.test(nome)
        ? nome
        : "Contato SacMais";

    if (!documento && !telefoneId) {
        throw new Error("Contato SacMais sem CPF/CNPJ e sem telefone.");
    }

    const tags = Array.isArray(contato.tags)
        ? contato.tags.map((tag) => texto(tag?.name || tag?.label || tag)).filter(Boolean)
        : [];

    const observacoes = [];
    if (tags.length) observacoes.push(`Tags SacMais: ${tags.join(", ")}`);

    const valor = valorExtra(extras, "valor r$", "valor r", "valor", "valor_r");
    if (valor) observacoes.push(`Valor R$: ${valor}`);

    const duracao = valorExtra(
        extras,
        "duracao da conexao",
        "duração da conexão",
        "duracao_da_conexao"
    );
    if (duracao) observacoes.push(`Duração da conexão: ${duracao}`);

    return {
        sacmaisId: texto(primeiro(contato.id, contato.uuid, contato.contactId, contato.contact_id, telefoneId)),
        nome: texto(nomeUtilizavel),
        // O placeholder técnico só existe porque cpfCnpj é obrigatório no banco.
        // Assim que o SacMais enviar CPF/CNPJ real, a sincronização substitui este valor.
        cpfCnpj: documento || `SACMAIS-${telefoneId}`,
        telefone,
        celular: telefone,
        email: texto(primeiro(contato.email, valorExtra(extras, "email", "e-mail"))),
        tipoPessoa: documento?.length === 14 ? "JURIDICA" : "FISICA",
        cep: texto(primeiro(contato.cep, valorExtra(extras, "cep"))),
        endereco: texto(primeiro(
            contato.endereco,
            contato.address,
            valorExtra(extras, "endereco", "endereço", "logradouro", "rua")
        )),
        numero: texto(primeiro(contato.addressNumber, contato.numeroEndereco, valorExtra(extras, "numero endereco", "número endereço", "numero"), contato.numero)),
        complemento: texto(primeiro(contato.complemento, valorExtra(extras, "complemento"))),
        quadra: texto(primeiro(contato.quadra, valorExtra(extras, "quadra", "qd", "qdr"))),
        lote: texto(primeiro(contato.lote, valorExtra(extras, "lote", "lt"))),
        bairro: texto(primeiro(contato.bairro, valorExtra(extras, "bairro"))),
        cidade: texto(primeiro(contato.cidade, contato.city, valorExtra(extras, "cidade"))),
        estado: texto(primeiro(contato.estado, contato.uf, valorExtra(extras, "estado", "uf")))?.toUpperCase(),
        observacoes: observacoes.length ? observacoes.join(" | ") : null,
        ativo: true
    };
}

async function requisicaoSacMais(path, options = {}) {
    const token = process.env.SACMAIS_API_TOKEN;
    if (!token) {
        throw new Error("SACMAIS_API_TOKEN não configurado na API do ERP.");
    }

    const resposta = await fetch(`${BASE_URL}${path}`, {
        ...options,
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            x_token: token,
            ...(options.headers || {})
        }
    });

    const textoResposta = await resposta.text();
    let body = null;

    try {
        body = textoResposta ? JSON.parse(textoResposta) : null;
    } catch {
        body = textoResposta;
    }

    if (!resposta.ok) {
        const detalhe = typeof body === "string" ? body : JSON.stringify(body);
        throw new Error(`SacMais ${resposta.status}: ${detalhe || "erro sem corpo"}`);
    }

    return body;
}

async function localizarCliente(empresaId, dados, db = prisma) {
    const documento = normalizarDocumento(dados.cpfCnpj.startsWith("SACMAIS-") ? null : dados.cpfCnpj);
    const vinculado = dados.sacmaisId ? await db.cliente.findUnique({
        where: { empresaId_sacmaisId: { empresaId, sacmaisId: dados.sacmaisId } }
    }) : null;
    const peloDocumento = await localizarPorDocumento(db, "cliente", empresaId, documento);
    if (peloDocumento.length > 1 || (vinculado && peloDocumento[0] && vinculado.id !== peloDocumento[0].id)) {
        throw new Error("O CPF/CNPJ e o vínculo SacMais apontam para cadastros diferentes. Confira o Cadastro unificado.");
    }
    if (vinculado || peloDocumento[0]) return vinculado || peloDocumento[0];

    const telefone = somenteDigitos(dados.telefone);
    if (!telefone) return null;
    const candidatos = await db.$queryRaw`SELECT * FROM "Cliente"
        WHERE "empresaId" = ${empresaId}
        AND ("sacmaisId" IS NULL OR "sacmaisId" = ${dados.sacmaisId})
        AND (regexp_replace("telefone", '[^0-9]', '', 'g') = ${telefone}
            OR regexp_replace("celular", '[^0-9]', '', 'g') = ${telefone})
        LIMIT 2`;
    if (candidatos.length !== 1) return null;
    const [cliente] = candidatos;
    const documentoExistente = cliente.cpfCnpj.startsWith("SACMAIS-") ? null : normalizarDocumento(cliente.cpfCnpj);
    return documentoExistente && documento && documentoExistente !== documento ? null : cliente;
}

// A importação recorrente não deve apagar bairro/cidade, endereços ou
// observações corrigidos manualmente no ERP quando a SacMais retornar null.
function atualizarSomenteDadosAusentes(existente, dados) {
    const atualizacao = {
        sincronizadoSacMaisEm: new Date(),
        ativo: existente.ativo
    };
    if (!existente.sacmaisId && dados.sacmaisId) {
        atualizacao.sacmaisId = dados.sacmaisId;
    }
    // Não converte clientes originalmente manuais em cadastros sob controle da SacMais.
    if (!existente.origemCadastro) atualizacao.origemCadastro = "SACMAIS";

    const vazio = (valor) => valor == null || String(valor).trim() === "";
    const apelido = (nome) => !nome || String(nome).trim().toLowerCase() === "contato sacmais";
    if (apelido(existente.nome) && !apelido(dados.nome)) atualizacao.nome = dados.nome;

    const documentoReal = valor => !String(valor || "").startsWith("SACMAIS-") && Boolean(normalizarDocumento(valor));
    if (!documentoReal(existente.cpfCnpj) && documentoReal(dados.cpfCnpj)) {
        atualizacao.cpfCnpj = dados.cpfCnpj;
        atualizacao.tipoPessoa = dados.tipoPessoa;
    }

    // Dados inicialmente incompletos podem ser enriquecidos. Campos que
    // o Elizeu já completou são preservados mesmo após novas sincronizações.
    const preencher = [
        "telefone", "celular", "email", "cep", "endereco", "numero",
        "complemento", "quadra", "lote", "bairro", "cidade", "estado", "observacoes"
    ];
    for (const campo of preencher) {
        if (vazio(existente[campo]) && !vazio(dados[campo])) {
            atualizacao[campo] = dados[campo];
        }
    }
    return atualizacao;
}

async function salvarContato(empresaId, payload) {
    const dados = mapearContato(payload);
    return prisma.$transaction(async tx => {
        const existente = await localizarCliente(empresaId, dados, tx);
        const data = existente
            ? atualizarSomenteDadosAusentes(existente, dados)
            : { ...dados, origemCadastro: "SACMAIS", sincronizadoSacMaisEm: new Date() };
        const cliente = await salvarPapel("cliente", { ...data, empresaId }, existente?.id, tx);
        return { acao: existente ? "atualizado" : "criado", cliente };
    }, { isolationLevel: "Serializable" });
}

async function receberWebhook(empresaId, payload) {
    // Ao cadastrar uma URL em POST /webhooks, o SacMais faz uma chamada de
    // validação/handshake para conferir se o endpoint está acessível. Essa
    // chamada não necessariamente contém um contato. Ela deve receber HTTP 200
    // e NÃO deve ser tratada como cadastro de cliente.
    if (!payload || typeof payload !== "object") {
        return {
            validacao: true,
            processado: false,
            motivo: "Handshake do webhook recebido sem payload de contato."
        };
    }

    const evento = texto(payload.event);
    const contato = payload?.data?.contact || payload?.contact || null;

    // Sem evento de contacts ou sem objeto contact = validação/health-check.
    // Respondemos sucesso para permitir que o SacMais aceite a URL.
    if (!evento || evento !== "contacts" || !contato || typeof contato !== "object") {
        return {
            validacao: true,
            processado: false,
            evento: evento || null,
            motivo: "Webhook validado; nenhum contato para processar."
        };
    }

    const action = String(payload?.action || "update").toLowerCase();

    if (action === "delete" || action === "remove") {
        const dados = mapearContato(payload);
        const existente = await localizarCliente(empresaId, dados);

        if (!existente) {
            return { ignorado: true, processado: false, motivo: "Contato excluído não existe no ERP." };
        }

        const cliente = await prisma.cliente.update({
            where: { id: existente.id },
            data: {
                ativo: false,
                origemCadastro: "SACMAIS",
                sincronizadoSacMaisEm: new Date()
            }
        });

        return { acao: "inativado", processado: true, cliente };
    }

    const resultado = await salvarContato(empresaId, payload);
    return { ...resultado, processado: true };
}

async function buscarContatoPorNumero(contactNumber) {
    if (!texto(contactNumber)) {
        throw new Error("Número do contato não informado.");
    }

    return requisicaoSacMais(`/contacts/${encodeURIComponent(contactNumber)}`, {
        method: "GET"
    });
}

async function importarContatoPorNumero(empresaId, contactNumber) {
    const payload = await buscarContatoPorNumero(contactNumber);
    return salvarContato(empresaId, payload);
}


function extrairArrayTickets(payload) {
    if (Array.isArray(payload)) return payload;

    const candidatos = [
        payload?.tickets,
        payload?.items,
        payload?.results,
        payload?.rows,
        payload?.data?.tickets,
        payload?.data?.items,
        payload?.data?.results,
        payload?.data?.rows,
        Array.isArray(payload?.data) ? payload.data : null
    ];

    return candidatos.find(Array.isArray) || [];
}

function limparNumeroContato(valor) {
    const bruto = texto(valor);
    if (!bruto) return null;

    // Alguns sistemas retornam JID do WhatsApp (5511999999999@s.whatsapp.net).
    const semJid = bruto.split("@")[0];
    const digitos = semJid.replace(/\D/g, "");
    return digitos.length >= 8 ? digitos : null;
}

function numeroContatoDoTicket(ticket) {
    const candidatos = [
        ticket?.contactNumber,
        ticket?.contact_number,
        ticket?.contact?.number,
        ticket?.contact?.contactNumber,
        ticket?.contact?.phone,
        ticket?.contact?.telefone,
        ticket?.customer?.number,
        ticket?.customer?.phone,
        ticket?.client?.number,
        ticket?.client?.phone,
        ticket?.number,
        ticket?.phone,
        ticket?.telefone,
        ticket?.whatsapp,
        ticket?.remoteJid,
        ticket?.remote_jid
    ];

    for (const candidato of candidatos) {
        const numero = limparNumeroContato(candidato);
        if (numero) return numero;
    }

    return null;
}

function infoPaginacao(payload) {
    const p = payload?.pagination || payload?.meta || payload?.data?.pagination || payload?.data?.meta || {};

    const paginaAtual = Number(
        primeiro(p.page, p.currentPage, p.current_page, payload?.page, payload?.currentPage)
    ) || null;

    const totalPaginas = Number(
        primeiro(p.totalPages, p.total_pages, p.lastPage, p.last_page, payload?.totalPages)
    ) || null;

    const temProximaExplicita = primeiro(
        p.hasNext,
        p.has_next,
        p.hasNextPage,
        p.has_next_page,
        payload?.hasNext
    );

    return {
        paginaAtual,
        totalPaginas,
        temProximaExplicita: typeof temProximaExplicita === "boolean" ? temProximaExplicita : null
    };
}

function caminhosTickets(pagina, limite) {
    const offset = (pagina - 1) * limite;

    // O Swagger documenta GET /tickets com paginação e filtros. As variações
    // abaixo tornam a integração tolerante ao nome exato usado pelos parâmetros.
    return [
        `/tickets?page=${pagina}&limit=${limite}`,
        `/tickets?page=${pagina}&perPage=${limite}`,
        `/tickets?page=${pagina}&pageSize=${limite}`,
        `/tickets?pagina=${pagina}&limite=${limite}`,
        `/tickets?offset=${offset}&limit=${limite}`
    ];
}

async function buscarPaginaTickets(pagina = 1, limite = 50) {
    let ultimoErro = null;

    for (const path of caminhosTickets(pagina, limite)) {
        try {
            const payload = await requisicaoSacMais(path, { method: "GET" });
            const tickets = extrairArrayTickets(payload);

            // Uma resposta HTTP 200 é suficiente para fixarmos a estratégia.
            return { payload, tickets, path };
        } catch (erro) {
            ultimoErro = erro;
        }
    }

    throw ultimoErro || new Error("Não foi possível listar tickets no SacMais.");
}

async function processarEmLotes(itens, tamanho, fn) {
    const resultados = [];
    for (let i = 0; i < itens.length; i += tamanho) {
        const lote = itens.slice(i, i + tamanho);
        const parciais = await Promise.all(lote.map(fn));
        resultados.push(...parciais);
    }
    return resultados;
}

async function importarHistoricoPagina(empresaId, pagina = 1, limite = 50) {
    const paginaNum = Math.max(1, Number(pagina) || 1);
    const limiteNum = Math.min(100, Math.max(1, Number(limite) || 50));

    const { payload, tickets, path } = await buscarPaginaTickets(paginaNum, limiteNum);

    const numeros = [...new Set(
        tickets.map(numeroContatoDoTicket).filter(Boolean)
    )];

    let criados = 0;
    let atualizados = 0;
    let ignorados = 0;
    const erros = [];

    await processarEmLotes(numeros, 6, async (numero) => {
        try {
            const contato = await buscarContatoPorNumero(numero);
            const resultado = await salvarContato(empresaId, contato);

            if (resultado.acao === "criado") criados++;
            else if (resultado.acao === "atualizado") atualizados++;
        } catch (erro) {
            ignorados++;
            erros.push({ numero, erro: erro.message });
        }
    });

    const paginacao = infoPaginacao(payload);
    let temProximaPagina;

    if (paginacao.temProximaExplicita !== null) {
        temProximaPagina = paginacao.temProximaExplicita;
    } else if (paginacao.totalPaginas) {
        temProximaPagina = paginaNum < paginacao.totalPaginas;
    } else {
        temProximaPagina = tickets.length >= limiteNum;
    }

    const assinatura = tickets
        .slice(0, 10)
        .map((ticket) => primeiro(ticket?.id, ticket?.uuid, ticket?.ticketId, numeroContatoDoTicket(ticket)))
        .filter(Boolean)
        .join("|");

    return {
        pagina: paginaNum,
        limite: limiteNum,
        endpointUsado: path,
        ticketsRecebidos: tickets.length,
        contatosEncontrados: numeros.length,
        criados,
        atualizados,
        ignorados,
        erros: erros.slice(0, 10),
        temProximaPagina,
        assinatura
    };
}


function assinaturaTicketsRecentes(tickets) {
    return (tickets || [])
        .slice(0, 25)
        .map((ticket) => [
            primeiro(ticket?.id, ticket?.uuid, ticket?.ticketId, ticket?.ticket_id, numeroContatoDoTicket(ticket)),
            primeiro(
                ticket?.updatedAt,
                ticket?.updated_at,
                ticket?.lastMessageAt,
                ticket?.last_message_at,
                ticket?.lastUpdate,
                ticket?.last_update,
                ticket?.status
            )
        ].filter(Boolean).join("@"))
        .filter(Boolean)
        .join("|");
}

async function sincronizarRecentes(empresaId, limite = 25, assinaturaAnterior = null) {
    const empresaIdNum = Number(empresaId);
    if (!Number.isInteger(empresaIdNum) || empresaIdNum <= 0) {
        throw new Error("Empresa inválida para sincronização automática do SacMais.");
    }

    const limiteNum = Math.min(50, Math.max(5, Number(limite) || 25));
    const { tickets, path } = await buscarPaginaTickets(1, limiteNum);
    const assinatura = assinaturaTicketsRecentes(tickets);

    if (assinaturaAnterior && assinatura && assinatura === assinaturaAnterior) {
        return {
            endpointUsado: path,
            ticketsRecebidos: tickets.length,
            contatosEncontrados: 0,
            criados: 0,
            atualizados: 0,
            ignorados: 0,
            erros: [],
            assinatura,
            semAlteracoes: true
        };
    }

    const numeros = [...new Set(
        tickets.map(numeroContatoDoTicket).filter(Boolean)
    )];

    let criados = 0;
    let atualizados = 0;
    let ignorados = 0;
    const erros = [];

    await processarEmLotes(numeros, 4, async (numero) => {
        try {
            const contato = await buscarContatoPorNumero(numero);
            const resultado = await salvarContato(empresaIdNum, contato);

            if (resultado.acao === "criado") criados++;
            else if (resultado.acao === "atualizado") atualizados++;
        } catch (erro) {
            ignorados++;
            erros.push({
                numero,
                erro: erro.message
            });
        }
    });

    return {
        endpointUsado: path,
        ticketsRecebidos: tickets.length,
        contatosEncontrados: numeros.length,
        criados,
        atualizados,
        ignorados,
        erros: erros.slice(0, 10),
        assinatura,
        semAlteracoes: false
    };
}

function tokenWebhookRecebido(req) {
    const authorization = texto(req.headers.authorization);
    const bearer = authorization?.toLowerCase().startsWith("bearer ")
        ? authorization.slice(7).trim()
        : null;

    return primeiro(
        req.headers["x-sacmais-token"],
        req.headers["x-webhook-token"],
        req.headers["x-token"],
        req.headers["token"],
        bearer,
        req.query?.token,
        req.body?.token
    );
}

function validarWebhook(req) {
    const secret = texto(process.env.SACMAIS_WEBHOOK_SECRET);
    if (!secret) return true;
    return tokenWebhookRecebido(req) === secret;
}

module.exports = {
    receberWebhook,
    buscarContatoPorNumero,
    importarContatoPorNumero,
    importarHistoricoPagina,
    sincronizarRecentes,
    validarWebhook,
    mapearContato,
    atualizarSomenteDadosAusentes
};
