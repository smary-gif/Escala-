import {
  ArrowLeftRight,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  FileText,
  Link2,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Share2,
  Trash2,
  UserX,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeWeeklyNfBreakdown,
  downloadNfPdf,
  shareNfPdfViaWhatsApp,
} from '../lib/nfPdf';
import {
  buildWhatsappUrl,
  computeShiftHours,
  ESCALA_FACIL_URL,
  formatBrl,
  formatHoursLabel,
  formatWeekdayShort,
  getInitials,
  type ChangeLogEntry,
  type ChangeLogType,
  type Goal,
  type Person,
  type ScheduleDay,
  type Shift,
  type Subsector,
} from '../types/schedule';

interface QuickLookupViewProps {
  brandName: string;
  people: Person[];
  days: ScheduleDay[];
  subsectors: Subsector[];
  shifts: Shift[];
  goals: Goal[];
  changelog: ChangeLogEntry[];
  searchQuery: string;
  selectedPersonId: string;
  syncingEscalaFacil: boolean;
  lastEscalaFacilSync: string | null;
  escalaFacilError: string | null;
  onSelectPerson: (personId: string) => void;
  onEditShift: (shift: Shift) => void;
  onAddShiftForPerson: (personId: string) => void;
  onReportDropout: (shift: Shift) => void;
  onOpenNfPreview: (personId: string) => void;
  onAddChangeLog: (personId?: string) => void;
  onDeleteChangeLog?: (entry: ChangeLogEntry) => void;
  onSyncEscalaFacil: () => void;
}

const CHANGELOG_META: Record<ChangeLogType, { label: string; badgeClass: string }> = {
  troca_funcao: {
    label: 'Troca de função',
    badgeClass: 'bg-[#DBEAFE] text-[#1E40AF]',
  },
  desistencia: {
    label: 'Desistência',
    badgeClass: 'bg-[#FEE2E2] text-[#991B1B]',
  },
  substituicao: {
    label: 'Substituição',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E]',
  },
  troca_horario: {
    label: 'Troca de horário',
    badgeClass: 'bg-[#F3E8FF] text-[#6B21A8]',
  },
  inclusao: {
    label: 'Inclusão',
    badgeClass: 'bg-[#DCFCE7] text-[#166534]',
  },
};

export function QuickLookupView({
  brandName,
  people,
  days,
  subsectors,
  shifts,
  goals,
  changelog,
  searchQuery,
  selectedPersonId,
  syncingEscalaFacil,
  lastEscalaFacilSync,
  escalaFacilError,
  onSelectPerson,
  onEditShift,
  onAddShiftForPerson,
  onReportDropout,
  onOpenNfPreview,
  onAddChangeLog,
  onDeleteChangeLog,
  onSyncEscalaFacil,
}: QuickLookupViewProps) {
  const q = searchQuery.trim().toLowerCase();
  const filteredPeople = useMemo(
    () =>
      q
        ? people.filter(
            (p) =>
              p.fullName.toLowerCase().includes(q) ||
              p.shortName.toLowerCase().includes(q) ||
              p.role.toLowerCase().includes(q)
          )
        : people,
    [people, q]
  );

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);
  const [logScope, setLogScope] = useState<'all' | 'person'>('all');

  const activePerson =
    filteredPeople.find((p) => p.id === selectedPersonId) ??
    filteredPeople[0] ??
    people[0];

  const dayMap = new Map(days.map((d) => [d.id, d]));
  const subMap = new Map(subsectors.map((s) => [s.id, s]));

  const personShifts = useMemo(() => {
    if (!activePerson) return [];
    return shifts
      .filter((s) => s.personId === activePerson.id)
      .sort((a, b) => {
        const dA = dayMap.get(a.dayId)?.order ?? 0;
        const dB = dayMap.get(b.dayId)?.order ?? 0;
        return dA - dB || a.startTime.localeCompare(b.startTime);
      });
  }, [shifts, activePerson, dayMap]);

  const personGoals = useMemo(() => {
    if (!activePerson) return [];
    return goals.filter((g) => g.personId === activePerson.id);
  }, [goals, activePerson]);

  const visibleChangelog = useMemo(() => {
    const base =
      logScope === 'person' && activePerson
        ? changelog.filter((c) => c.personId === activePerson.id)
        : changelog;
    const filtered = q
      ? base.filter(
          (c) =>
            c.personName.toLowerCase().includes(q) ||
            c.summary.toLowerCase().includes(q) ||
            c.subsectorName.toLowerCase().includes(q)
        )
      : base;
    return filtered.slice().sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }, [changelog, logScope, activePerson, q]);

  const totalHours = personShifts.reduce(
    (acc, s) => acc + computeShiftHours(s.startTime, s.endTime),
    0
  );
  const totalDiarias = personShifts.reduce((acc, s) => acc + s.shiftValue, 0);
  const totalMetas = personGoals
    .filter((g) => g.achieved)
    .reduce((acc, g) => acc + g.bonusValue, 0);
  const totalNotaFiscal = totalDiarias + totalMetas;

  const nfBreakdown = useMemo(() => {
    if (!activePerson) return null;
    return computeWeeklyNfBreakdown({
      personId: activePerson.id,
      brandName,
      people,
      days,
      shifts,
      goals,
    });
  }, [activePerson, brandName, people, days, shifts, goals]);

  const whatsappFullText = useMemo(() => {
    if (!activePerson || !nfBreakdown) return '';
    return [
      `*Escala & Nota Fiscal — ${activePerson.fullName}*`,
      ...personShifts.map((sh) => {
        const d = dayMap.get(sh.dayId);
        const sub = subMap.get(sh.subsectorId);
        return `• ${d?.dayLabel ?? ''} (${formatWeekdayShort(d?.weekday ?? '')}) | ${sub?.name ?? ''} | ${sh.startTime}–${sh.endTime} | ${formatBrl(sh.shiftValue)}`;
      }),
      '',
      `Diárias: ${formatBrl(totalDiarias)} (${personShifts.length} plantões / ${formatHoursLabel(totalHours)})`,
      `Metas atingidas: ${formatBrl(totalMetas)}`,
      `*VALOR A EMITIR NA NOTA FISCAL: ${formatBrl(totalNotaFiscal)}*`,
      '',
      `Link da Escala Fácil: ${ESCALA_FACIL_URL}`,
      'Segue o arquivo PDF do resumo para emissão da NF.',
    ].join('\n');
  }, [
    activePerson,
    nfBreakdown,
    personShifts,
    dayMap,
    subMap,
    totalDiarias,
    totalHours,
    totalMetas,
    totalNotaFiscal,
  ]);

  const handleCopyScheduleSummary = async () => {
    if (!activePerson || !whatsappFullText) return;
    await navigator.clipboard.writeText(whatsappFullText);
    setCopiedSummary(true);
    window.setTimeout(() => setCopiedSummary(false), 2500);
  };

  const handleCopyEscalaFacilLink = async () => {
    await navigator.clipboard.writeText(ESCALA_FACIL_URL);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleDownloadPdf = () => {
    if (!nfBreakdown) return;
    const filename = downloadNfPdf(nfBreakdown);
    setPdfFeedback(
      `PDF ${filename} baixado! Agora anexe esse arquivo ao enviar pelo WhatsApp.`
    );
    window.setTimeout(() => setPdfFeedback(null), 5000);
  };

  const handleSendPdfFile = async () => {
    if (!nfBreakdown) return;
    const mode = await shareNfPdfViaWhatsApp(nfBreakdown);
    if (mode === 'shared') {
      setPdfFeedback(`Arquivo ${nfBreakdown.filename} enviado com o valor da NF!`);
    } else {
      setPdfFeedback(
        `PDF ${nfBreakdown.filename} baixado! Clique em "Enviar pelo WhatsApp" para abrir a conversa e anexar o arquivo.`
      );
    }
    window.setTimeout(() => setPdfFeedback(null), 6000);
  };

  if (!activePerson || !nfBreakdown) {
    return (
      <div className="bg-white border border-[#ECE0E6] rounded-xl p-10 text-center">
        <p className="text-sm font-medium text-[#1F151A]">Nenhuma colaboradora encontrada.</p>
      </div>
    );
  }

  return (
    <section aria-label="Consulta fácil por colaboradora" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1F151A]">Consulta Fácil da Escala</h2>
          <p className="text-xs text-[#6B5460] mt-0.5">
            Consulte plantões, baixe o arquivo PDF da Nota Fiscal, envie pelo WhatsApp com o link da
            Escala Fácil e acompanhe desistências sincronizadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B7A53] hover:bg-[#096343] rounded-lg transition-colors whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            Baixar PDF NF
          </button>
          <button
            type="button"
            onClick={handleSendPdfFile}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F4F38] bg-[#EAF6F0] border border-[#B7DFCB] hover:border-[#0B7A53] rounded-lg transition-colors whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            Enviar arquivo
          </button>
          <a
            href={buildWhatsappUrl(activePerson.whatsapp, whatsappFullText)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B7A53] bg-white border border-[#B7DFCB] hover:border-[#0B7A53] rounded-lg transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Enviar pelo WhatsApp
          </a>
          <button
            type="button"
            onClick={handleCopyScheduleSummary}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] rounded-lg transition-colors whitespace-nowrap"
          >
            {copiedSummary ? (
              <Check className="w-3.5 h-3.5 text-[#16A34A]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedSummary ? 'Copiado' : 'Copiar texto'}
          </button>
          <button
            type="button"
            onClick={() => onOpenNfPreview(activePerson.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#7C224A] bg-[#F7ECF1] hover:bg-[#EFE0E8] rounded-lg transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Ver espelho NF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        </div>
      </div>

      {pdfFeedback && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-[#EAF6F0] border border-[#B7DFCB] text-xs font-medium text-[#0F4F38]">
          {pdfFeedback}
        </div>
      )}

      {/* Escala Fácil Direct Link Card */}
      <div className="no-print bg-[#F4FAF7] border border-[#CBE5D8] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Link2 className="w-4 h-4 text-[#0B7A53] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-[#0F4F38]">
              Link da Escala Fácil ({activePerson.shortName} · NF: {formatBrl(totalNotaFiscal)})
            </p>
            <p className="font-mono text-xs text-[#2E5947] truncate">{ESCALA_FACIL_URL}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={ESCALA_FACIL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F4F38] bg-white border border-[#B7DFCB] hover:border-[#0B7A53] rounded-lg transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Abrir Escala Fácil
          </a>
          <button
            type="button"
            onClick={handleCopyEscalaFacilLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F4F38] bg-white border border-[#B7DFCB] hover:border-[#0B7A53] rounded-lg transition-colors whitespace-nowrap"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-[#0B7A53]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedLink ? 'Link copiado' : 'Copiar link'}
          </button>
          <a
            href={buildWhatsappUrl(activePerson.whatsapp, whatsappFullText)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B7A53] hover:bg-[#096343] rounded-lg transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Mandar link + NF no Whats
          </a>
        </div>
      </div>

      {/* Collaborator Quick Picker Strip */}
      <div className="no-print flex flex-wrap gap-1.5 p-2 bg-white border border-[#ECE0E6] rounded-xl">
        {filteredPeople.map((p) => {
          const isSelected = p.id === activePerson.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPerson(p.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isSelected
                  ? 'bg-[#8E2955] text-white'
                  : 'bg-[#FAF5F7] text-[#3A2831] hover:bg-[#F3E6EC]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: isSelected ? '#FFFFFF' : p.avatarColor }}
                aria-hidden="true"
              />
              {p.shortName}
            </button>
          );
        })}
      </div>

      {/* Individual Profile & NF Breakdown Banner */}
      <div className="bg-white border border-[#ECE0E6] rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div
            className="w-12 h-12 rounded-full text-white text-base font-bold flex items-center justify-center shrink-0"
            style={{ backgroundColor: activePerson.avatarColor }}
          >
            {getInitials(activePerson.fullName)}
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#1F151A]">{activePerson.fullName}</h3>
            <p className="text-xs text-[#6B5460] mt-0.5">
              {activePerson.role || 'Atendimento'} ·{' '}
              <span className="font-mono tabular-nums">{personShifts.length} plantões</span> ·{' '}
              <span className="font-mono tabular-nums">{formatHoursLabel(totalHours)}</span>
              {activePerson.whatsapp ? (
                <span className="font-mono tabular-nums"> · Whats: {activePerson.whatsapp}</span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-5 sm:gap-8 text-right">
          <div>
            <div className="text-[11px] text-[#6B5460]">Diárias</div>
            <div className="font-mono tabular-nums text-sm sm:text-base font-semibold text-[#1F151A]">
              {formatBrl(totalDiarias)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6B5460]">Metas</div>
            <div className="font-mono tabular-nums text-sm sm:text-base font-semibold text-[#16A34A]">
              {formatBrl(totalMetas)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6B5460]">Valor para NF</div>
            <div className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#0B7A53]">
              {formatBrl(totalNotaFiscal)}
            </div>
          </div>
        </div>
      </div>

      {/* Personal Shift Schedule Table */}
      <div className="bg-white border border-[#ECE0E6] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#EFE4EA] flex items-center justify-between gap-4 bg-[#FCF8FA]">
          <h4 className="text-xs font-semibold text-[#5A3D4B]">
            Plantões escalados ({personShifts.length})
          </h4>
          <button
            type="button"
            onClick={() => onAddShiftForPerson(activePerson.id)}
            className="no-print inline-flex items-center gap-1 text-xs font-medium text-[#8E2955] hover:underline"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar plantão para {activePerson.shortName}
          </button>
        </div>

        {personShifts.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B5460]">
            Nenhum plantão atribuído para {activePerson.fullName} ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left min-w-[700px]">
              <thead>
                <tr className="border-b border-[#EFE4EA] text-xs font-semibold text-[#6B5460]">
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4">Subsetor / Função</th>
                  <th className="py-3 px-4">Horário</th>
                  <th className="py-3 px-4">Pausa</th>
                  <th className="py-3 px-4 text-right">Duração</th>
                  <th className="py-3 px-4 text-right">Diária</th>
                  <th className="py-3 px-4 text-right no-print">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EAEF]">
                {personShifts.map((sh) => {
                  const d = dayMap.get(sh.dayId);
                  const sub = subMap.get(sh.subsectorId);
                  const hrs = computeShiftHours(sh.startTime, sh.endTime);

                  return (
                    <tr key={sh.id} className="hover:bg-[#FDF9FB] transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#1F151A]">
                          {d?.dayLabel ?? '--'}
                        </span>
                        <span className="text-xs text-[#6B5460] ml-1.5">
                          {formatWeekdayShort(d?.weekday ?? '')}
                        </span>
                        {d?.holidayTag && (
                          <span className="text-xs font-semibold text-[#8E2955] ml-1.5">
                            · {d.holidayTag}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                            style={{ backgroundColor: sub?.color ?? '#8E2955' }}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-medium text-[#1F151A]">
                            {sub?.name ?? ''}
                          </span>
                          {sh.isSplitShift && (
                            <span className="text-[11px] font-semibold text-[#9A6B13]">
                              (Turno dividido)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#7C224A] whitespace-nowrap">
                        {sh.startTime} – {sh.endTime}
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6B5460] whitespace-nowrap">
                        {sh.breakStart && sh.breakEnd
                          ? `${sh.breakStart}–${sh.breakEnd}`
                          : sh.splitNote || '—'}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#3A2831]">
                        {formatHoursLabel(hrs)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#1F151A]">
                        {formatBrl(sh.shiftValue)}
                      </td>

                      <td className="py-3 px-4 text-right no-print whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditShift(sh)}
                            title="Editar plantão ou trocar função"
                            aria-label="Editar plantão"
                            className="p-1.5 text-[#6B5460] hover:text-[#8E2955] hover:bg-[#FAF1F5] rounded"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onReportDropout(sh)}
                            title="Registrar desistência deste plantão"
                            aria-label="Registrar desistência"
                            className="p-1.5 text-[#6B5460] hover:text-[#B45309] hover:bg-[#FEF3C7] rounded"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Movimentações: Trocas de Função e Desistências (sincronizado da Escala Fácil) */}
      <div className="bg-white border border-[#ECE0E6] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#EFE4EA] flex flex-wrap items-center justify-between gap-3 bg-[#FCF8FA]">
          <div>
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#8E2955]" />
              <h4 className="text-xs font-semibold text-[#1F151A]">
                Trocas de função e desistências ({visibleChangelog.length})
              </h4>
            </div>
            <p className="text-[11px] text-[#6B5460] mt-0.5">
              {escalaFacilError
                ? escalaFacilError
                : lastEscalaFacilSync
                  ? `Puxado da Escala Fácil às ${new Date(lastEscalaFacilSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Puxa liberações e desistências registradas na Escala Fácil'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="flex items-center gap-1 p-0.5 bg-[#F2E7EC] rounded-lg">
              <button
                type="button"
                onClick={() => setLogScope('all')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  logScope === 'all'
                    ? 'bg-white text-[#7C224A] shadow-sm'
                    : 'text-[#6B5460] hover:text-[#1F151A]'
                }`}
              >
                Toda a escala
              </button>
              <button
                type="button"
                onClick={() => setLogScope('person')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  logScope === 'person'
                    ? 'bg-white text-[#7C224A] shadow-sm'
                    : 'text-[#6B5460] hover:text-[#1F151A]'
                }`}
              >
                Só {activePerson.shortName}
              </button>
            </div>

            <button
              type="button"
              onClick={onSyncEscalaFacil}
              disabled={syncingEscalaFacil}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F4F38] bg-[#EAF6F0] border border-[#B7DFCB] hover:border-[#0B7A53] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingEscalaFacil ? 'animate-spin' : ''}`}
              />
              {syncingEscalaFacil ? 'Puxando...' : 'Puxar da Escala Fácil'}
            </button>

            <button
              type="button"
              onClick={() => onAddChangeLog(activePerson.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#7C224A] bg-[#F7ECF1] hover:bg-[#EFE0E8] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Registrar troca / desistência
            </button>
          </div>
        </div>

        {visibleChangelog.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6B5460]">
            Nenhuma troca de função ou desistência registrada neste filtro. Clique em &ldquo;Puxar
            da Escala Fácil&rdquo; para importar liberações ou registre manualmente.
          </div>
        ) : (
          <ul className="divide-y divide-[#F3EAEF]">
            {visibleChangelog.map((entry) => {
              const meta = CHANGELOG_META[entry.type] ?? CHANGELOG_META.troca_funcao;
              const isFromEscalaFacil = entry.id.startsWith('ef_');
              return (
                <li
                  key={entry.id}
                  className="px-5 py-3.5 flex flex-wrap items-start justify-between gap-3 hover:bg-[#FDF9FB] transition-colors"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      {isFromEscalaFacil && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#EAF6F0] text-[#0F4F38]">
                          Escala Fácil
                        </span>
                      )}
                      {entry.dayLabel && (
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-[#5A3D4B]">
                          {entry.dayLabel}
                        </span>
                      )}
                      {entry.subsectorName && (
                        <span className="text-[11px] text-[#6B5460]">· {entry.subsectorName}</span>
                      )}
                      <span className="font-mono tabular-nums text-[11px] text-[#8A717E]">
                        · {entry.createdAtIso.slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#1F151A]">{entry.summary}</p>
                    {entry.reason && (
                      <p className="text-[11px] text-[#6B5460]">Motivo: {entry.reason}</p>
                    )}
                  </div>

                  {onDeleteChangeLog && (
                    <button
                      type="button"
                      onClick={() => onDeleteChangeLog(entry)}
                      aria-label="Remover registro"
                      className="no-print p-1 text-[#8A717E] hover:text-[#DC2626] rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
