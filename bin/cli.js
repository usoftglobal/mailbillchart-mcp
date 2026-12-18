#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculateNewsletterMonetization,
  compareEmailMarketing,
  compareTransactionalEmail,
  listEmailProviders,
} from "../src/engine.js";
import { startStdioMcpServer } from "../src/mcp-server.js";
import { MCP_TOOLS, dispatchToolCall } from "../src/tools.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function asBool(v) {
  if (v === true) return true;
  if (typeof v === "string") return ["1", "true", "yes"].includes(v.toLowerCase());
  return false;
}

function formatTable(headers, rows) {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i] ?? "").length))
  );
  const line = (cols) => cols.map((c, i) => String(c ?? "").padEnd(widths[i])).join("  ");
  return [line(headers), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

function printHelp() {
  console.log(`${pkg.name} v${pkg.version} — Email Platform Cost Comparison CLI & MCP Server
Backed by https://mailbillchart.com/

Usage:
  mailbillchart-mcp                               Start stdio MCP server (default)
  mailbillchart-mcp mcp                           Start stdio MCP server
  mailbillchart-mcp transactional --emails <n>    Compare Resend/Postmark/SendGrid/Mailgun/SES/Brevo
  mailbillchart-mcp marketing --subscribers <n>   Compare 12 email marketing platforms
  mailbillchart-mcp newsletter --paid <n>         Compare Substack 10% cut vs Beehiiv/Kit
  mailbillchart-mcp providers                     List all tracked transactional & marketing ESPs

Options:
  --emails <n>          Monthly transactional emails (default: 100000)
  --dedicated-ip        Include monthly Dedicated IP fee
  --subscribers <n>     Active email subscribers (default: 10000)
  --campaigns <n>       Broadcasts per month (default: 4)
  --unsub-pct <pct>     Unsubscribed bloat % (default: 20)
  --cycle <type>        annual (default) | monthly
  --plan <level>        entry (default) | pro
  --paid <n>            Paid newsletter subscribers (default: 300)
  --price <usd>         Monthly paid newsletter subscription price (default: 10)
  --json                Output machine-readable JSON
  --help, -h            Show help
  --version, -v         Show version
`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "mcp" || args[0] === "serve" || args[0] === "--mcp") {
    startStdioMcpServer({
      name: pkg.name,
      version: pkg.version,
      tools: MCP_TOOLS,
      callTool: dispatchToolCall,
    });
    return;
  }

  if (args.includes("--help") || args.includes("-h") || args[0] === "help") {
    printHelp();
    return;
  }

  if (args.includes("--version") || args.includes("-v")) {
    console.log(pkg.version);
    return;
  }

  const cmd = args[0];
  const { flags, positionals } = parseFlags(args.slice(1));
  const wantJson = asBool(flags.json);

  try {
    if (cmd === "transactional" || cmd === "tx" || cmd === "compare") {
      const emails = Number(flags.emails ?? positionals[0] ?? 100000);
      const result = compareTransactionalEmail({
        monthlyEmails: emails,
        includeDedicatedIp: asBool(flags["dedicated-ip"]),
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `Transactional Email API Cost — ${result.monthlyEmails.toLocaleString("en-US")} emails/month${result.includeDedicatedIp ? " (+Dedicated IP)" : ""}`
        );
        console.log(
          formatTable(
            ["#", "Provider", "Monthly", "Annual", "$/1k", "Plan / Tier"],
            result.rankings.map((r) => [
              r.rank,
              r.name,
              `$${r.monthlyUsd.toFixed(2)}`,
              `$${r.annualUsd.toFixed(2)}`,
              `$${r.effectivePer1000Usd.toFixed(2)}`,
              r.planLabel,
            ])
          )
        );
        console.log(`\nSource: ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "marketing") {
      const result = compareEmailMarketing({
        subscribers: Number(flags.subscribers ?? positionals[0] ?? 10000),
        campaignsPerMonth: flags.campaigns !== undefined ? Number(flags.campaigns) : 4,
        billingCycle: typeof flags.cycle === "string" ? flags.cycle : "annual",
        planLevel: typeof flags.plan === "string" ? flags.plan : "entry",
        unsubscribedPct: flags["unsub-pct"] !== undefined ? Number(flags["unsub-pct"]) : 20,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `Email Marketing Cost — ${result.input.subscribers.toLocaleString("en-US")} active subs, ${result.input.campaignsPerMonth} sends/mo, ${result.input.unsubscribedPct}% unsub bloat (${result.input.billingCycle})`
        );
        console.log(
          formatTable(
            ["#", "Provider", "Plan", "Billed Contacts", "Monthly", "Trap / Alert"],
            result.rankings.map((r) => [
              r.rank,
              r.name,
              r.matchedPlanName,
              r.effectiveBillableContacts.toLocaleString("en-US"),
              `$${r.totalMonthlyUsd.toFixed(2)}`,
              r.trapAlert || "-",
            ])
          )
        );
        console.log(`\nSource: ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "newsletter") {
      const result = calculateNewsletterMonetization({
        totalSubscribers: Number(flags.subscribers ?? 15000),
        paidSubscribers: Number(flags.paid ?? positionals[0] ?? 300),
        monthlySubPriceUsd: Number(flags.price ?? 10),
        annualBilling: flags.cycle === "monthly" ? false : true,
      });
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(
          `Paid Newsletter Monetization — Gross MRR $${result.grossMrrUsd.toLocaleString("en-US")} (Substack break-even vs Beehiiv: $${result.substackBreakEvenMrrBeehiivUsd}/mo MRR)`
        );
        console.log(
          formatTable(
            ["Platform", "SaaS Fee", "Total Cost/mo", "Creator Net/mo"],
            result.platforms.map((p) => [
              p.name,
              `$${p.saasMonthlyUsd.toFixed(2)}`,
              `$${p.totalMonthlyCostUsd.toFixed(2)}`,
              `$${p.creatorNetMonthlyUsd.toFixed(2)}`,
            ])
          )
        );
        console.log(`\nSource: ${result.sourceUrl}`);
      }
      return;
    }

    if (cmd === "providers") {
      const result = listEmailProviders();
      if (wantJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`Transactional APIs (${result.transactionalCount}): ${result.transactionalProviders.map((p) => p.slug).join(", ")}`);
        console.log(`Marketing ESPs (${result.marketingCount}): ${result.marketingProviders.map((p) => p.slug).join(", ")}`);
        console.log(`Directory: ${result.sourceUrl}`);
      }
      return;
    }

    console.error(`Unknown command: ${cmd}. Run "mailbillchart-mcp --help" for usage.`);
    process.exit(1);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
