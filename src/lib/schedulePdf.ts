import { jsPDF } from 'jspdf';
import {
  computeBreakMinutes,
  computeRecommendedBreakMinutes,
  computeShiftMinutes,
  formatBrl,
  formatMinutesAsDuration,
  formatWeekdayShort,
  type Person,
  type ScheduleDay,
  type ScheduleMeta,
  type ScheduleWorkspace,
  type Shift,
  type Subsector,
} from '../types/schedule';

const MORNING_ORDER_IDS = new Set([
  'per_ana',
  'per_steh',
  'per_simone',
  'per_greicy',
  'per_michele',
  'per_andreia',
  'per_carla',
  'per_jamily',
]);

function sanitizePdfText(text: string): string {
  return text.replace(/[\u2013\u2014]/g, '-').replace(/\u2192/g, '->');
}

function sanitizeFilename(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${clean || 'Escala'}.pdf`;
}

function hexToRgb(hex: string): [number, number, number] {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!match) return [124, 34, 74];
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

function getBreakDisplay(shift: Shift): {
  windowText: string;
  minutes: number;
  netText: string;
  totalText: string;
} {
  const totalMin = computeShiftMinutes(shift.startTime, shift.endTime);
  const actualBreak =
    shift.breakStart && shift.breakEnd
      ? computeBreakMinutes(shift.breakStart, shift.breakEnd)
      : shift.breakMinutes || 0;
  const recommended = computeRecommendedBreakMinutes(shift.startTime, shift.endTime);
  const usedBreak = actualBreak > 0 ? actualBreak : recommended;
  const windowText =
    shift.breakStart && shift.breakEnd
      ? `${shift.breakStart}-${shift.breakEnd} (${actualBreak} min)`
      : recommended > 0
        ? `Pausa rec.: ${recommended} min`
        : 'Sem pausa';

  return {
    windowText,
    minutes: usedBreak,
    netText: formatMinutesAsDuration(totalMin - usedBreak),
    totalText: formatMinutesAsDuration(totalMin),
  };
}

function isMorningShift(shift: Shift): boolean {
  if (MORNING_ORDER_IDS.has(shift.personId)) return true;
  return shift.startTime < '12:00';
}

function renderDayPage(
  doc: jsPDF,
  day: ScheduleDay,
  subsectors: Subsector[],
  people: Person[],
  shifts: Shift[],
  meta: ScheduleMeta
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  const personMap = new Map(people.map((p) => [p.id, p]));
  const dayShifts = shifts.filter((s) => s.dayId === day.id);
  const uniquePeople = new Set(dayShifts.map((s) => s.personId)).size;
  const dayTotal = dayShifts.reduce((acc, s) => acc + s.shiftValue, 0);

  // Header band
  const drawHeader = (continued = false) => {
    doc.setFillColor(124, 34, 74);
    doc.rect(0, 0, pageWidth, 24, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    const titleSuffix = day.holidayTag ? ` - ${day.holidayTag}` : '';
    const contSuffix = continued ? ' (cont.)' : '';
    doc.text(
      sanitizePdfText(`${day.dayLabel} (${day.weekday})${titleSuffix}${contSuffix}`),
      marginX,
      10.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      sanitizePdfText(
        `${meta.brandName} · ${meta.title} · Funcionamento ${day.openTime}-${day.closeTime} · ${uniquePeople} colaboradoras · ${formatBrl(dayTotal)}`
      ),
      marginX,
      17.5
    );
  };

  drawHeader(false);

  let y = 30;
  if (day.notes) {
    doc.setFillColor(250, 243, 246);
    doc.rect(marginX, y - 4, contentWidth, 7.5, 'F');
    doc.setTextColor(90, 61, 75);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(sanitizePdfText(day.notes), marginX + 3, y + 0.8);
    y += 9;
  }

  // Table column X positions (portrait A4 width = 210mm, content = 186mm)
  const colName = marginX + 2;
  const colPeriod = marginX + 68;
  const colHours = marginX + 86;
  const colDur = marginX + 112;
  const colBreak = marginX + 128;
  const colNet = marginX + 162;
  const colVal = marginX + contentWidth - 2;

  const drawTableHeader = () => {
    doc.setFillColor(245, 237, 241);
    doc.rect(marginX, y, contentWidth, 6.5, 'F');
    doc.setTextColor(90, 61, 75);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text('COLABORADORA', colName, y + 4.4);
    doc.text('TURNO', colPeriod, y + 4.4);
    doc.text('HORARIO', colHours, y + 4.4);
    doc.text('TOTAL', colDur, y + 4.4);
    doc.text('PAUSA (MIN)', colBreak, y + 4.4);
    doc.text('LIQUIDO', colNet, y + 4.4);
    doc.text('VALOR', colVal, y + 4.4, { align: 'right' });
    y += 6.5;
  };

  for (const sub of subsectors) {
    const subShifts = dayShifts
      .filter((s) => s.subsectorId === sub.id)
      .sort((a, b) => {
        const tDiff = a.startTime.localeCompare(b.startTime);
        if (tDiff !== 0) return tDiff;
        const pA = personMap.get(a.personId)?.fullName ?? '';
        const pB = personMap.get(b.personId)?.fullName ?? '';
        return pA.localeCompare(pB, 'pt-BR');
      });

    if (subShifts.length === 0) continue;

    // Ensure subsector header + table header + at least 1 row fit
    if (y + 22 > pageHeight - 14) {
      doc.addPage('a4', 'portrait');
      drawHeader(true);
      y = 30;
    }

    const [r, g, b] = hexToRgb(sub.color);
    doc.setFillColor(r, g, b);
    doc.rect(marginX, y, 2.2, 6, 'F');

    doc.setTextColor(31, 21, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(sanitizePdfText(sub.name), marginX + 4.5, y + 4.4);

    doc.setTextColor(107, 84, 96);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(
      `${subShifts.length} ${subShifts.length === 1 ? 'plantao' : 'plantoes'}`,
      marginX + contentWidth - 2,
      y + 4.4,
      { align: 'right' }
    );
    y += 7.5;

    drawTableHeader();

    subShifts.forEach((shift, idx) => {
      if (y + 7 > pageHeight - 14) {
        doc.addPage('a4', 'portrait');
        drawHeader(true);
        y = 30;
        drawTableHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(252, 248, 250);
        doc.rect(marginX, y, contentWidth, 6.8, 'F');
      }

      const person = personMap.get(shift.personId);
      const breakInfo = getBreakDisplay(shift);
      const periodLabel = isMorningShift(shift) ? 'Manha' : 'Tarde';

      doc.setDrawColor(239, 228, 234);
      doc.setLineWidth(0.2);
      doc.line(marginX, y + 6.8, marginX + contentWidth, y + 6.8);

      doc.setTextColor(31, 21, 26);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const displayName = person?.fullName ?? 'Colaboradora';
      const clippedName =
        displayName.length > 36 ? `${displayName.slice(0, 35)}…` : displayName;
      doc.text(sanitizePdfText(clippedName), colName, y + 4.6);

      doc.setTextColor(
        periodLabel === 'Manha' ? 124 : 74,
        periodLabel === 'Manha' ? 34 : 58,
        periodLabel === 'Manha' ? 74 : 112
      );
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.text(periodLabel, colPeriod, y + 4.6);

      doc.setTextColor(58, 40, 49);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.text(`${shift.startTime}-${shift.endTime}`, colHours, y + 4.6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(breakInfo.totalText, colDur, y + 4.6);

      doc.setTextColor(30, 86, 65);
      doc.text(sanitizePdfText(breakInfo.windowText), colBreak, y + 4.6);

      doc.setTextColor(58, 40, 49);
      doc.text(breakInfo.netText, colNet, y + 4.6);

      doc.setFont('helvetica', 'bold');
      doc.text(formatBrl(shift.shiftValue), colVal, y + 4.6, { align: 'right' });

      y += 6.8;
    });

    y += 4;
  }

  // Footer
  doc.setTextColor(120, 100, 110);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(
    'Regra de pausa: 4h a 6h = 15 min (31/12) · 6h a 8h = 30 min (24/12) · acima de 8h = 60 min (25/12 e 01/01).',
    marginX,
    pageHeight - 6
  );
}

function renderOverviewPage(doc: jsPDF, workspace: ScheduleWorkspace) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const days = [...workspace.days].sort(
    (a, b) => a.order - b.order || a.dateIso.localeCompare(b.dateIso)
  );
  const subsectors = [...workspace.subsectors].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR')
  );
  const personMap = new Map(workspace.people.map((p) => [p.id, p]));

  doc.setFillColor(124, 34, 74);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(sanitizePdfText(`${workspace.meta.brandName} - ${workspace.meta.title}`), marginX, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(sanitizePdfText(workspace.meta.subtitle), marginX, 18);

  if (days.length === 0 || subsectors.length === 0) return;

  const firstColWidth = 44;
  const dayColWidth = (contentWidth - firstColWidth) / days.length;
  let y = 30;

  // Table Header
  doc.setFillColor(245, 237, 241);
  doc.rect(marginX, y, contentWidth, 12, 'F');
  doc.setDrawColor(218, 198, 208);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, contentWidth, 12);

  doc.setTextColor(90, 61, 75);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('SUBSETOR', marginX + 2.5, y + 7);

  days.forEach((day, idx) => {
    const cx = marginX + firstColWidth + idx * dayColWidth + dayColWidth / 2;
    doc.setDrawColor(230, 215, 222);
    doc.line(marginX + firstColWidth + idx * dayColWidth, y, marginX + firstColWidth + idx * dayColWidth, y + 12);
    doc.setTextColor(31, 21, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(day.dayLabel, cx, y + 4.8, { align: 'center' });
    doc.setTextColor(107, 84, 96);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const tag = day.holidayTag ? `${formatWeekdayShort(day.weekday)} · ${day.holidayTag}` : formatWeekdayShort(day.weekday);
    doc.text(sanitizePdfText(tag), cx, y + 8.3, { align: 'center' });
    doc.setTextColor(124, 34, 74);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(`${day.openTime}-${day.closeTime}`, cx, y + 11.1, { align: 'center' });
  });

  y += 12;

  for (const sub of subsectors) {
    const cellLists = days.map((day) =>
      workspace.shifts
        .filter((s) => s.dayId === day.id && s.subsectorId === sub.id)
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((s) => personMap.get(s.personId)?.shortName ?? '?')
    );
    const maxItems = Math.max(1, ...cellLists.map((list) => list.length));
    const rowHeight = Math.max(12, maxItems * 3.8 + 4);

    if (y + rowHeight > pageHeight - 24) break;

    doc.setDrawColor(235, 222, 229);
    doc.rect(marginX, y, contentWidth, rowHeight);

    const [r, g, b] = hexToRgb(sub.color);
    doc.setFillColor(r, g, b);
    doc.rect(marginX, y, 2, rowHeight, 'F');

    doc.setTextColor(31, 21, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const wrappedName = doc.splitTextToSize(sanitizePdfText(sub.name), firstColWidth - 5);
    doc.text(wrappedName, marginX + 3.5, y + 5.2);

    days.forEach((day, idx) => {
      const colX = marginX + firstColWidth + idx * dayColWidth;
      doc.setDrawColor(240, 228, 234);
      doc.line(colX, y, colX, y + rowHeight);

      const names = cellLists[idx];
      doc.setTextColor(58, 40, 49);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      if (names.length === 0) {
        doc.setTextColor(170, 150, 160);
        doc.text('-', colX + dayColWidth / 2, y + rowHeight / 2 + 1, { align: 'center' });
      } else {
        names.forEach((name, nIdx) => {
          doc.text(
            sanitizePdfText(name),
            colX + dayColWidth / 2,
            y + 4.4 + nIdx * 3.8,
            { align: 'center' }
          );
        });
      }
    });

    y += rowHeight;
  }

  // Totals row
  doc.setFillColor(250, 245, 247);
  doc.rect(marginX, y, contentWidth, 9, 'F');
  doc.setDrawColor(220, 200, 210);
  doc.rect(marginX, y, contentWidth, 9);
  doc.setTextColor(90, 61, 75);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('TOTAL NO DIA', marginX + 3, y + 5.8);

  days.forEach((day, idx) => {
    const colX = marginX + firstColWidth + idx * dayColWidth;
    const count = new Set(
      workspace.shifts.filter((s) => s.dayId === day.id).map((s) => s.personId)
    ).size;
    doc.setTextColor(124, 34, 74);
    doc.text(`${count} meninas`, colX + dayColWidth / 2, y + 5.8, { align: 'center' });
  });

  doc.setTextColor(110, 90, 100);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(
    'As paginas seguintes detalham cada dia com horarios de entrada, saida, pausa em minutos e valor do plantao.',
    marginX,
    pageHeight - 8
  );
}

export function downloadSchedulePdf(workspace: ScheduleWorkspace): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  renderOverviewPage(doc, workspace);

  const days = [...workspace.days].sort(
    (a, b) => a.order - b.order || a.dateIso.localeCompare(b.dateIso)
  );
  const subsectors = [...workspace.subsectors].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR')
  );

  for (const day of days) {
    doc.addPage('a4', 'portrait');
    renderDayPage(doc, day, subsectors, workspace.people, workspace.shifts, workspace.meta);
  }

  const filename = sanitizeFilename(`${workspace.meta.brandName}_${workspace.meta.title}`);
  doc.save(filename);
  return filename;
}

export function downloadDayPdf(
  day: ScheduleDay,
  subsectors: Subsector[],
  people: Person[],
  shifts: Shift[],
  meta: ScheduleMeta
): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const sortedSubs = [...subsectors].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR')
  );
  renderDayPage(doc, day, sortedSubs, people, shifts, meta);

  const filename = sanitizeFilename(`Escala_${day.dayLabel}_${meta.brandName}`);
  doc.save(filename);
  return filename;
}
