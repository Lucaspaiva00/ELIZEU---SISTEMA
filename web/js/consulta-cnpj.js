async function consultarDadosCnpj(cnpj) {
    let principalNaoEncontrou = false;
    try {
        const resposta = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
            signal: AbortSignal.timeout(6500)
        });
        principalNaoEncontrou = resposta.status === 404;
        if (resposta.ok) {
            const empresa = await resposta.json();
            if (empresa.razao_social) return empresa;
        }
    } catch { /* A segunda fonte cobre falhas da consulta principal. */ }

    try {
        const resposta = await fetch(`https://open.cnpja.com/office/${cnpj}`, {
            signal: AbortSignal.timeout(6500)
        });
        if (resposta.status === 404) return null;
        if (resposta.ok) {
            const dados = await resposta.json();
            const endereco = dados.address || {};
            const telefone = dados.phones?.[0];
            if (dados.company?.name) return {
                razao_social: dados.company.name,
                nome_fantasia: dados.alias,
                ddd_telefone_1: telefone ? `${telefone.area || ""}${telefone.number || ""}` : null,
                email: dados.emails?.[0]?.address,
                cep: endereco.zip,
                logradouro: endereco.street,
                numero: endereco.number,
                complemento: endereco.details,
                bairro: endereco.district,
                municipio: endereco.city,
                uf: endereco.state
            };
        }
    } catch { /* A mensagem da tela permite preencher manualmente. */ }

    if (principalNaoEncontrou) return null;
    throw new Error("Consulta de CNPJ indisponível.");
}
