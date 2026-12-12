CREATE TABLE "RegraAssistenteFinanceiro" (
    "empresaId" INTEGER NOT NULL,
    "chave" TEXT NOT NULL,
    "pergunta" TEXT NOT NULL,
    "interpretacao" TEXT NOT NULL,
    "observacao" TEXT,
    CONSTRAINT "RegraAssistenteFinanceiro_pkey" PRIMARY KEY ("empresaId", "chave"),
    CONSTRAINT "RegraAssistenteFinanceiro_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
