import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface PdfReportSpec {
  filename: string;
  title: string;
  subtitle?: string;
  datasetName: string;
  configItems?: Array<{ label: string; value: string }>;
  metrics: Array<{ label: string; value: string }>;
  findings: string[];
  table?: {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  };
  secondaryTable?: {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  };
}

export function exportPdfReport(spec: PdfReportSpec): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  // Institutional dark header band
  doc.setFillColor(10, 13, 20);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFillColor(249, 115, 22);
  doc.rect(0, 82, pageWidth, 2, 'F');

  doc.setTextColor(249, 115, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('EXCHANGE-X  ·  QUANTITATIVE EXCHANGE SIMULATOR', margin, 28);

  doc.setTextColor(241, 244, 249);
  doc.setFontSize(18);
  doc.text(spec.title, margin, 52);

  doc.setTextColor(155, 163, 181);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const generatedStr = new Date().toLocaleString();
  doc.text(`Dataset: ${spec.datasetName}   |   Generated: ${generatedStr}`, margin, 68);

  let y = 110;

  if (spec.subtitle) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(spec.subtitle, pageWidth - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 13 + 12;
  }

  // Metrics Grid
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Performance Metrics', margin, y);
  y += 10;

  const metricRows: Array<Array<string>> = [];
  for (let i = 0; i < spec.metrics.length; i += 2) {
    const a = spec.metrics[i];
    const b = spec.metrics[i + 1];
    metricRows.push([a.label, a.value, b ? b.label : '', b ? b.value : '']);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: metricRows,
    headStyles: { fillColor: [19, 23, 34], textColor: [241, 244, 249], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { fontStyle: 'bold' },
      3: { fontStyle: 'bold' },
    },
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 60;
  y += 20;

  // Configuration summary
  if (spec.configItems && spec.configItems.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Configuration', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      head: [['Parameter', 'Value']],
      body: spec.configItems.map((c) => [c.label, c.value]),
      headStyles: { fillColor: [51, 65, 85], textColor: [248, 250, 252], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
    y += 18;
  }

  // Key findings
  if (spec.findings.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Key Findings', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    for (const f of spec.findings) {
      const wrapped = doc.splitTextToSize(`• ${f}`, pageWidth - margin * 2 - 8);
      if (y + wrapped.length * 12 > doc.internal.pageSize.getHeight() - 50) {
        doc.addPage();
        y = 44;
      }
      doc.text(wrapped, margin + 4, y);
      y += wrapped.length * 12 + 4;
    }
    y += 10;
  }

  // Primary Table
  if (spec.table && spec.table.rows.length > 0) {
    if (y > doc.internal.pageSize.getHeight() - 140) {
      doc.addPage();
      y = 44;
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(spec.table.title, margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      head: [spec.table.headers],
      body: spec.table.rows.slice(0, 45),
      headStyles: { fillColor: [19, 23, 34], textColor: [241, 244, 249], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2, textColor: [30, 41, 59] },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 60;
    y += 18;
  }

  // Secondary Table
  if (spec.secondaryTable && spec.secondaryTable.rows.length > 0) {
    if (y > doc.internal.pageSize.getHeight() - 140) {
      doc.addPage();
      y = 44;
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(spec.secondaryTable.title, margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      head: [spec.secondaryTable.headers],
      body: spec.secondaryTable.rows.slice(0, 40),
      headStyles: { fillColor: [51, 65, 85], textColor: [248, 250, 252], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2, textColor: [30, 41, 59] },
    });
  }

  // Footer page numbering
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `EXCHANGE-X Analytical Report · Actual Engine & Simulation Output · Page ${p} of ${pageCount}`,
      margin,
      doc.internal.pageSize.getHeight() - 20
    );
  }

  doc.save(spec.filename.endsWith('.pdf') ? spec.filename : `${spec.filename}.pdf`);
}
