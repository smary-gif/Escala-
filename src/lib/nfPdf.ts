import { jsPDF } from 'jspdf';
import {
  buildEscalaFacilLink,
  buildWhatsappUrl,
  computeShiftHours,
  formatBrl,
  type ClosingReport,
  type Goal,
  type Person,
  type ScheduleDay,
  type Shift,
} from '../types/schedule';

export interface NfRow {
  label: string;
  value: number;
}

export interface NfBreakdown {
  collaboratorName: string;
  periodLabel: string;
  displayRows: NfRow[];
  totalHours: number;
  shiftsCount: number;
  totalDiarias: number;
  totalMetas: number;
  totalNf: number;
  escalaFacilUrl: string;
  whatsappMessage: string;
  whatsappUrl: string;
  filename: string;
}

function getMondayIso(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function formatIsoToDdMm(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function formatIsoToFullBr(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function sanitizePdfFilename(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${clean || 'Resumo_NF'}.pdf`;
}

export function computeWeeklyNfBreakdown({
  personId,
  report,
  brandName,
  people,
  days,
  shifts,
  goals,
}: {
  personId: string | 'ALL';
  report?: ClosingReport;
  brandName: string;
  people: Person[];
  days: ScheduleDay[];
  shifts: Shift[];
  goals: Goal[];
}): NfBreakdown {
  const dayMap = new Map(days.map((d) => [d.id, d]));
  const person = personId !== 'ALL' ? people.find((p) => p.id === personId) : undefined;

  const scopedShifts = (
    personId === 'ALL' ? shifts : shifts.filter((s) => s.personId === personId)
  ).sort((a, b) => {
    const dA = dayMap.get(a.dayId)?.order ?? 0;
    const dB = dayMap.get(b.dayId)?.order ?? 0;
    return dA - dB || a.startTime.localeCompare(b.startTime);
  });

  const scopedGoals = (
    personId === 'ALL' ? goals : goals.filter((g) => g.personId === personId)
  ).filter((g) => g.achieved);

  const totalHours = scopedShifts.reduce(
    (acc, s) => acc + computeShiftHours(s.startTime, s.endTime),
    0
  );
  const rawShiftSum = scopedShifts.reduce((acc, s) => acc + s.shiftValue, 0);
  const totalDiarias = report ? report.totalDiarias : rawShiftSum;
  const totalMetas = report
    ? report.totalMetas
    : scopedGoals.reduce((acc, g) => acc + g.bonusValue, 0);
  const totalNf = report ? report.totalNotaFiscal : totalDiarias + totalMetas;

  const weeklyBuckets = new Map<
    string,
    { weekKey: string; minIso: string; maxIso: string; value: number }
  >();
  for (const sh of scopedShifts) {
    const d = dayMap.get(sh.dayId);
    if (!d?.dateIso) continue;
    const wk = getMondayIso(d.dateIso);
    const prev = weeklyBuckets.get(wk);
    if (!prev) {
      weeklyBuckets.set(wk, {
        weekKey: wk,
        minIso: d.dateIso,
        maxIso: d.dateIso,
        value: sh.shiftValue,
      });
    } else {
      prev.minIso = d.dateIso < prev.minIso ? d.dateIso : prev.minIso;
      prev.maxIso = d.dateIso > prev.maxIso ? d.dateIso : prev.maxIso;
      prev.value += sh.shiftValue;
    }
  }

  const weeklyRows = Array.from(weeklyBuckets.values())
    .sort((a, b) => a.weekKey.localeCompare(b.weekKey))
    .map((bucket) => ({
      label:
        bucket.minIso === bucket.maxIso
          ? formatIsoToDdMm(bucket.minIso)
          : `${formatIsoToDdMm(bucket.minIso)} a ${formatIsoToDdMm(bucket.maxIso)}`,
      value: bucket.value,
    }));

  const sortedDaysByDate = [...days].sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  const defaultPeriod =
    sortedDaysByDate.length > 0
      ? `${formatIsoToDdMm(sortedDaysByDate[0].dateIso)} a ${formatIsoToFullBr(
          sortedDaysByDate[sortedDaysByDate.length - 1].dateIso
        )}`
      : '24/12/2026 a 03/01/2027';
  const periodLabel = report?.competencia || defaultPeriod;

  const displayRows: NfRow[] = [];
  if (weeklyRows.length > 0 && Math.abs(rawShiftSum - totalDiarias) < 0.01) {
    displayRows.push(...weeklyRows);
  } else {
    displayRows.push({ label: 'Diárias do período', value: totalDiarias });
  }
  if (totalMetas > 0) {
    displayRows.push({ label: 'Metas atingidas', value: totalMetas });
  }

  const collaboratorName = person
    ? person.fullName
    : report?.personName || `Consolidado (${people.length} colaboradoras)`;
  const escalaFacilUrl = buildEscalaFacilLink();

  const whatsappMessage = [
    `*Resumo para emissão de NF — ${brandName}*`,
    `Período: ${periodLabel}`,
    `Colaboradora: ${collaboratorName}`,
    '',
    ...displayRows.map((r) => `• ${r.label}: ${formatBrl(r.value)}`),
    '',
    `*VALOR A EMITIR NA NOTA FISCAL: ${formatBrl(totalNf)}*`,
    '',
    `Escala Fácil (consulta e trocas): ${escalaFacilUrl}`,
    'Segue o resumo em PDF em anexo. Confira os valores antes de emitir a nota.',
  ].join('\n');

  return {
    collaboratorName,
    periodLabel,
    displayRows,
    totalHours,
    shiftsCount: scopedShifts.length,
    totalDiarias,
    totalMetas,
    totalNf,
    escalaFacilUrl,
    whatsappMessage,
    whatsappUrl: buildWhatsappUrl(person?.whatsapp, whatsappMessage),
    filename: sanitizePdfFilename(collaboratorName),
  };
}

export function buildNfPdfDocument(breakdown: NfBreakdown): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;

  // Emerald header block matching Stephanye_Mary_Noronha PDF
  doc.setFillColor(11, 122, 83);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('Resumo para emissão de NF', marginX, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Período: ${breakdown.periodLabel}`, marginX, 24);

  // Collaborator block
  let y = 50;
  doc.setTextColor(90, 107, 99);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('COLABORADORA', marginX, y);

  y += 8;
  doc.setTextColor(20, 43, 34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(breakdown.collaboratorName, marginX, y);

  // Table header
  y += 16;
  doc.setTextColor(76, 94, 86);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('SEMANA', marginX, y);
  doc.text('VALOR', pageWidth - marginX, y, { align: 'right' });

  y += 3;
  doc.setDrawColor(11, 122, 83);
  doc.setLineWidth(0.7);
  doc.line(marginX, y, pageWidth - marginX, y);

  // Rows
  y += 2;
  const rowHeight = 12.5;
  breakdown.displayRows.forEach((row, index) => {
    if (index % 2 === 0) {
      doc.setFillColor(244, 250, 247);
      doc.rect(marginX, y, contentWidth, rowHeight, 'F');
    }
    doc.setDrawColor(230, 239, 234);
    doc.setLineWidth(0.25);
    doc.line(marginX, y + rowHeight, pageWidth - marginX, y + rowHeight);

    doc.setTextColor(20, 43, 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(row.label, marginX + 4, y + 8);
    doc.text(formatBrl(row.value), pageWidth - marginX - 4, y + 8, { align: 'right' });

    y += rowHeight;
  });

  // Total highlight box
  y += 10;
  const boxHeight = 27;
  doc.setFillColor(234, 246, 240);
  doc.roundedRect(marginX, y, contentWidth, boxHeight, 2.5, 2.5, 'F');

  doc.setFillColor(11, 122, 83);
  doc.rect(marginX, y, 2.2, boxHeight, 'F');

  doc.setTextColor(59, 98, 82);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('VALOR TOTAL PARA A NF', marginX + 8, y + 9);

  doc.setTextColor(15, 79, 56);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(formatBrl(breakdown.totalNf), marginX + 8, y + 20.5);

  // Footer note
  doc.setTextColor(90, 107, 99);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Confira os valores. Em caso de dúvida, fale com a gestão antes de emitir a nota.',
    marginX,
    pageHeight - 18
  );

  return doc;
}

export function downloadNfPdf(breakdown: NfBreakdown): string {
  const doc = buildNfPdfDocument(breakdown);
  doc.save(breakdown.filename);
  return breakdown.filename;
}

export async function shareNfPdfViaWhatsApp(
  breakdown: NfBreakdown
): Promise<'shared' | 'downloaded'> {
  const doc = buildNfPdfDocument(breakdown);
  const blob = doc.output('blob');
  const file = new File([blob], breakdown.filename, { type: 'application/pdf' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Resumo NF — ${breakdown.collaboratorName}`,
        text: breakdown.whatsappMessage,
        files: [file],
      });
      return 'shared';
    } catch {
      // User cancelled or browser blocked in iframe -> fallback to downloading PDF
    }
  }

  doc.save(breakdown.filename);
  return 'downloaded';
}
