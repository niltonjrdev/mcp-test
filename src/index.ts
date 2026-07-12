import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const PAISES = ["brasil", "eua", "mexico"] as const;

// Ponto de troca futura: hoje lemos um arquivo JSON local; quando migrar para
// banco de dados, substitua o corpo desta função por uma consulta ao DB
// (mantendo a mesma assinatura de retorno) — o resto do servidor não muda.
async function carregarRegrasTrabalhistas() {
  const dataPath = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "labor-rules.json");
  const raw = await readFile(dataPath, "utf-8");
  return JSON.parse(raw);
}

const server = new McpServer({
  name: "mcp-test",
  version: "1.0.0",
});

server.registerTool(
  "consultar_regras_trabalhistas",
  {
    title: "Consultar regras de admissão e demissão",
    description:
      "Consulta as regras de admissão e/ou demissão trabalhista de um país (Brasil, EUA, México, Colômbia ou Argentina).",
    inputSchema: {
      pais: z.enum(PAISES).describe("País a consultar"),
      topico: z
        .enum(["admissao", "demissao", "ambos"])
        .default("ambos")
        .describe("Qual parte das regras retornar"),
    },
  },
  async ({ pais, topico }) => {
    const dados = await carregarRegrasTrabalhistas();
    const infoPais = dados.paises[pais];

    if (!infoPais) {
      return {
        isError: true,
        content: [{ type: "text", text: `País "${pais}" não encontrado na base de conhecimento.` }],
      };
    }

    const resultado =
      topico === "ambos"
        ? infoPais
        : { nome: infoPais.nome, base_legal: infoPais.base_legal, [topico]: infoPais[topico] };

    return {
      content: [{ type: "text", text: JSON.stringify(resultado, null, 2) }],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error starting server:", error);
  process.exit(1);
});
