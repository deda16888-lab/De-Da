import 'dotenv/config';
import express, { Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import mammoth from 'mammoth';
import { z } from 'zod';
import {
  AuthRequest,
  requireAdminHr,
  requireAuth,
  requireAuthHeader,
  requireAuthorizedHr,
} from './src/middleware/auth.ts';
import {
  addAuthorizedEmail,
  listTeamAccess,
  removeAuthorizedEmail,
  updateUserAccess,
} from './src/db/users.ts';
import {
  createCandidateWithDetails,
  deleteCandidatePermanently,
  findDuplicates,
  getCandidateById,
  getCandidateFile,
  getCandidatesByIds,
  listAndSearchCandidates,
  updateCandidateWithDetails,
} from './src/db/candidates.ts';
import {
  CvValidationError,
  extractCvWithGemini,
  sanitizeDocxHtml,
} from './src/server/geminiExtractor.ts';
import { buildCandidatesWorkbook } from './src/server/excelExport.ts';
import { CvExtractionSchema } from './src/shared/cvTypes.ts';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.jpg', '.jpeg', '.png']);

function resolveCanonicalMime(file: Express.Multer.File): string | null {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return null;
  }
  if (ext === '.pdf' || file.mimetype === 'application/pdf') return 'application/pdf';
  if (
    ext === '.docx' ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (ext === '.png' || file.mimetype === 'image/png') return 'image/png';
  if (
    ext === '.jpg' ||
    ext === '.jpeg' ||
    file.mimetype === 'image/jpeg' ||
    file.mimetype === 'image/jpg' ||
    file.mimetype === 'image/pjpeg'
  ) {
    return 'image/jpeg';
  }
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB per CV
  },
});

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Current authenticated user profile & authorization status
  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({
      user: req.dbUser,
    });
  });

  // Team Access Management (Admin HR only)
  app.get('/api/team', requireAdminHr, async (_req: AuthRequest, res: Response) => {
    try {
      const data = await listTeamAccess();
      res.json(data);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load team';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/team/emails', requireAdminHr, async (req: AuthRequest, res: Response) => {
    const schema = z.object({
      email: z.string().email(),
      role: z.enum(['admin', 'hr']).default('hr'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    try {
      const entry = await addAuthorizedEmail(
        parsed.data.email,
        parsed.data.role,
        req.dbUser!.uid
      );
      res.json(entry);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to add authorized email';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/team/users/:id', requireAdminHr, async (req: AuthRequest, res: Response) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }
    const schema = z.object({
      authorized: z.boolean(),
      role: z.enum(['admin', 'hr']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user access payload' });
    }
    if (req.dbUser!.id === targetId && !parsed.data.authorized) {
      return res.status(400).json({ error: 'You cannot revoke your own admin access.' });
    }
    try {
      const updated = await updateUserAccess(targetId, parsed.data.authorized, parsed.data.role);
      if (!updated) return res.status(404).json({ error: 'User not found' });
      res.json(updated);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update user access';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/team/emails/:id', requireAdminHr, async (req: AuthRequest, res: Response) => {
    const entryId = Number(req.params.id);
    if (!Number.isInteger(entryId) || entryId <= 0) {
      return res.status(400).json({ error: 'Invalid entry ID' });
    }
    try {
      const deleted = await removeAuthorizedEmail(entryId);
      if (!deleted) return res.status(404).json({ error: 'Entry not found' });
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to remove authorized email';
      res.status(500).json({ error: msg });
    }
  });

  // Extract CV using Gemini (server-only API key) + validate JSON + check duplicates
  app.post(
    '/api/candidates/extract',
    requireAuthHeader,
    upload.single('file'),
    requireAuthorizedHr,
    async (req: AuthRequest, res: Response) => {
      if (!req.file) {
        return res.status(400).json({ error: 'No CV file uploaded.' });
      }
      const mimeType = resolveCanonicalMime(req.file);
      if (!mimeType) {
        return res.status(400).json({
          error: 'Unsupported file format. Please upload PDF, DOCX, JPG, or PNG.',
        });
      }

      // Decode UTF-8 original filename safely (multer latin1 workaround)
      const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');

      try {
        const { data, docxHtml } = await extractCvWithGemini({
          buffer: req.file.buffer,
          mimeType,
          fileName: originalName,
        });

        const duplicates = await findDuplicates({
          phone: data.identity.phone,
          email: data.identity.email,
        });

        res.json({
          extracted: data,
          duplicates,
          docxHtml,
          fileMeta: {
            fileName: originalName,
            mimeType,
            fileSize: req.file.size,
          },
        });
      } catch (error: unknown) {
        if (error instanceof CvValidationError) {
          return res.status(422).json({
            error: error.message,
            code: 'INVALID_EXTRACTION_JSON',
          });
        }
        console.error('CV extraction failed:', error);
        const msg =
          error instanceof Error
            ? error.message
            : 'AI extraction failed. Please try again.';
        res.status(502).json({ error: msg, code: 'EXTRACTION_FAILED' });
      }
    }
  );

  // Duplicate check endpoint (live check while HR edits phone/email)
  app.post(
    '/api/candidates/check-duplicates',
    requireAuthorizedHr,
    async (req: AuthRequest, res: Response) => {
      const schema = z.object({
        phone: z.string().nullable().optional(),
        email: z.string().nullable().optional(),
        excludeCandidateId: z.number().int().positive().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid duplicate check request' });
      }
      try {
        const duplicates = await findDuplicates(parsed.data);
        res.json({ duplicates });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Failed to check duplicates';
        res.status(500).json({ error: msg });
      }
    }
  );

  // List & search candidates
  app.get('/api/candidates', requireAuthorizedHr, async (req: AuthRequest, res: Response) => {
    try {
      const list = await listAndSearchCandidates({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        name: typeof req.query.name === 'string' ? req.query.name : undefined,
        phone: typeof req.query.phone === 'string' ? req.query.phone : undefined,
        skill: typeof req.query.skill === 'string' ? req.query.skill : undefined,
        school: typeof req.query.school === 'string' ? req.query.school : undefined,
        company: typeof req.query.company === 'string' ? req.query.company : undefined,
        position: typeof req.query.position === 'string' ? req.query.position : undefined,
        gender: typeof req.query.gender === 'string' ? req.query.gender : undefined,
      });
      res.json({ candidates: list });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load candidates';
      res.status(500).json({ error: msg });
    }
  });

  // Export selected or filtered candidates to multi-sheet Excel
  app.post(
    '/api/candidates/export',
    requireAuthorizedHr,
    async (req: AuthRequest, res: Response) => {
      const schema = z.object({
        candidateIds: z.array(z.number().int().positive()).optional(),
        filters: z
          .object({
            q: z.string().optional(),
            name: z.string().optional(),
            phone: z.string().optional(),
            skill: z.string().optional(),
            school: z.string().optional(),
            company: z.string().optional(),
            position: z.string().optional(),
            gender: z.string().optional(),
          })
          .optional(),
      });
      const parsed = schema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid export request' });
      }
      try {
        const records =
          parsed.data.candidateIds && parsed.data.candidateIds.length > 0
            ? await getCandidatesByIds(parsed.data.candidateIds)
            : await listAndSearchCandidates(parsed.data.filters ?? {});

        if (records.length === 0) {
          return res.status(400).json({ error: 'No candidates matched for export.' });
        }

        const buffer = await buildCandidatesWorkbook(records);
        const dateStamp = new Date().toISOString().slice(0, 10);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="candidates_export_${dateStamp}.xlsx"`
        );
        res.send(buffer);
      } catch (error: unknown) {
        console.error('Excel export failed:', error);
        const msg = error instanceof Error ? error.message : 'Failed to generate Excel workbook';
        res.status(500).json({ error: msg });
      }
    }
  );

  // Create candidate + store original CV file
  app.post(
    '/api/candidates',
    requireAuthHeader,
    upload.single('file'),
    requireAuthorizedHr,
    async (req: AuthRequest, res: Response) => {
      try {
        const rawPayload =
          typeof req.body.payload === 'string' ? JSON.parse(req.body.payload) : req.body.payload;
        const parsed = CvExtractionSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return res.status(400).json({
            error: 'Invalid candidate data payload.',
            details: parsed.error.issues,
          });
        }

        let fileEntry:
          | {
              fileName: string;
              mimeType: string;
              fileSize: number;
              fileData: string;
              docxHtml: string | null;
            }
          | undefined;

        if (req.file) {
          const mimeType = resolveCanonicalMime(req.file);
          if (!mimeType) {
            return res.status(400).json({ error: 'Unsupported original CV file type.' });
          }
          const fileName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
          let docxHtml: string | null = null;
          if (
            mimeType ===
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          ) {
            const htmlResult = await mammoth.convertToHtml({ buffer: req.file.buffer });
            docxHtml = sanitizeDocxHtml(htmlResult.value || '');
          }
          fileEntry = {
            fileName,
            mimeType,
            fileSize: req.file.size,
            fileData: req.file.buffer.toString('base64'),
            docxHtml,
          };
        }

        const created = await createCandidateWithDetails({
          payload: parsed.data,
          file: fileEntry,
          createdByUid: req.dbUser!.uid,
        });

        res.status(201).json({ candidate: created });
      } catch (error: unknown) {
        console.error('Failed to save candidate:', error);
        const msg = error instanceof Error ? error.message : 'Failed to save candidate';
        res.status(500).json({ error: msg });
      }
    }
  );

  // Get single candidate
  app.get('/api/candidates/:id', requireAuthorizedHr, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid candidate ID' });
    }
    try {
      const candidate = await getCandidateById(id);
      if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
      res.json({ candidate });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load candidate';
      res.status(500).json({ error: msg });
    }
  });

  // Update candidate fields & child tables
  app.put('/api/candidates/:id', requireAuthorizedHr, async (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid candidate ID' });
    }
    const parsed = CvExtractionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid candidate payload.',
        details: parsed.error.issues,
      });
    }
    try {
      const updated = await updateCandidateWithDetails(id, parsed.data);
      if (!updated) return res.status(404).json({ error: 'Candidate not found' });
      res.json({ candidate: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update candidate';
      res.status(500).json({ error: msg });
    }
  });

  // Permanently delete candidate + original CV file (cascade)
  app.delete(
    '/api/candidates/:id',
    requireAuthorizedHr,
    async (req: AuthRequest, res: Response) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid candidate ID' });
      }
      try {
        const deleted = await deleteCandidatePermanently(id);
        if (!deleted) return res.status(404).json({ error: 'Candidate not found' });
        res.json({ ok: true, id });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Failed to delete candidate';
        res.status(500).json({ error: msg });
      }
    }
  );

  // Download or preview original CV file (or DOCX HTML preview)
  app.get(
    '/api/candidates/:id/file',
    requireAuthorizedHr,
    async (req: AuthRequest, res: Response) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid candidate ID' });
      }
      try {
        const file = await getCandidateFile(id);
        if (!file) return res.status(404).json({ error: 'Original CV file not found' });

        if (req.query.preview === 'docx-html') {
          return res.json({
            fileName: file.fileName,
            mimeType: file.mimeType,
            docxHtml: file.docxHtml ?? '',
          });
        }

        const buffer = Buffer.from(file.fileData, 'base64');
        const safeName = encodeURIComponent(file.fileName);
        const disposition = req.query.download === '1' ? 'attachment' : 'inline';
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader(
          'Content-Disposition',
          `${disposition}; filename*=UTF-8''${safeName}`
        );
        res.send(buffer);
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : 'Failed to fetch CV file';
        res.status(500).json({ error: msg });
      }
    }
  );

  // Upload & general API error handler
  app.use((err: unknown, _req: Request, res: Response, _next: (err?: unknown) => void) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    console.error('Unhandled server error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: message });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

// Start server when executed directly (allows importing createApp in tests)
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isMain) {
  startServer();
}
