ALTER TABLE "ItemCompra" ADD COLUMN "variacaoProdutoId" INTEGER;
ALTER TABLE "MovimentacaoEstoque" ADD COLUMN "itemCompraId" INTEGER;

CREATE INDEX "ItemCompra_variacaoProdutoId_idx" ON "ItemCompra"("variacaoProdutoId");
CREATE INDEX "MovimentacaoEstoque_itemCompraId_idx" ON "MovimentacaoEstoque"("itemCompraId");

ALTER TABLE "ItemCompra" ADD CONSTRAINT "ItemCompra_variacaoProdutoId_fkey" FOREIGN KEY ("variacaoProdutoId") REFERENCES "VariacaoProduto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MovimentacaoEstoque" ADD CONSTRAINT "MovimentacaoEstoque_itemCompraId_fkey" FOREIGN KEY ("itemCompraId") REFERENCES "ItemCompra"("id") ON DELETE SET NULL ON UPDATE CASCADE;
