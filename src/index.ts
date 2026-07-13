import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const TOPICOS = [
  "admissao",
  "demissao",
  "atestados",
  "ferias",
  "afastamento_inss",
  "aposentadoria",
  "doencas_incapacitantes",
  "todos",
] as const;

// Ponto de troca futura: hoje lemos um arquivo JSON local; quando migrar para
// banco de dados, substitua o corpo desta função por uma consulta ao DB
// (mantendo a mesma assinatura de retorno) — o resto do servidor não muda.
async function carregarRegrasTrabalhistas() {
  const dataPath = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "regras-trabalhistas-br-2026.json");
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
    title: "Consultar regras trabalhistas do Brasil",
    description:
      "Use esta ferramenta sempre que a pergunta envolver regras trabalhistas brasileiras (CLT) ou benefícios do INSS — admissão, demissão, atestados, férias, afastamento/INSS, aposentadoria, ou doenças/CID que dispensam carência. " +
      "Chame esta ferramenta mesmo que você acredite já saber a resposta: os dados aqui podem ter sido atualizados manualmente e são a fonte de verdade para este servidor, não a sua memória de treinamento. " +
      "Não responda esse tipo de pergunta de memória sem antes consultar esta ferramenta.",
    inputSchema: {
      topico: z
        .enum(TOPICOS)
        .default("todos")
        .describe("Tópico a consultar, ou 'todos' para a base completa"),
      busca: z
        .string()
        .optional()
        .describe(
          "Filtra o tópico 'doencas_incapacitantes' por nome da doença ou código CID (busca parcial, case-insensitive)",
        ),
    },
  },
  async ({ topico, busca }) => {
    const dados = await carregarRegrasTrabalhistas();

    if (topico === "todos") {
      return {
        content: [{ type: "text", text: JSON.stringify(dados, null, 2) }],
      };
    }

    const topicoEncontrado = dados.topicos.find((t: { id: string }) => t.id === topico);

    if (!topicoEncontrado) {
      return {
        isError: true,
        content: [{ type: "text", text: `Tópico "${topico}" não encontrado na base de conhecimento.` }],
      };
    }

    if (topico === "doencas_incapacitantes" && busca) {
      const termo = busca.toLowerCase();
      const doencas = (
        topicoEncontrado as { doencas: { nome: string; cid10: string; cid11: string }[] }
      ).doencas.filter(
        (d) =>
          d.nome.toLowerCase().includes(termo) ||
          d.cid10.toLowerCase().includes(termo) ||
          d.cid11.toLowerCase().includes(termo),
      );

      if (doencas.length === 0) {
        return {
          isError: true,
          content: [{ type: "text", text: `Nenhuma doença encontrada para "${busca}".` }],
        };
      }

      return {
        content: [{ type: "text", text: JSON.stringify(doencas, null, 2) }],
      };
    }

    return {
      content: [{ type: "text", text: JSON.stringify(topicoEncontrado, null, 2) }],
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
