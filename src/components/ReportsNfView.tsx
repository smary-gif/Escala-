import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeShiftHours,
  formatBrl,
  formatHoursLabel,
  getInitials,
  type ClosingReport,
  type Goal,
  type NfStatus,
  type Person,
  type ScheduleDay,
  type Shift,
  type Subsector,
} from '../types/schedule';

interface ReportsNfViewProps {
  people: Person[];
  days: ScheduleDay[];
  subsectors: Subsector[];
  shifts: Shift[];
  goals: Goal[];
  reports: ClosingReport[];
  searchQuery: string;
  onAddGoal: (personId?: string) => void;
  onEditGoal: (goal: Goal) => void;
  onToggleGoalAchieved: (goal: Goal) => void;
  onDeleteGoal: (goal: Goal) => void;
  onSaveSnapshotReport: (preset: Omit<ClosingReport, 'id'>) => void;
  onEditReport: (report: ClosingReport) => void;
  onDeleteReport: (report: ClosingReport) => void;
  onOpenNfPreview: (personId: string | 'ALL', report?: ClosingReport) => void;
}

const NF_STATUS_META: Record<NfStatus, { label: string; badgeClass: string }> = {
  rascunho: {
    label: 'Rascunho',
    badgeClass: 'bg-[#F5EDF1] text-[#5A3D4B]',
  },
  aguardando_nf: {
    label: 'Aguardando NF',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E]',
  },
  nf_emitida: {
    label: 'NF Emitida',
    badgeClass: 'bg-[#DBEAFE] text-[#1E40AF]',
  },
  paga: {
    label: 'Paga',
    badgeClass: 'bg-[#DCFCE7] text-[#166534]',
  },
};

export function ReportsNfView({
  people,
  shifts,
  goals,
  reports,
  searchQuery,
  onAddGoal,
  onEditGoal,
  onToggleGoalAchieved,
  onDeleteGoal,
  onSaveSnapshotReport,
  onEditReport,
  onDeleteReport,
  onOpenNfPreview,
}: ReportsNfViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | NfStatus>('all');
  const [personFilter, setPersonFilter] = useState<string>('ALL');
  const q = searchQuery.trim().toLowerCase();

  const personSummaries = useMemo(() => {
    return people
      .map((person) => {
        const pShifts = shifts.filter((s) => s.personId === person.id);
        const pGoals = goals.filter((g) => g.personId === person.id);
        const totalHours = pShifts.reduce(
          (acc, s) => acc + computeShiftHours(s.startTime, s.endTime),
          0
        );
        const totalDiarias = pShifts.reduce((acc, s) => acc + s.shiftValue, 0);
        const achievedGoals = pGoals.filter((g) => g.achieved);
        const totalMetas = achievedGoals.reduce((acc, g) => acc + g.bonusValue, 0);
        return {
          person,
          shiftsCount: pShifts.length,
          totalHours,
          totalDiarias,
          goalsCount: pGoals.length,
          achievedCount: achievedGoals.length,
          totalMetas,
          totalNf: totalDiarias + totalMetas,
        };
      })
      .filter((item) => {
        if (personFilter !== 'ALL' && item.person.id !== personFilter) return false;
        if (!q) return true;
        return (
          item.person.fullName.toLowerCase().includes(q) ||
          item.person.shortName.toLowerCase().includes(q)
        );
      });
  }, [people, shifts, goals, personFilter, q]);

  const grandTotals = useMemo(() => {
    const totalDiarias = personSummaries.reduce((acc, i) => acc + i.totalDiarias, 0);
    const totalMetas = personSummaries.reduce((acc, i) => acc + i.totalMetas, 0);
    const totalHours = personSummaries.reduce((acc, i) => acc + i.totalHours, 0);
    const shiftsCount = personSummaries.reduce((acc, i) => acc + i.shiftsCount, 0);
    return {
      shiftsCount,
      totalHours,
      totalDiarias,
      totalMetas,
      totalNf: totalDiarias + totalMetas,
    };
  }, [personSummaries]);

  const filteredGoals = useMemo(() => {
    const personMap = new Map(people.map((p) => [p.id, p]));
    return goals.filter((g) => {
      if (personFilter !== 'ALL' && g.personId !== personFilter) return false;
      if (!q) return true;
      const p = personMap.get(g.personId);
      return (
        g.title.toLowerCase().includes(q) ||
        p?.fullName.toLowerCase().includes(q) ||
        p?.shortName.toLowerCase().includes(q)
      );
    });
  }, [goals, people, personFilter, q]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (statusFilter !== 'all' && r.nfStatus !== statusFilter) return false;
      if (personFilter !== 'ALL' && r.personId !== personFilter && r.personId !== 'ALL') {
        return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.personName.toLowerCase().includes(q) ||
        r.competencia.toLowerCase().includes(q) ||
        r.nfNumber.toLowerCase().includes(q)
      );
    });
  }, [reports, statusFilter, personFilter, q]);

  const handleExportReportsCsv = () => {
    const header = [
      'Data',
      'Titulo',
      'Competencia',
      'Colaboradora/Escopo',
      'Plantoes',
      'Horas',
      'Diarias (R$)',
      'Metas (R$)',
      'Total NF (R$)',
      'Status NF',
      'Numero NF',
      'Observacoes',
    ];
    const rows = filteredReports.map((r) =>
      [
        r.createdAtIso,
        r.title,
        r.competencia,
        r.personName,
        String(r.shiftsCount),
        String(r.totalHours),
        r.totalDiarias.toFixed(2).replace('.', ','),
        r.totalMetas.toFixed(2).replace('.', ','),
        r.totalNotaFiscal.toFixed(2).replace('.', ','),
        NF_STATUS_META[r.nfStatus].label,
        r.nfNumber,
        r.notes,
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(';')
    );
    const csv = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'historico-relatorios-nf.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const personMap = new Map(people.map((p) => [p.id, p]));

  return (
    <section aria-label="Relatórios, diárias, metas e nota fiscal" className="space-y-8">
      {/* Top Action & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1F151A]">
            Diárias, Metas e Nota Fiscal
          </h2>
          <p className="text-xs text-[#6B5460] mt-0.5">
            Acompanhe o valor das diárias e metas atingidas por colaboradora e salve fechamentos no
            histórico para emissão da Nota Fiscal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            aria-label="Filtrar por colaboradora"
            className="px-3 py-2 text-xs text-[#1F151A] bg-white border border-[#E5D4DD] rounded-lg focus:outline-none focus:border-[#8E2955]"
          >
            <option value="ALL">Todas as colaboradoras</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onAddGoal(personFilter !== 'ALL' ? personFilter : undefined)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] hover:text-[#8E2955] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Incluir meta
          </button>

          <button
            type="button"
            onClick={() => {
              const selectedPerson =
                personFilter !== 'ALL' ? personMap.get(personFilter) : undefined;
              onSaveSnapshotReport({
                title: selectedPerson
                  ? `Fechamento NF · ${selectedPerson.fullName}`
                  : 'Fechamento Consolidado · Escala Atual',
                competencia: '24/12/2026 a 03/01/2027',
                personId: selectedPerson ? selectedPerson.id : 'ALL',
                personName: selectedPerson
                  ? selectedPerson.fullName
                  : `Equipe Completa (${personSummaries.length} colaboradoras)`,
                shiftsCount: grandTotals.shiftsCount,
                totalHours: grandTotals.totalHours,
                totalDiarias: grandTotals.totalDiarias,
                totalMetas: grandTotals.totalMetas,
                totalNotaFiscal: grandTotals.totalNf,
                nfStatus: 'aguardando_nf',
                nfNumber: '',
                notes: '',
                createdAtIso: todayIso,
              });
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" />
            Salvar fechamento no histórico
          </button>
        </div>
      </div>

      {/* Live Financial Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#ECE0E6] rounded-xl p-4">
          <div className="text-xs text-[#6B5460]">Diárias acumuladas</div>
          <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#1F151A]">
            {formatBrl(grandTotals.totalDiarias)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6B5460] font-mono tabular-nums">
            {grandTotals.shiftsCount} plantões · {formatHoursLabel(grandTotals.totalHours)}
          </div>
        </div>

        <div className="bg-white border border-[#ECE0E6] rounded-xl p-4">
          <div className="text-xs text-[#6B5460]">Metas atingidas</div>
          <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#16A34A]">
            {formatBrl(grandTotals.totalMetas)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6B5460]">
            {filteredGoals.filter((g) => g.achieved).length} de {filteredGoals.length} meta(s)
          </div>
        </div>

        <div className="bg-white border border-[#ECE0E6] rounded-xl p-4">
          <div className="text-xs text-[#6B5460]">Total para Nota Fiscal</div>
          <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#7C224A]">
            {formatBrl(grandTotals.totalNf)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6B5460]">Diárias + bônus de metas</div>
        </div>

        <div className="bg-white border border-[#ECE0E6] rounded-xl p-4">
          <div className="text-xs text-[#6B5460]">Relatórios salvos</div>
          <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#1F151A]">
            {reports.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6B5460]">
            {reports.filter((r) => r.nfStatus === 'nf_emitida' || r.nfStatus === 'paga').length} com
            NF emitida
          </div>
        </div>
      </div>

      {/* 1. Breakdown by Collaborator for NF */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#1F151A]">
            Apuração por colaboradora (Diárias + Metas para NF)
          </h3>
          <button
            type="button"
            onClick={() => onOpenNfPreview(personFilter)}
            className="no-print text-xs font-medium text-[#8E2955] hover:underline whitespace-nowrap"
          >
            Gerar espelho consolidado para NF
          </button>
        </div>

        <div className="bg-white border border-[#ECE0E6] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left min-w-[820px]">
              <thead>
                <tr className="border-b border-[#EFE4EA] bg-[#FCF8FA] text-xs font-semibold text-[#6B5460]">
                  <th className="py-3 px-4">Colaboradora</th>
                  <th className="py-3 px-4 text-right">Plantões</th>
                  <th className="py-3 px-4 text-right">Horas</th>
                  <th className="py-3 px-4 text-right">Valor Diárias</th>
                  <th className="py-3 px-4 text-right">Metas Atingidas</th>
                  <th className="py-3 px-4 text-right">Total Nota Fiscal</th>
                  <th className="py-3 px-4 text-right no-print">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EAEF]">
                {personSummaries.map((row) => (
                  <tr key={row.person.id} className="hover:bg-[#FDF9FB] transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: row.person.avatarColor }}
                        >
                          {getInitials(row.person.fullName)}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-[#1F151A]">
                            {row.person.fullName}
                          </div>
                          <div className="text-[11px] text-[#6B5460]">
                            {row.person.role || row.person.shortName}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#3A2831]">
                      {row.shiftsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#3A2831]">
                      {formatHoursLabel(row.totalHours)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#1F151A]">
                      {formatBrl(row.totalDiarias)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#16A34A]">
                      {formatBrl(row.totalMetas)}
                      {row.goalsCount > 0 && (
                        <span className="text-[#6B5460] ml-1">
                          ({row.achievedCount}/{row.goalsCount})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold text-[#7C224A]">
                      {formatBrl(row.totalNf)}
                    </td>
                    <td className="py-3 px-4 text-right no-print">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAddGoal(row.person.id)}
                          className="px-2 py-1 text-[11px] font-medium text-[#5A3D4B] hover:text-[#8E2955] hover:bg-[#FAF1F5] rounded transition-colors whitespace-nowrap"
                        >
                          + Meta
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenNfPreview(row.person.id)}
                          className="px-2 py-1 text-[11px] font-medium text-[#0B7A53] hover:bg-[#EAF6F0] rounded transition-colors whitespace-nowrap"
                        >
                          Resumo NF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveSnapshotReport({
                              title: `Fechamento NF · ${row.person.fullName}`,
                              competencia: '24/12/2026 a 03/01/2027',
                              personId: row.person.id,
                              personName: row.person.fullName,
                              shiftsCount: row.shiftsCount,
                              totalHours: row.totalHours,
                              totalDiarias: row.totalDiarias,
                              totalMetas: row.totalMetas,
                              totalNotaFiscal: row.totalNf,
                              nfStatus: 'aguardando_nf',
                              nfNumber: '',
                              notes: `${row.shiftsCount} plantões (${formatHoursLabel(row.totalHours)}) + ${row.achievedCount} meta(s) atingida(s).`,
                              createdAtIso: todayIso,
                            })
                          }
                          className="px-2 py-1 text-[11px] font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded transition-colors whitespace-nowrap"
                        >
                          Fechar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 2. Metas & Bônus Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#1F151A]">Metas e bonificações</h3>
          <button
            type="button"
            onClick={() => onAddGoal(personFilter !== 'ALL' ? personFilter : undefined)}
            className="no-print text-xs font-medium text-[#8E2955] hover:underline whitespace-nowrap"
          >
            + Nova meta
          </button>
        </div>

        {filteredGoals.length === 0 ? (
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-6 text-center">
            <p className="text-xs text-[#6B5460]">
              Nenhuma meta cadastrada para o filtro atual. Adicione metas para somar bonificações
              ao valor da Nota Fiscal.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredGoals.map((goal) => {
              const person = personMap.get(goal.personId);
              return (
                <article
                  key={goal.id}
                  className="bg-white border border-[#ECE0E6] rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1F151A] truncate">
                          {goal.title}
                        </p>
                        <p className="text-[11px] text-[#6B5460] mt-0.5 truncate">
                          {person?.fullName ?? 'Colaboradora'} · Comp. {goal.competencia}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() => onEditGoal(goal)}
                          aria-label={`Editar meta ${goal.title}`}
                          className="p-1 text-[#6B5460] hover:text-[#8E2955] rounded"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGoal(goal)}
                          aria-label={`Remover meta ${goal.title}`}
                          className="p-1 text-[#6B5460] hover:text-[#DC2626] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {goal.targetDescription && (
                      <p className="mt-2 text-xs text-[#6B5460] leading-relaxed">
                        {goal.targetDescription}
                      </p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-[#F3EAEF] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleGoalAchieved(goal)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                        goal.achieved
                          ? 'bg-[#DCFCE7] text-[#166534]'
                          : 'bg-[#F5EDF1] text-[#6B5460] hover:text-[#1F151A]'
                      }`}
                    >
                      {goal.achieved ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {goal.achieved ? 'Meta atingida' : 'Pendente'}
                    </button>

                    <span className="font-mono tabular-nums text-xs font-semibold text-[#7C224A]">
                      {formatBrl(goal.bonusValue)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Histórico de Relatórios para Nota Fiscal */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1F151A]">
              Histórico de relatórios e fechamentos NF
            </h3>
            <p className="text-xs text-[#6B5460]">
              Registros salvos de diárias e metas para acompanhamento e emissão de Nota Fiscal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="flex items-center gap-1 p-1 bg-[#F5EDF1] rounded-lg">
              {(
                [
                  ['all', 'Todos'],
                  ['aguardando_nf', 'Aguardando NF'],
                  ['nf_emitida', 'NF Emitida'],
                  ['paga', 'Pagos'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-white text-[#7C224A] shadow-sm'
                      : 'text-[#6B5460] hover:text-[#1F151A]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportReportsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar histórico CSV
            </button>
          </div>
        </div>

        {filteredReports.length === 0 ? (
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-[#1F151A]">
              Nenhum relatório salvo no histórico para esse filtro.
            </p>
            <p className="mt-1 text-xs text-[#6B5460]">
              Clique em &ldquo;Salvar fechamento no histórico&rdquo; ou &ldquo;Fechar&rdquo; em
              qualquer colaboradora para registrar um relatório de Nota Fiscal.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#ECE0E6] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left min-w-[880px]">
                <thead>
                  <tr className="border-b border-[#EFE4EA] bg-[#FCF8FA] text-xs font-semibold text-[#6B5460]">
                    <th className="py-3 px-4">Data / Competência</th>
                    <th className="py-3 px-4">Relatório / Colaboradora</th>
                    <th className="py-3 px-4 text-right">Diárias</th>
                    <th className="py-3 px-4 text-right">Metas</th>
                    <th className="py-3 px-4 text-right">Total NF</th>
                    <th className="py-3 px-4">Status / Nº NF</th>
                    <th className="py-3 px-4 text-right no-print">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EAEF]">
                  {filteredReports.map((rep) => {
                    const statusInfo = NF_STATUS_META[rep.nfStatus];
                    return (
                      <tr key={rep.id} className="hover:bg-[#FDF9FB] transition-colors align-top">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono tabular-nums text-xs font-semibold text-[#1F151A]">
                            {rep.createdAtIso}
                          </div>
                          <div className="text-[11px] text-[#6B5460] mt-0.5">
                            {rep.competencia}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="text-xs font-semibold text-[#1F151A]">{rep.title}</div>
                          <div className="text-[11px] text-[#6B5460] mt-0.5">
                            {rep.personName} · {rep.shiftsCount} plantões (
                            {formatHoursLabel(rep.totalHours)})
                          </div>
                          {rep.notes && (
                            <div className="text-[11px] text-[#8A717E] mt-1 max-w-md">
                              {rep.notes}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#3A2831] whitespace-nowrap">
                          {formatBrl(rep.totalDiarias)}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#16A34A] whitespace-nowrap">
                          {formatBrl(rep.totalMetas)}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-bold text-[#7C224A] whitespace-nowrap">
                          {formatBrl(rep.totalNotaFiscal)}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                          {rep.nfNumber && (
                            <div className="font-mono tabular-nums text-[11px] text-[#5A3D4B] mt-1">
                              {rep.nfNumber}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right no-print whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenNfPreview(rep.personId, rep)}
                              aria-label={`Abrir espelho NF de ${rep.title}`}
                              title="Ver resumo NF e encaminhar PDF"
                              className="p-1.5 text-[#6B5460] hover:text-[#0B7A53] hover:bg-[#EAF6F0] rounded"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditReport(rep)}
                              aria-label={`Editar relatório ${rep.title}`}
                              title="Editar status ou número da NF"
                              className="p-1.5 text-[#6B5460] hover:text-[#8E2955] hover:bg-[#FAF1F5] rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteReport(rep)}
                              aria-label={`Excluir relatório ${rep.title}`}
                              className="p-1.5 text-[#6B5460] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
