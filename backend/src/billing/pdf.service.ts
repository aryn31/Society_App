import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { inr, monthName } from '../common/money.js';

function render(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    build(doc);
    doc.end();
  });
}

const METHODS: Record<string, string> = { online: 'Online', cash: 'Cash', cheque: 'Cheque', bank_transfer: 'Bank transfer' };

export interface ReceiptData {
  number: string; society: string; address: string; flat: string; method: string; amountPaise: number;
  receivedOn: string; reference: string | null; bills: { number: string; amountPaise: number }[];
}

export interface ReportData {
  period: string; billedPaise: number; collectedPaise: number; pendingPaise: number;
  rows: { flat: string; billedTo: string | null; totalPaise: number; paidPaise: number; balancePaise: number; status: string }[];
}

@Injectable()
export class PdfService {
  receipt(data: ReceiptData, societyName = data.society): Promise<Buffer> {
    return render((doc) => {
      doc.fontSize(18).text(societyName);
      doc.fontSize(10).fillColor('#555').text(data.address).moveDown();
      doc.fillColor('#000').fontSize(16).text('Payment receipt').moveDown(0.5);
      const row = (label: string, value: string) => doc.fontSize(11).fillColor('#555').text(label, { continued: true }).fillColor('#000').text(`  ${value}`);
      row('Receipt number:', data.number);
      row('Date:', data.receivedOn);
      row('Flat:', data.flat);
      row('Paid by:', METHODS[data.method] ?? data.method);
      if (data.reference) row('Reference:', data.reference);
      doc.moveDown().fontSize(14).text(`Amount received: ${inr(data.amountPaise)}`);
      if (data.bills.length) {
        doc.moveDown().fontSize(11).text('Towards bills');
        for (const bill of data.bills) doc.fontSize(10).text(`${bill.number}   ${inr(bill.amountPaise)}`);
      }
      doc.moveDown(2).fontSize(8).fillColor('#777').text('This is a computer-generated receipt.');
    });
  }

  report(data: ReportData, societyName: string): Promise<Buffer> {
    return render((doc) => {
      doc.fontSize(16).text(`${societyName}: collection report`);
      doc.fontSize(11).fillColor('#555').text(monthName(`${data.period}-01`)).fillColor('#000').moveDown(0.5);
      doc.text(`Billed ${inr(data.billedPaise)}   Collected ${inr(data.collectedPaise)}   Pending ${inr(data.pendingPaise)}`).moveDown();
      const columns = [50, 120, 270, 360, 450];
      const line = (cells: string[], bold = false) => {
        if (doc.y > 760) doc.addPage();
        const y = doc.y;
        doc.fontSize(9).fillColor(bold ? '#000' : '#222');
        cells.forEach((cell, i) => doc.text(cell, columns[i], y, { width: (columns[i + 1] ?? 545) - columns[i]! - 6, lineBreak: false }));
        doc.y = y + 15;
        doc.x = 50;
      };
      line(['Flat', 'Billed to', 'Billed', 'Paid', 'Status'], true);
      for (const r of data.rows) line([r.flat, r.billedTo ?? '', inr(r.totalPaise), inr(r.paidPaise), r.status.replace('_', ' ')]);
    });
  }
}
