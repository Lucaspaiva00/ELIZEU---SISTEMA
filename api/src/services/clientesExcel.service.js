const { strToU8, zipSync } = require("fflate");

const colunas = [
    ["id", "ID"], ["empresaId", "ID da empresa"], ["ativo", "Ativo"], ["tipoPessoa", "Tipo de pessoa"],
    ["nome", "Nome / Razão social"], ["nomeFantasia", "Nome fantasia"], ["cpfCnpj", "CPF / CNPJ"],
    ["inscricaoEstadual", "Inscrição estadual"], ["telefone", "Telefone"], ["celular", "Celular"],
    ["email", "E-mail"], ["cep", "CEP"], ["endereco", "Endereço"], ["numero", "Número"],
    ["complemento", "Complemento"], ["quadra", "Quadra"], ["lote", "Lote"], ["bairro", "Bairro"],
    ["cidade", "Cidade"], ["estado", "UF"], ["limiteCredito", "Limite de crédito"],
    ["prazoPagamentoPadrao", "Prazo padrão (dias)"], ["observacoes", "Observações"],
    ["sacmaisId", "ID no SacMais"], ["origemCadastro", "Origem"],
    ["sincronizadoSacMaisEm", "Última sincronização SacMais (UTC)"],
    ["criadoEm", "Criado em (UTC)"], ["atualizadoEm", "Atualizado em (UTC)"]
];
const planilhaNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const pacoteNs = "http://schemas.openxmlformats.org/package/2006";
const relacaoNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function textoXml(valor) {
    return String(valor ?? "")
        .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
        .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
}

function celula(valor) {
    if (typeof valor === "boolean") return `<c t="b"><v>${Number(valor)}</v></c>`;
    if (typeof valor === "number") return `<c><v>${valor}</v></c>`;
    const texto = valor instanceof Date ? valor.toISOString() : valor;
    // Texto explícito preserva zeros à esquerda e impede execução de fórmulas vindas do cadastro.
    return `<c t="inlineStr"><is><t xml:space="preserve">${textoXml(texto)}</t></is></c>`;
}

function linha(valores) {
    return `<row>${valores.map(celula).join("")}</row>`;
}

function gerarExcelClientes(clientes) {
    const linhas = [linha(colunas.map(([, titulo]) => titulo))];
    for (const cliente of clientes) {
        linhas.push(linha(colunas.map(([campo]) => {
            const valor = cliente[campo];
            return campo === "limiteCredito" && valor != null ? Number(valor) : valor;
        })));
    }

    const arquivos = {
        "[Content_Types].xml": `<Types xmlns="${pacoteNs}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
        "_rels/.rels": `<Relationships xmlns="${pacoteNs}/relationships"><Relationship Id="rId1" Type="${relacaoNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        "xl/workbook.xml": `<workbook xmlns="${planilhaNs}" xmlns:r="${relacaoNs}"><sheets><sheet name="Clientes" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pacoteNs}/relationships"><Relationship Id="rId1" Type="${relacaoNs}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
        "xl/worksheets/sheet1.xml": `<worksheet xmlns="${planilhaNs}"><sheetData>${linhas.join("")}</sheetData><autoFilter ref="A1:AB${linhas.length}"/></worksheet>`
    };
    const entradas = Object.fromEntries(Object.entries(arquivos).map(([nome, xml]) => [
        nome, strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${xml}`)
    ]));
    return Buffer.from(zipSync(entradas));
}

module.exports = gerarExcelClientes;
