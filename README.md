# `mailbillchart-mcp`

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org)

Open-source, zero-dependency **CLI & Model Context Protocol (MCP) Server** for **[MailBillChart.com](https://mailbillchart.com/)** — compare monthly & annual sending costs across **Resend, Postmark, Twilio SendGrid, Mailgun, Amazon SES, and Brevo**, benchmark **12 email marketing platforms** with unsubscribed-contact bloat and send-overage traps, and calculate **Substack 10% revenue-cut vs. flat SaaS break-even**.

> **Interactive Web Calculators & Verified ESP Rate Tables:**
> - Main Email Cost Comparator: [https://mailbillchart.com/](https://mailbillchart.com/)
> - Transactional & Newsletter Calculators: [https://mailbillchart.com/calculators](https://mailbillchart.com/calculators)
> - Full Email Provider Directory: [https://mailbillchart.com/providers](https://mailbillchart.com/providers)
> - Head-to-Head ESP Comparisons: [https://mailbillchart.com/compare](https://mailbillchart.com/compare)

## Features

- **Zero runtime dependencies** — instant `npx` execution on Node.js 20+.
- **Dual-mode CLI + stdio MCP Server** — works directly in Claude Desktop, Cursor, VS Code, Windsurf, or terminal scripts with `--json`.
- **6 Transactional / API Email Platforms**: Amazon SES, Resend, Twilio SendGrid, Mailgun, Brevo, and Postmark — with step-tier pricing, overage math, and Dedicated IP surcharge rules (including SendGrid Pro 300k+ free IP).
- **12 Marketing & Newsletter ESPs**: Mailchimp, Klaviyo, Kit (ConvertKit), Beehiiv, MailerLite, Brevo, Systeme.io, Flodesk, Omnisend, ActiveCampaign, Constant Contact, and GetResponse — exposing billed unsubscribed-contact inflation and auto-tier upgrades.

## MCP Server Setup

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "mailbillchart": {
      "command": "npx",
      "args": ["-y", "mailbillchart-mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`) / VS Code (`.vscode/mcp.json`)

```json
{
  "mcpServers": {
    "mailbillchart": {
      "command": "npx",
      "args": ["-y", "mailbillchart-mcp"]
    }
  }
}
```

## MCP Tools

| Tool | Description | Web Reference |
| :--- | :--- | :--- |
| `compare_transactional_email` | Compare monthly & annual email API sending bills and effective `$/1k` across Amazon SES, Resend, Brevo, SendGrid, Mailgun, and Postmark by monthly email volume (+ optional Dedicated IP). | [mailbillchart.com/calculators](https://mailbillchart.com/calculators) |
| `compare_email_marketing` | Compare 12 email marketing platforms by active subscribers, broadcasts/month, unsubscribed-contact bloat %, and SMS volume. | [mailbillchart.com/](https://mailbillchart.com/) |
| `calculate_newsletter_monetization` | Model Substack's 10% revenue cut vs. Beehiiv (0% cut), Kit Commerce, and Systeme.io with exact break-even MRR. | [mailbillchart.com/calculators](https://mailbillchart.com/calculators) |
| `list_email_providers` | List all 6 transactional email APIs and 12 marketing ESPs with pricing models and unsubscribed-contact billing rules. | [mailbillchart.com/providers](https://mailbillchart.com/providers) |

## CLI Usage & Real Output

### 1. Compare Transactional Email Platforms at 100,000 Emails / Month

```bash
npx -y mailbillchart-mcp transactional --emails 100000
```

```text
Transactional Email API Cost — 100,000 emails/month
#  Provider                      Monthly  Annual    $/1k   Plan / Tier
-  ----------------------------  -------  --------  -----  -----------------------------------------------------------------
1  Amazon SES                    $10.00   $120.00   $0.10  $0.10 / 1,000 emails
2  Twilio SendGrid               $34.95   $419.40   $0.35  Essentials 100k ($34.95/mo; Pro 100k + dedicated IP is $89.95/mo)
3  Resend                        $65.00   $780.00   $0.65  Pro ($20) + 50k overage @ $0.90/1k (or $90 Scale)
4  Mailgun                       $75.00   $900.00   $0.75  Foundation 100k ($75/mo; Scale starts at $90/mo)
5  Brevo (Transactional & SMTP)  $82.00   $984.00   $0.82  Brevo Starter (100k emails/mo, unlimited contacts)
6  Postmark                      $115.00  $1380.00  $1.15  125k tier ($115/mo Basic; $126.50 Pro)

Source: https://mailbillchart.com/calculators
```

### 2. Compare Email Marketing Platforms with 30% Unsubscribed Bloat (10k Active Subs)

```bash
npx -y mailbillchart-mcp marketing --subscribers 10000 --unsub-pct 30
```

```text
Email Marketing Cost — 10,000 active subs, 4 sends/mo, 30% unsub bloat (annual)
#   Provider          Plan                                 Billed Contacts  Monthly  Trap / Alert
--  ----------------  -----------------------------------  ---------------  -------  --------------------------------------------------
1   Flodesk           Email Plan (Flat Rate)               10,000           $38.00   -
2   Systeme.io        Startup / Webinar                    10,000           $39.20   -
3   Brevo             Starter (40k emails)                 10,000           $41.40   -
4   GetResponse       Starter                              10,000           $64.80   -
5   MailerLite        Comfort (formerly Growing Business)  10,000           $80.10   -
6   Kit (ConvertKit)  Creator                              10,000           $116.00  -
7   Beehiiv           Lite (formerly Scale)                10,000           $119.00  -
8   Omnisend          Standard                             10,000           $132.00  -
9   ActiveCampaign    Starter                              10,000           $149.00  -
10  Klaviyo           Email Plan                           10,000           $150.00  -
11  Constant Contact  Lite                                 13,000           $170.00  Billed unsubscribed contacts pushed tier to 15,000
12  Mailchimp         Essentials                           13,000           $180.00  Billed unsubscribed contacts pushed tier to 15,000

Source: https://mailbillchart.com/
```

### 3. Machine-Readable JSON Output

```bash
npx -y mailbillchart-mcp transactional --emails 250000 --dedicated-ip --json
```

## Programmatic JavaScript API

```js
import { compareTransactionalEmail, compareEmailMarketing, calculateNewsletterMonetization } from "mailbillchart-mcp";

const tx = compareTransactionalEmail({ monthlyEmails: 250000, includeDedicatedIp: true });
const mkt = compareEmailMarketing({ subscribers: 10000, unsubscribedPct: 30 });
```

## Development & Testing

```bash
npm test
```

## License

MIT — see [LICENSE](./LICENSE). Maintained by [MailBillChart.com](https://mailbillchart.com/).
