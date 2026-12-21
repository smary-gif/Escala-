import { Pencil, Plus } from 'lucide-react';
import {
  formatBrl,
  formatWeekdayShort,
  type Person,
  type ScheduleDay,
  type Shift,
  type Subsector,
} from '../types/schedule';

interface OverviewMatrixProps {
  days: ScheduleDay[];
  subsectors: Subsector[];
  people: Person[];
  shifts: Shift[];
  searchQuery: string;
  onEditShift: (shift: Shift) => void;
  onAddShift: (dayId: string, subsectorId: string) => void;
  onEditDay: (day: ScheduleDay) => void;
  onSelectDayView: (dayId: string) => void;
  onAddDay: () => void;
  onEditSubsector: (subsector: Subsector) => void;
  onAddSubsector: () => void;
}

export function OverviewMatrix({
  days,
  subsectors,
  people,
  shifts,
  searchQuery,
  onEditShift,
  onAddShift,
  onEditDay,
  onSelectDayView,
  onAddDay,
  onEditSubsector,
  onAddSubsector,
}: OverviewMatrixProps) {
  const personMap = new Map(people.map((p) => [p.id, p]));
  const q = searchQuery.trim().toLowerCase();

  const filteredSubsectors = q
    ? subsectors.filter((sub) => {
        if (sub.name.toLowerCase().includes(q)) return true;
        return shifts.some((sh) => {
          if (sh.subsectorId !== sub.id) return false;
          const p = personMap.get(sh.personId);
          return (
            p?.fullName.toLowerCase().includes(q) || p?.shortName.toLowerCase().includes(q)
          );
        });
      })
    : subsectors;

  if (days.length === 0 || subsectors.length === 0) {
    return (
      <div className="bg-white border border-[#ECE0E6] rounded-xl p-10 text-center">
        <p className="text-base font-medium text-[#1F151A]">
          {days.length === 0
            ? 'Nenhum dia cadastrado na escala ainda.'
            : 'Nenhum subsetor cadastrado na escala ainda.'}
        </p>
        <p className="mt-1 text-sm text-[#6B5460]">
          Adicione dias de funcionamento e subsetores para montar a grade de plantões.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          {days.length === 0 && (
            <button
              type="button"
              onClick={onAddDay}
              className="px-4 py-2 text-sm font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap"
            >
              Adicionar primeiro dia
            </button>
          )}
          {subsectors.length === 0 && (
            <button
              type="button"
              onClick={onAddSubsector}
              className="px-4 py-2 text-sm font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap"
            >
              Adicionar primeiro subsetor
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Visão geral por subsetor" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1F151A]">Visão geral por subsetor</h2>
          <p className="text-xs text-[#6B5460] mt-0.5">
            Clique em um nome para editar o plantão ou use + em qualquer célula para incluir uma
            pessoa.
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={onAddSubsector}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] hover:text-[#8E2955] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Incluir subsetor
          </button>
          <button
            type="button"
            onClick={onAddDay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] hover:text-[#8E2955] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Incluir dia
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#ECE0E6] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left min-w-[920px]">
            <thead>
              <tr className="border-b border-[#EFE4EA] bg-[#FCF8FA]">
                <th className="py-3.5 px-4 text-xs font-semibold text-[#6B5460] w-[230px] sticky left-0 bg-[#FCF8FA] z-10 border-r border-[#F3EAEF]">
                  Subsetor
                </th>
                {days.map((day) => {
                  const dayCount = new Set(
                    shifts.filter((s) => s.dayId === day.id).map((s) => s.personId)
                  ).size;
                  return (
                    <th
                      key={day.id}
                      className="py-3 px-2.5 text-center align-top min-w-[104px] group relative"
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onSelectDayView(day.id)}
                          className="font-mono tabular-nums text-sm font-semibold text-[#1F151A] hover:text-[#8E2955] transition-colors whitespace-nowrap"
                          title="Abrir escala detalhada do dia"
                        >
                          {day.dayLabel}
                        </button>
                        <span className="text-[11px] text-[#6B5460] whitespace-nowrap">
                          {formatWeekdayShort(day.weekday)}
                        </span>
                        {day.holidayTag && (
                          <span className="text-[11px] font-semibold text-[#8E2955] whitespace-nowrap">
                            {day.holidayTag}
                          </span>
                        )}
                        <span className="font-mono tabular-nums text-[11px] font-medium text-[#7C224A] mt-0.5 whitespace-nowrap">
                          {dayCount} {dayCount === 1 ? 'menina' : 'meninas'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEditDay(day)}
                        aria-label={`Editar dia ${day.dayLabel}`}
                        className="no-print absolute top-2 right-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[#8E2955] hover:bg-[#F7ECF1] transition-opacity"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3EAEF]">
              {filteredSubsectors.map((sub) => (
                <tr key={sub.id} className="hover:bg-[#FDF9FB] transition-colors">
                  <td className="py-3.5 px-4 sticky left-0 bg-white z-10 border-r border-[#F3EAEF] group">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-[3px] mt-1 shrink-0"
                          style={{ backgroundColor: sub.color }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1F151A] leading-snug">
                            {sub.name}
                          </div>
                          {sub.shiftPolicy === 'morning_only' && (
                            <div className="text-[11px] text-[#8A717E] mt-0.5">
                              Turno da manhã
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEditSubsector(sub)}
                        aria-label={`Editar subsetor ${sub.name}`}
                        className="no-print opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[#8E2955] hover:bg-[#F7ECF1] shrink-0 transition-opacity"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  </td>

                  {days.map((day) => {
                    const cellShifts = shifts
                      .filter((sh) => sh.dayId === day.id && sh.subsectorId === sub.id)
                      .sort((a, b) => a.startTime.localeCompare(b.startTime));

                    return (
                      <td
                        key={`${sub.id}_${day.id}`}
                        className="py-2.5 px-2 text-center align-middle group relative border-l border-[#FAF3F6]"
                      >
                        <div className="flex flex-col items-center gap-1 min-h-[38px] justify-center">
                          {cellShifts.map((shift) => {
                            const person = personMap.get(shift.personId);
                            const name = person ? person.shortName : 'Sem pessoa';
                            const isMatch =
                              q.length > 0 &&
                              (person?.fullName.toLowerCase().includes(q) ||
                                person?.shortName.toLowerCase().includes(q));

                            return (
                              <button
                                key={shift.id}
                                type="button"
                                onClick={() => onEditShift(shift)}
                                title={`${person?.fullName ?? name} · ${shift.startTime}–${shift.endTime}${shift.breakStart && shift.breakEnd ? ` · Pausa ${shift.breakStart}–${shift.breakEnd} (${shift.breakMinutes} min)` : ''}${shift.isSplitShift ? ' (Turno dividido)' : ''}`}
                                className={`px-1.5 py-0.5 rounded text-xs leading-tight transition-colors max-w-full truncate ${
                                  isMatch
                                    ? 'bg-[#8E2955] text-white font-medium'
                                    : 'text-[#3A2831] hover:bg-[#F5E8EE] hover:text-[#7C224A]'
                                }`}
                              >
                                {name}
                                {shift.isSplitShift ? '*' : ''}
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => onAddShift(day.id, sub.id)}
                            aria-label={`Adicionar plantão em ${sub.name} no dia ${day.dayLabel}`}
                            className={`no-print inline-flex items-center justify-center w-6 h-5 rounded text-[#8E2955] hover:bg-[#F3E3EB] transition-opacity ${
                              cellShifts.length === 0
                                ? 'opacity-45 group-hover:opacity-100'
                                : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}

              {/* Funcionamento row */}
              <tr className="bg-[#FAF5F7] border-t border-[#E8D9E1]">
                <td className="py-3 px-4 text-xs font-semibold text-[#5A3D4B] sticky left-0 bg-[#FAF5F7] z-10 border-r border-[#EFE4EA]">
                  Funcionamento
                </td>
                {days.map((day) => (
                  <td
                    key={`hours_${day.id}`}
                    className="py-3 px-2 text-center border-l border-[#EFE4EA]"
                  >
                    <button
                      type="button"
                      onClick={() => onEditDay(day)}
                      className="font-mono tabular-nums text-[11px] font-semibold text-[#7C224A] hover:underline whitespace-nowrap"
                      title="Editar horário de funcionamento"
                    >
                      {day.openTime}–{day.closeTime}
                    </button>
                  </td>
                ))}
              </tr>

              {/* Total de meninas no dia */}
              <tr className="bg-[#FAF5F7]">
                <td className="py-2.5 px-4 text-xs font-semibold text-[#5A3D4B] sticky left-0 bg-[#FAF5F7] z-10 border-r border-[#EFE4EA]">
                  Total de meninas no dia
                </td>
                {days.map((day) => {
                  const uniquePeople = new Set(
                    shifts.filter((s) => s.dayId === day.id).map((s) => s.personId)
                  );
                  return (
                    <td
                      key={`count_${day.id}`}
                      className="py-2.5 px-2 text-center font-mono tabular-nums text-xs font-bold text-[#7C224A] border-l border-[#EFE4EA]"
                    >
                      {uniquePeople.size} {uniquePeople.size === 1 ? 'menina' : 'meninas'}
                    </td>
                  );
                })}
              </tr>

              {/* Valor total por dia */}
              <tr className="bg-[#FAF5F7]">
                <td className="py-2.5 px-4 text-xs font-medium text-[#6B5460] sticky left-0 bg-[#FAF5F7] z-10 border-r border-[#EFE4EA]">
                  Total em plantões
                </td>
                {days.map((day) => {
                  const totalDayValue = shifts
                    .filter((s) => s.dayId === day.id)
                    .reduce((acc, cur) => acc + cur.shiftValue, 0);
                  return (
                    <td
                      key={`val_${day.id}`}
                      className="py-2.5 px-2 text-center font-mono tabular-nums text-[11px] text-[#6B5460] border-l border-[#EFE4EA] whitespace-nowrap"
                    >
                      {formatBrl(totalDayValue)}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-[#6B5460] leading-relaxed">
        Regra de pausa: 4h a 6h = 15 min (31/12) · 6h a 8h = 30 min (24/12 · 6h líquido) · acima de
        8h = 60 min (25/12 e 01/01) · <span className="font-semibold">*</span> = turno dividido
        entre dois subsetores · Clique em qualquer data para ver horários e pausas detalhados.
      </p>
    </section>
  );
}
