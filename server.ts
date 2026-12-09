import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ESCALA_FACIL_BASE = 'https://escala-facil-consulta.base44.app';
const ESCALA_FACIL_APP_ID = '6aa98f607bccd71ef44b509b';

interface EscalaFacilReleaseLog {
  id: string;
  collaborator_name?: string;
  day?: string;
  function_name?: string;
  start_time?: string;
  end_time?: string;
  created_date?: string;
}

interface EscalaFacilHolidayResponse {
  id: string;
  holiday_name?: string;
  holiday_date?: string;
  collaborator_name?: string;
  can_work?: boolean;
  created_date?: string;
}

interface EscalaFacilScaleAudit {
  id: string;
  action?: string;
  actor?: string;
  collaborator_name?: string;
  function_name?: string;
  day?: string;
  details?: string;
  summary?: string;
  happened_at?: string;
  created_date?: string;
}

interface EscalaFacilTeamMember {
  id: string;
  collaborator_name?: string;
  function_name?: string;
  start_time?: string;
  end_time?: string;
}

async function fetchEntity<T>(entity: string): Promise<T[]> {
  const url = `${ESCALA_FACIL_BASE}/api/apps/${ESCALA_FACIL_APP_ID}/entities/${encodeURIComponent(entity)}`;
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    if (Array.isArray(data)) return data as T[];
    if (data && typeof data === 'object' && Array.isArray((data as { items?: unknown[] }).items)) {
      return (data as { items: T[] }).items;
    }
    return [];
  } catch {
    return [];
  }
}

function formatDayPt(rawDay: string | undefined): string {
  const normalized = (rawDay || '').toLowerCase().trim();
  if (normalized === 'sabado') return 'Sábado';
  if (normalized === 'domingo') return 'Domingo';
  if (normalized === 'corujao') return 'Corujão';
  return rawDay?.trim() || '';
}

function clampText(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/escala-facil/sync', async (_req, res) => {
    try {
      const [releaseLogs, holidayResponses, scaleAudits, teamMembers] = await Promise.all([
        fetchEntity<EscalaFacilReleaseLog>('ReleaseLog'),
        fetchEntity<EscalaFacilHolidayResponse>('HolidayResponse'),
        fetchEntity<EscalaFacilScaleAudit>('ScaleAudit'),
        fetchEntity<EscalaFacilTeamMember>('TeamMember'),
      ]);

      const events: Array<{
        id: string;
        type: 'troca_funcao' | 'desistencia' | 'substituicao' | 'troca_horario' | 'inclusao';
        personName: string;
        dayLabel: string;
        subsectorName: string;
        summary: string;
        reason: string;
        createdAtIso: string;
      }> = [];

      for (const rel of releaseLogs) {
        const name = clampText(rel.collaborator_name, 100);
        if (!name) continue;
        const dayPt = formatDayPt(rel.day);
        const fn = clampText(rel.function_name, 80);
        const timeRange =
          rel.start_time && rel.end_time ? `${rel.start_time}–${rel.end_time}` : '';
        const safeId = `ef_rel_${String(rel.id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
        events.push({
          id: safeId.slice(0, 64),
          type: 'desistencia',
          personName: name,
          dayLabel: clampText(dayPt, 30),
          subsectorName: fn,
          summary: clampText(
            `${name} liberou/desistiu do plantão${dayPt ? ` de ${dayPt}` : ''}${
              fn || timeRange ? ` (${[fn, timeRange].filter(Boolean).join(' · ')})` : ''
            }`,
            220
          ),
          reason: 'Sincronizado da Escala Fácil (ReleaseLog)',
          createdAtIso: clampText(rel.created_date, 19) || new Date().toISOString().slice(0, 19),
        });
      }

      for (const hr of holidayResponses) {
        if (hr.can_work !== false) continue;
        const name = clampText(hr.collaborator_name, 100);
        if (!name) continue;
        const holidayDate = hr.holiday_date
          ? `${hr.holiday_date.slice(8, 10)}/${hr.holiday_date.slice(5, 7)}`
          : '';
        const safeId = `ef_hol_${String(hr.id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
        events.push({
          id: safeId.slice(0, 64),
          type: 'desistencia',
          personName: name,
          dayLabel: clampText(holidayDate || hr.holiday_name, 30),
          subsectorName: clampText(hr.holiday_name || 'Feriado', 80),
          summary: clampText(
            `${name} marcou desistência / indisponibilidade no feriado ${hr.holiday_name || ''}${
              holidayDate ? ` (${holidayDate})` : ''
            }`,
            220
          ),
          reason: 'Sincronizado da Escala Fácil (Resposta de Feriado)',
          createdAtIso: clampText(hr.created_date, 19) || new Date().toISOString().slice(0, 19),
        });
      }

      for (const audit of scaleAudits) {
        const rawAction = String(audit.action || '').toLowerCase();
        const type: 'troca_funcao' | 'desistencia' | 'substituicao' | 'troca_horario' | 'inclusao' =
          rawAction.includes('desist') || rawAction.includes('releas') || rawAction.includes('remov')
            ? 'desistencia'
            : rawAction.includes('subst')
              ? 'substituicao'
              : rawAction.includes('horar')
                ? 'troca_horario'
                : 'troca_funcao';
        const name = clampText(audit.collaborator_name || audit.actor || 'Equipe', 100);
        const fn = clampText(audit.function_name, 80);
        const dayPt = formatDayPt(audit.day);
        const summary = clampText(
          audit.summary || audit.details || `${name}: ${audit.action || 'alteração na escala'}`,
          220
        );
        const safeId = `ef_aud_${String(audit.id || '').replace(/[^a-zA-Z0-9_-]/g, '')}`;
        events.push({
          id: safeId.slice(0, 64),
          type,
          personName: name,
          dayLabel: clampText(dayPt, 30),
          subsectorName: fn,
          summary,
          reason: 'Sincronizado da Escala Fácil (Auditoria)',
          createdAtIso:
            clampText(audit.happened_at || audit.created_date, 19) ||
            new Date().toISOString().slice(0, 19),
        });
      }

      res.json({
        sourceUrl: ESCALA_FACIL_BASE,
        syncedAt: new Date().toISOString(),
        events: events.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso)),
        teamMembersCount: teamMembers.length,
        teamMembers: teamMembers.map((m) => ({
          id: m.id,
          name: clampText(m.collaborator_name, 100),
          functionName: clampText(m.function_name, 80),
          startTime: clampText(m.start_time, 10),
          endTime: clampText(m.end_time, 10),
        })),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Falha ao consultar Escala Fácil',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

createApp();
