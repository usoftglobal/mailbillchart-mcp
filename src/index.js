export {
  DATASET_VERSION,
  MARKETING_PROVIDERS,
  SUBSTACK_MODEL,
  TRANSACTIONAL_PROVIDERS,
  calculateMarketingProviderBill,
  calculateNewsletterMonetization,
  compareEmailMarketing,
  compareTransactionalEmail,
  listEmailProviders,
} from "./engine.js";
export { MCP_TOOLS, dispatchToolCall } from "./tools.js";
export { startStdioMcpServer } from "./mcp-server.js";
