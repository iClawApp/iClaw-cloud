/**
 * AI worker template — gallery manifest stored in MongoDB.
 * Served via GET /api/templates; anyone can POST a new one (rate-limited).
 */

import { Schema, model, type InferSchemaType, type Model } from 'mongoose';

const AskFieldSchema = new Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: { type: String, required: true, enum: ['select', 'text'] },
    options: { type: [String], default: undefined },
  },
  { _id: false },
);

const McpSecretSchema = new Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
  },
  { _id: false },
);

/**
 * One MCP tool server the role needs. iClaw never connects this itself — the
 * agent provisions it at runtime via the `openclaw mcp` CLI (see mcpPlaybook on
 * the iClaw side). Stored as plain data so ANY future MCP server is just a
 * manifest entry, no code change in iClaw or OpenClaw.
 */
const McpServerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 64 },
    transport: { type: String, required: true, enum: ['streamable-http', 'sse', 'stdio'] },
    url: { type: String, trim: true, maxlength: 500, default: undefined },
    command: { type: String, trim: true, maxlength: 200, default: undefined },
    args: { type: [String], default: undefined },
    auth: { type: String, enum: ['oauth', 'bearer', 'env', 'none'], default: 'none' },
    secrets: { type: [McpSecretSchema], default: undefined },
    description: { type: String, trim: true, maxlength: 240, default: undefined },
  },
  { _id: false },
);

const TemplateSchema = new Schema(
  {
    /** URL-safe slug — unique, immutable after create. */
    id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    tagline: { type: String, required: true, trim: true, maxlength: 240 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    icon: { type: String, trim: true, maxlength: 8, default: '' },
    forWhom: { type: String, required: true, trim: true, maxlength: 240 },
    search: { type: [String], required: true, default: [] },
    agentId: { type: String, required: true, trim: true, default: 'openclaw/default' },
    ask: { type: [AskFieldSchema], required: true, default: [] },
    mcpServers: { type: [McpServerSchema], default: [] },
    promptTemplate: { type: String, required: true, trim: true, maxlength: 16_000 },
    firstHint: { type: String, trim: true, maxlength: 240, default: null },
    /** SHA-256 of creator IP — abuse response only. */
    creatorIpHash: { type: String, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
    minimize: false,
  },
);

TemplateSchema.index({ category: 1, title: 1 });

export type TemplateDoc = InferSchemaType<typeof TemplateSchema> & {
  _id: import('mongoose').Types.ObjectId;
};

export const Template: Model<TemplateDoc> = model<TemplateDoc>('Template', TemplateSchema);

export type McpServerWire = {
  name: string;
  transport: 'streamable-http' | 'sse' | 'stdio';
  url?: string;
  command?: string;
  args?: string[];
  auth: 'oauth' | 'bearer' | 'env' | 'none';
  secrets?: { key: string; label: string }[];
  description?: string;
};

export type TemplateManifestWire = {
  id: string;
  title: string;
  tagline: string;
  category: string;
  icon?: string;
  forWhom: string;
  search: string[];
  agentId: string;
  ask: { key: string; label: string; type: 'select' | 'text'; options?: string[] }[];
  mcpServers?: McpServerWire[];
  promptTemplate: string;
  firstHint?: string;
};

export function templateToManifest(doc: TemplateDoc): TemplateManifestWire {
  return {
    id: doc.id,
    title: doc.title,
    tagline: doc.tagline,
    category: doc.category,
    ...(doc.icon ? { icon: doc.icon } : {}),
    forWhom: doc.forWhom,
    search: doc.search ?? [],
    agentId: doc.agentId,
    ask: (doc.ask ?? []).map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type as 'select' | 'text',
      ...(f.options?.length ? { options: f.options as string[] } : {}),
    })),
    ...(doc.mcpServers?.length
      ? {
          mcpServers: doc.mcpServers.map((s) => ({
            name: s.name,
            transport: s.transport as 'streamable-http' | 'sse' | 'stdio',
            ...(s.url ? { url: s.url } : {}),
            ...(s.command ? { command: s.command } : {}),
            ...(s.args?.length ? { args: s.args as string[] } : {}),
            auth: (s.auth ?? 'none') as 'oauth' | 'bearer' | 'env' | 'none',
            ...(s.secrets?.length
              ? { secrets: s.secrets.map((x) => ({ key: x.key, label: x.label })) }
              : {}),
            ...(s.description ? { description: s.description } : {}),
          })),
        }
      : {}),
    promptTemplate: doc.promptTemplate,
    ...(doc.firstHint ? { firstHint: doc.firstHint } : {}),
  };
}
