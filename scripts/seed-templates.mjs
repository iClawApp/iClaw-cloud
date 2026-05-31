/**
 * Seed AI worker templates into MongoDB (idempotent — skips existing slugs).
 *
 *   npm run seed:templates
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedPath = path.join(__dirname, 'seed-templates.json');
const seeds = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

const mongoUrl = process.env.MONGO_URL;
const dbName = process.env.MONGO_DB_NAME || 'iclaw_cloud';

if (!mongoUrl) {
  console.error('[seed:templates] MONGO_URL is required');
  process.exit(1);
}

const AskFieldSchema = new mongoose.Schema(
  {
    key: String,
    label: String,
    type: String,
    options: [String],
  },
  { _id: false },
);

const McpSecretSchema = new mongoose.Schema(
  { key: String, label: String },
  { _id: false },
);

const McpServerSchema = new mongoose.Schema(
  {
    name: String,
    transport: String,
    url: String,
    command: String,
    args: [String],
    auth: String,
    secrets: [McpSecretSchema],
    description: String,
  },
  { _id: false },
);

const TemplateSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    title: String,
    tagline: String,
    category: String,
    icon: String,
    forWhom: String,
    search: [String],
    agentId: String,
    ask: [AskFieldSchema],
    mcpServers: [McpServerSchema],
    promptTemplate: String,
    firstHint: { type: String, default: null },
    creatorIpHash: { type: String, default: null },
  },
  { timestamps: true, versionKey: false },
);

const Template = mongoose.models.Template || mongoose.model('Template', TemplateSchema);

await mongoose.connect(mongoUrl, { dbName });

let inserted = 0;
let updated = 0;

// Upsert so re-seeding pushes role edits (ask / prompt / mcp) to existing slugs.
for (const row of seeds) {
  const res = await Template.updateOne({ id: row.id }, { $set: row }, { upsert: true });
  if (res.upsertedCount && res.upsertedCount > 0) {
    inserted += 1;
    console.log(`[seed:templates] + ${row.id}`);
  } else {
    updated += 1;
    console.log(`[seed:templates] ~ ${row.id}`);
  }
}

console.log(`[seed:templates] done — inserted ${inserted}, updated ${updated}`);
await mongoose.disconnect();
