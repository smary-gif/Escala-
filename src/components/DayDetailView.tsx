import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  computeBreakMinutes,
  computeRecommendedBreakMinutes,
  computeShiftMinutes,
  formatBrl,
  formatDayShortHeader,
  formatMinutesAsDuration,
  formatWeekdayShort,
  getInitials,
  type Person,
  type ScheduleDay,
  type Shift,
  type Subsector,
} from '../types/schedule';

interface DayDetailViewProps {
  days: ScheduleDay[];
  selectedDayId: string;
  onSelectDay: (dayId: string) => void;
  subsectors: Subsector[];
  people: Person[];
  shifts: Shift[];
  searchQuery: string;
  onEditDay: (day: ScheduleDay) => void;
  onAddDay: () => void;
  onEditShift: (shift: Shift) => void;
  onAddShift: (dayId: string, subsectorId: string) => void;
  onDeleteShift: (shift: Shift) => void;
  onAddSubsector: () => void;
  onDownloadDayPdf?: (day: ScheduleDay) => void;
}

export function DayDetailView({
  days,
  selectedDayId,
  onSelectDay,
  subsectors,
  people,
  shifts,
  searchQuery,
  onEditDay,
  onAddDay,
  onEditShift,
  onAddShift,
  onDeleteShift,
  onAddSubsector,
  onDownloadDayPdf,
}: DayDetailViewProps) {
  const activeDay = days.find((d) => d.id === selectedDayId) ?? days[0];
  const personMap = new Map(people.map((p) => [p.id, p]));
  const q = searchQuery.trim().toLowerCase();

  if (!activeDay) {
    return (
      <div className="bg-white border border-[#ECE0E6] rounded-xl p-10 text-center">
        <p className="text-base font-medium text-[#1F151A]">Nenhum dia cadastrado.</p>
        <p className="mt-1 text-sm text-[#6B5460]">
          Crie o primeiro dia da escala para começar a alocar os plantões.
        </p>
        <button
          type="button"
          onClick={onAddDay}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap"
        >
          Adicionar dia
        </button>
      </div>
    );
  }

  const dayShifts = shifts.filter((sh) => sh.dayId === activeDay.id);
  const uniqueCollaborators = new Set(dayShifts.map((s) => s.personId)).size;
  const dayTotalPayout = dayShifts.reduce((acc, s) => acc + s.shiftValue, 0);
  const { dayNum, monthAbbr } = formatDayShortHeader(activeDay.dateIso);

  const morningPersonIds = new Set([
    'per_ana',
    'per_steh',
    'per_simone',
    'per_greicy',
    'per_michele',
    'per_andreia',
    'per_carla',
    'per_jamily',
  ]);
  const morningCount = new Set(
    dayShifts
      .filter((s) => morningPersonIds.has(s.personId) || s.startTime < '12:00')
      .map((s) => s.personId)
  ).size;
  const afternoonCount = Math.max(0, uniqueCollaborators - morningCount);

  return (
    <section aria-label="Escala detalhada por dia" className="space-y-6">
      {/* Day Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F5EDF1] rounded-lg">
          {days.map((day) => {
            const active = day.id === activeDay.id;
            const dayCount = new Set(
              shifts.filter((s) => s.dayId === day.id).map((s) => s.personId)
            ).size;
            return (
              <button
                key={day.id}
                type="button"
                onClick={() => onSelectDay(day.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#7C224A] shadow-sm'
                    : 'text-[#6B5460] hover:text-[#1F151A]'
                }`}
              >
                <span className="font-mono tabular-nums">{day.dayLabel}</span>
                <span className="ml-1.5 opacity-80">{formatWeekdayShort(day.weekday)}</span>
                {day.holidayTag && (
                  <span className="ml-1.5 text-[#8E2955] font-semibold">· {day.holidayTag}</span>
                )}
                <span className="ml-1.5 font-mono tabular-nums opacity-75">
                  ({dayCount})
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onAddDay}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] hover:text-[#8E2955] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Incluir dia
        </button>
      </div>

      {/* Day Header Card matching PDF Pages 2-9 */}
      <div className="rounded-xl bg-gradient-to-r from-[#7C224A] via-[#8E2955] to-[#A63A66] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-white text-[#7C224A] flex flex-col items-center justify-center shrink-0">
            <span className="font-mono tabular-nums text-xl font-bold leading-none">{dayNum}</span>
            <span className="text-[10px] font-semibold tracking-wider mt-0.5">{monthAbbr}</span>
          </div>
          <div>
            <p className="text-xs font-medium text-white/80">Escala de Fim de Ano</p>
            <div className="flex flex-wrap items-baseline gap-2.5 mt-0.5">
              <h2 className="text-2xl font-bold tracking-tight">{activeDay.weekday}</h2>
              {activeDay.holidayTag && (
                <span className="text-sm font-semibold text-[#FDE68A]">
                  · {activeDay.holidayTag}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-white/90 mt-1 tabular-nums">
              Funcionamento das {activeDay.openTime} às {activeDay.closeTime} ·{' '}
              <span className="font-semibold">
                {uniqueCollaborators} {uniqueCollaborators === 1 ? 'menina' : 'meninas'}
              </span>{' '}
              (Manhã: {morningCount} · Tarde: {afternoonCount}) · {formatBrl(dayTotalPayout)}
              {activeDay.notes ? ` · ${activeDay.notes}` : ''}
            </p>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
          {onDownloadDayPdf && (
            <button
              type="button"
              onClick={() => onDownloadDayPdf(activeDay)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white text-[#7C224A] hover:bg-[#FAF1F5] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar PDF do dia
            </button>
          )}
          <button
            type="button"
            onClick={() => onEditDay(activeDay)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white/15 hover:bg-white/25 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
            Editar dia e horário
          </button>
        </div>
      </div>

      {/* Subsector Sections */}
      {subsectors.length === 0 ? (
        <div className="bg-white border border-[#ECE0E6] rounded-xl p-8 text-center">
          <p className="text-sm text-[#6B5460]">Nenhum subsetor cadastrado.</p>
          <button
            type="button"
            onClick={onAddSubsector}
            className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] rounded-lg"
          >
            Criar subsetor
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {subsectors.map((sub) => {
            const subShifts = dayShifts
              .filter((sh) => sh.subsectorId === sub.id)
              .filter((sh) => {
                if (!q) return true;
                const person = personMap.get(sh.personId);
                return (
                  sub.name.toLowerCase().includes(q) ||
                  person?.fullName.toLowerCase().includes(q) ||
                  person?.shortName.toLowerCase().includes(q)
                );
              })
              .sort((a, b) => a.startTime.localeCompare(b.startTime));

            if (q && subShifts.length === 0 && !sub.name.toLowerCase().includes(q)) {
              return null;
            }

            return (
              <div key={sub.id} className="space-y-3">
                <div className="flex items-center justify-between gap-4 border-b border-[#ECE0E6] pb-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: sub.color }}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-[#1F151A] truncate">{sub.name}</h3>
                    <span className="font-mono tabular-nums text-xs text-[#6B5460] shrink-0">
                      {subShifts.length} {subShifts.length === 1 ? 'plantão' : 'plantões'}
                    </span>
                    {sub.shiftPolicy === 'morning_only' && (
                      <span className="text-xs text-[#8A717E] hidden sm:inline">
                        · Turno da manhã
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onAddShift(activeDay.id, sub.id)}
                    className="no-print inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#8E2955] hover:bg-[#F7ECF1] rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar pessoa
                  </button>
                </div>

                {subShifts.length === 0 ? (
                  <div className="border border-dashed border-[#E2CED8] rounded-xl p-4 flex items-center justify-between gap-4 bg-white/60">
                    <span className="text-xs text-[#6B5460]">
                      Nenhuma colaboradora escalada neste subsetor para {activeDay.dayLabel}.
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddShift(activeDay.id, sub.id)}
                      className="no-print text-xs font-medium text-[#8E2955] hover:underline whitespace-nowrap"
                    >
                      + Escalar agora
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {subShifts.map((shift) => {
                      const person = personMap.get(shift.personId);
                      const totalMinutes = computeShiftMinutes(shift.startTime, shift.endTime);
                      const actualBreakMin =
                        shift.breakStart && shift.breakEnd
                          ? computeBreakMinutes(shift.breakStart, shift.breakEnd)
                          : shift.breakMinutes || 0;
                      const recommendedBreakMin = computeRecommendedBreakMinutes(
                        shift.startTime,
                        shift.endTime
                      );
                      const effectiveBreakMin =
                        actualBreakMin > 0 ? actualBreakMin : recommendedBreakMin;
                      const isMorning =
                        morningPersonIds.has(shift.personId) || shift.startTime < '12:00';

                      return (
                        <article
                          key={shift.id}
                          className="bg-white border border-[#ECE0E6] rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[#D5B5C4] transition-colors"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div
                                  className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: person?.avatarColor ?? '#9E3163' }}
                                >
                                  {getInitials(person?.fullName ?? '?')}
                                </div>
                                <div className="min-w-0">
                                  <h4 className="text-sm font-semibold text-[#1F151A] truncate">
                                    {person?.fullName ?? 'Colaboradora removida'}
                                  </h4>
                                  <p className="text-[11px] font-medium text-[#6B5460]">
                                    <span className={isMorning ? 'text-[#7C224A] font-semibold' : 'text-[#4C3A70] font-semibold'}>
                                      {isMorning ? 'Manhã' : 'Tarde'}
                                    </span>
                                    {shift.isSplitShift && (
                                      <span className="ml-1.5 text-[#9A6B13] font-semibold">
                                        · Turno dividido
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <div className="no-print flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onEditShift(shift)}
                                  aria-label={`Editar plantão de ${person?.fullName ?? ''}`}
                                  className="p-1.5 rounded-md text-[#6B5460] hover:text-[#8E2955] hover:bg-[#FAF1F5] transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteShift(shift)}
                                  aria-label={`Remover plantão de ${person?.fullName ?? ''}`}
                                  className="p-1.5 rounded-md text-[#6B5460] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-3 flex items-baseline justify-between gap-2 bg-[#FAF5F7] rounded-lg px-3 py-2">
                              <span className="font-mono tabular-nums text-sm font-semibold text-[#7C224A]">
                                {shift.startTime} – {shift.endTime}
                              </span>
                              <span className="font-mono tabular-nums text-xs text-[#6B5460]">
                                {formatMinutesAsDuration(totalMinutes)}
                              </span>
                            </div>

                            <div className="mt-2.5 space-y-1 text-xs text-[#6B5460]">
                              <div className="flex items-center justify-between gap-2">
                                <span>Pausa</span>
                                <span className="font-mono tabular-nums text-[#0B7A53] font-medium">
                                  {shift.breakStart && shift.breakEnd
                                    ? `${shift.breakStart} às ${shift.breakEnd} · ${actualBreakMin} min`
                                    : recommendedBreakMin > 0
                                      ? `Recomendada: ${recommendedBreakMin} min`
                                      : 'Sem pausa obrigatória'}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span>Tempo líquido</span>
                                <span className="font-mono tabular-nums text-[#3A2831]">
                                  {formatMinutesAsDuration(totalMinutes - effectiveBreakMin)}
                                </span>
                              </div>
                              {shift.isSplitShift && shift.splitNote && (
                                <div className="flex items-center justify-between gap-2">
                                  <span>
                                    {shift.splitDirection === 'before' ? 'Antes' : 'Depois'}
                                  </span>
                                  <span className="font-medium text-[#3A2831] truncate">
                                    {shift.splitNote}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-[#F3EAEF] flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#6B5460]">Valor do plantão</span>
                            <span className="font-mono tabular-nums font-semibold text-[#7C224A]">
                              {formatBrl(shift.shiftValue)}
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
