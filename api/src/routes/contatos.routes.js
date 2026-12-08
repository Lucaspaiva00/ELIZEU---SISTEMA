const express = require("express");
const auth = require("../middlewares/auth.middleware");
const { autorizar } = require("../middlewares/permissions.middleware");
const contatos = require("../services/contatos.service");

const router = express.Router();
router.use(auth, autorizar("clientes.visualizar"), autorizar("fornecedores.visualizar"));

router.get("/", async (req, res, next) => {
    try {
        res.json({ sucesso: true, contatos: await contatos.listar(req.usuario.empresaId) });
    } catch (erro) {
        next(erro);
    }
});

router.post("/", async (req, res, next) => {
    try {
        await contatos.salvar(req.usuario, req.body || {});
        res.json({ sucesso: true });
    } catch (erro) {
        if (erro.status) return res.status(erro.status).json({ sucesso: false, mensagem: erro.message });
        if (["P2002", "P2034"].includes(erro.code)) {
            return res.status(409).json({ sucesso: false, mensagem: "O cadastro mudou. Atualize a lista e tente novamente." });
        }
        next(erro);
    }
});

module.exports = router;
