import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calculateNewsletterMonetization,
  compareEmailMarketing,
  compareTransactionalEmail,
  listEmailProviders,
} from "../src/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, "..", "bin", "cli.js");

test("Transactional email comparison covers all 6 platforms and ranks SES lowest at 100k/mo", () => {
  const res = compareTransactionalEmail({ monthlyEmails: 100000 });
  assert.equal(res.rankings.length, 6);
  const slugs = res.rankings.map((r) => r.slug);
  for (const s of ["amazon-ses", "resend", "sendgrid", "mailgun", "postmark", "brevo"]) {
    assert.ok(slugs.includes(s), `missing ${s}`);
  }
  assert.equal(res.rankings[0].slug, "amazon-ses");
  assert.equal(res.rankings[0].monthlyUsd, 10);
  assert.equal(res.sourceUrl, "https://mailbillchart.com/calculators");
});

test("SendGrid Pro 300k includes dedicated IP at $0 extra while SES adds $24.95", () => {
  const res = compareTransactionalEmail({ monthlyEmails: 300000, includeDedicatedIp: true });
  const sg = res.rankings.find((r) => r.slug === "sendgrid");
  const ses = res.rankings.find((r) => r.slug === "amazon-ses");
  assert.equal(sg.dedicatedIpUsd, 0);
  assert.equal(ses.dedicatedIpUsd, 24.95);
  assert.equal(ses.monthlyUsd, 54.95);
});

test("Marketing email comparison exposes Mailchimp unsubscribed contact billing bloat", () => {
  const clean = compareEmailMarketing({ subscribers: 10000, unsubscribedPct: 0 });
  const bloated = compareEmailMarketing({ subscribers: 10000, unsubscribedPct: 30 });
  const mcClean = clean.rankings.find((r) => r.slug === "mailchimp");
  const mcBloated = bloated.rankings.find((r) => r.slug === "mailchimp");
  assert.equal(mcBloated.effectiveBillableContacts, 13000);
  assert.ok(mcBloated.totalMonthlyUsd > mcClean.totalMonthlyUsd);
  assert.equal(mcBloated.unsubscribedTaxTriggered, true);
});

test("Newsletter monetization computes Substack 10% cut vs Beehiiv break-even", () => {
  const res = calculateNewsletterMonetization({
    totalSubscribers: 10000,
    paidSubscribers: 200,
    monthlySubPriceUsd: 10,
  });
  assert.equal(res.grossMrrUsd, 2000);
  const substack = res.platforms.find((p) => p.slug === "substack");
  const beehiiv = res.platforms.find((p) => p.slug === "beehiiv");
  assert.ok(beehiiv.creatorNetMonthlyUsd > substack.creatorNetMonthlyUsd);
});

test("listEmailProviders returns 6 transactional and 12 marketing providers", () => {
  const list = listEmailProviders();
  assert.equal(list.transactionalCount, 6);
  assert.equal(list.marketingCount, 12);
});

test("CLI --json works for transactional and marketing subcommands", () => {
  const out = execFileSync(process.execPath, [CLI, "transactional", "--emails", "250000", "--json"], {
    encoding: "utf8",
  });
  const parsed = JSON.parse(out);
  assert.equal(parsed.monthlyEmails, 250000);
  assert.equal(parsed.rankings.length, 6);
});

test("Stdio MCP server handles initialize, tools/list, and tools/call end-to-end", async () => {
  const child = spawn(process.execPath, [CLI, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
  const responses = [];
  let buf = "";

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line) responses.push(JSON.parse(line));
    }
  });

  const send = (obj) => child.stdin.write(`${JSON.stringify(obj)}\n`);
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", clientInfo: { name: "test", version: "1.0" }, capabilities: {} } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "compare_transactional_email",
      arguments: { monthlyEmails: 100000, includeDedicatedIp: false },
    },
  });
  child.stdin.end();

  await new Promise((resolve) => child.on("close", resolve));
  assert.equal(responses.length, 3);
  assert.equal(responses[0].result.serverInfo.name, "mailbillchart-mcp");
  assert.equal(responses[1].result.tools.length, 4);
  const callData = JSON.parse(responses[2].result.content[0].text);
  assert.equal(callData.rankings[0].slug, "amazon-ses");
  assert.equal(callData.sourceUrl, "https://mailbillchart.com/calculators");
});
