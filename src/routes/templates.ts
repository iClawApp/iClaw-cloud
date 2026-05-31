/**
 * /api/templates — AI worker catalog (MongoDB).
 *
 *   GET  /api/templates       → { version, templates[] }
 *   GET  /api/templates/:id   → single manifest
 *   POST /api/templates       → create (public, rate-limited)
 */

import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Template, templateToManifest } from '../models/Template';
import { templateCreateLimiter, templateReadLimiter } from '../middleware/rateLimit';
import { allocateUniqueSlug } from '../lib/slugify';
import { ROLE_CATEGORIES } from '../lib/roleCategories';
import { buildTemplateSearchTokens } from '../lib/templateSearch';

export const templatesRouter: Router = Router();

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

const SlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'id must be lowercase slug (a-z, 0-9, hyphens)');

const AskFieldSchema = z.object({
  key: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(120),
  type: z.enum(['select', 'text']),
  options: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
});

const McpServerSchema = z
  .object({
    name: z.string().trim().min(1).max(64),
    transport: z.enum(['streamable-http', 'sse', 'stdio']),
    url: z.string().trim().url().max(500).optional(),
    command: z.string().trim().min(1).max(200).optional(),
    args: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    auth: z.enum(['oauth', 'bearer', 'env', 'none']).default('none'),
    secrets: z
      .array(
        z.object({
          key: z.string().trim().min(1).max(64),
          label: z.string().trim().min(1).max(120),
        }),
      )
      .max(10)
      .optional(),
    description: z.string().trim().max(240).optional(),
  })
  .superRefine((s, ctx) => {
    if ((s.transport === 'streamable-http' || s.transport === 'sse') && !s.url) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'url is required for http/sse transport' });
    }
    if (s.transport === 'stdio' && !s.command) {
      ctx.addIssue({ code: 'custom', path: ['command'], message: 'command is required for stdio transport' });
    }
  });

const CreateTemplateBodySchema = z.object({
  /** Optional — auto-generated from title when omitted. */
  id: SlugSchema.optional(),
  title: z.string().trim().min(1).max(120),
  tagline: z.string().trim().min(1).max(240),
  category: z.enum(ROLE_CATEGORIES),
  icon: z.string().trim().max(8).optional().default(''),
  forWhom: z.string().trim().min(1).max(240),
  search: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  agentId: z.string().trim().min(1).max(80).default('openclaw/default'),
  ask: z.array(AskFieldSchema).max(10).default([]),
  mcpServers: z.array(McpServerSchema).max(5).default([]),
  promptTemplate: z.string().trim().min(1).max(16_000),
  firstHint: z.string().trim().max(240).optional().nullable(),
});

templatesRouter.get('/', templateReadLimiter, async (_req, res, next) => {
  try {
    const docs = await Template.find().sort({ category: 1, title: 1 });
    res.json({
      version: 1,
      templates: docs.map((d) => templateToManifest(d)),
    });
  } catch (err) {
    next(err);
  }
});

templatesRouter.get('/:id', templateReadLimiter, async (req, res, next) => {
  try {
    const id = String(req.params.id ?? '').trim().toLowerCase();
    if (!SlugSchema.safeParse(id).success) {
      throw new HttpError(400, 'invalid id');
    }
    const doc = await Template.findOne({ id });
    if (!doc) throw new HttpError(404, 'template not found');
    res.json(templateToManifest(doc));
  } catch (err) {
    next(err);
  }
});

templatesRouter.post('/', templateCreateLimiter, async (req, res, next) => {
  try {
    const parsed = CreateTemplateBodySchema.safeParse(req.body);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ');
      throw new HttpError(400, `invalid body — ${detail}`);
    }
    const body = parsed.data;

    for (const field of body.ask) {
      if (field.type === 'select' && (!field.options || field.options.length === 0)) {
        throw new HttpError(400, `ask field "${field.key}" (select) requires options`);
      }
    }

    const id =
      body.id ??
      (await allocateUniqueSlug(body.title, async (slug) => {
        return Boolean(await Template.findOne({ id: slug }));
      }));

    const creatorIpHash =
      typeof req.ip === 'string' && req.ip ? sha256Hex(req.ip) : null;

    const search =
      body.search && body.search.length > 0
        ? body.search
        : buildTemplateSearchTokens({
            title: body.title,
            tagline: body.tagline,
            category: body.category,
            forWhom: body.forWhom,
          });

    const doc = await Template.create({
      ...body,
      id,
      search,
      firstHint: body.firstHint?.trim() || null,
      creatorIpHash,
    });

    res.status(201).json(templateToManifest(doc));
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code: number }).code === 11000
    ) {
      next(new HttpError(409, 'template id already exists'));
      return;
    }
    next(err);
  }
});
