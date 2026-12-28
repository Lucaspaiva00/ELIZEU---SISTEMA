const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth.middleware");
const { autorizar } = require("../middlewares/permissions.middleware");
const orcamentoController = require("../controllers/orcamento.controller");

router.post("/", auth, autorizar("orcamentos.criar"), orcamentoController.criar);
router.get("/", auth, autorizar("orcamentos.visualizar"), orcamentoController.listar);
router.put("/:id/aprovar", auth, autorizar("orcamentos.aprovar"), orcamentoController.aprovar);
router.get("/catalogo-recentes", auth, autorizar("orcamentos.visualizar"), orcamentoController.catalogoRecentes);
router.put("/:id/concluir-venda", auth, autorizar("orcamentos.aprovar"), autorizar("vendas.faturar"),
    (req, res, next) => req.body?.receberAgora === true ? autorizar("contas_receber.receber")(req, res, next) : next(),
    orcamentoController.concluirVenda);
router.get("/:id", auth, autorizar("orcamentos.visualizar"), orcamentoController.buscarPorId);
router.put("/:id", auth, autorizar("orcamentos.editar"), orcamentoController.atualizar);
router.delete("/:id", auth, autorizar("orcamentos.excluir"), orcamentoController.excluir);

module.exports = router;
