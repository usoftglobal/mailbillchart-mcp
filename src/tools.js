import {
  calculateNewsletterMonetization,
  compareEmailMarketing,
  compareTransactionalEmail,
  listEmailProviders,
} from "./engine.js";

export const MCP_TOOLS = [
  {
    name: "compare_transactional_email",
    description:
      "Compare monthly & annual email API sending costs and effective $/1,000 rates across Amazon SES, Resend, Brevo, Twilio SendGrid, Mailgun, and Postmark by monthly email volume.",
    inputSchema: {
      type: "object",
      properties: {
        monthlyEmails: {
          type: "number",
          default: 100000,
          description: "Total transactional/API emails sent per month (e.g. 50000, 100000, 500000, 1000000).",
        },
        includeDedicatedIp: {
          type: "boolean",
          default: false,
          description: "Include monthly Dedicated IP surcharge (note: SendGrid Pro 300k+ includes 1 IP free).",
        },
        providers: {
          type: "array",
          items: { type: "string" },
          description: "Optional filter of provider slugs: amazon-ses, resend, brevo, sendgrid, mailgun, postmark.",
        },
      },
      required: ["monthlyEmails"],
    },
  },
  {
    name: "compare_email_marketing",
    description:
      "Compare 12 email marketing & newsletter platforms (Mailchimp, Klaviyo, Kit, Beehiiv, MailerLite, Brevo, Flodesk, Omnisend, ActiveCampaign, Constant Contact, GetResponse, Systeme.io), exposing unsubscribed-contact billing traps and send overage fees.",
    inputSchema: {
      type: "object",
      properties: {
        subscribers: { type: "number", default: 10000, description: "Active email subscribers." },
        campaignsPerMonth: { type: "number", default: 4, description: "Email broadcasts sent per month." },
        billingCycle: { type: "string", enum: ["annual", "monthly"], default: "annual" },
        planLevel: { type: "string", enum: ["entry", "pro"], default: "entry" },
        unsubscribedPct: {
          type: "number",
          default: 20,
          description: "Unsubscribed contacts as % of active list (billed on Mailchimp & Constant Contact).",
        },
        smsPerMonth: { type: "number", default: 0, description: "Optional US SMS sends per month." },
      },
      required: ["subscribers"],
    },
  },
  {
    name: "calculate_newsletter_monetization",
    description:
      "Compare paid newsletter creator net revenue across Substack (10% cut) vs. Beehiiv (0% cut), Kit Commerce, and Systeme.io, including exact Substack break-even MRR.",
    inputSchema: {
      type: "object",
      properties: {
        totalSubscribers: { type: "number", default: 15000 },
        paidSubscribers: { type: "number", default: 300 },
        monthlySubPriceUsd: { type: "number", default: 10 },
        annualBilling: { type: "boolean", default: true },
      },
      required: ["paidSubscribers"],
    },
  },
  {
    name: "list_email_providers",
    description:
      "List all 6 transactional email API platforms and 12 email marketing platforms tracked on MailBillChart.com.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

export function dispatchToolCall(name, args = {}) {
  switch (name) {
    case "compare_transactional_email":
      return compareTransactionalEmail(args);
    case "compare_email_marketing":
      return compareEmailMarketing(args);
    case "calculate_newsletter_monetization":
      return calculateNewsletterMonetization(args);
    case "list_email_providers":
      return listEmailProviders();
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
