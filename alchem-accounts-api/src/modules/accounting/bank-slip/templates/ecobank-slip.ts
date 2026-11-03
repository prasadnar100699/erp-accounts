// templates/ecobank-slip.ts
//
// Ecobank "FUNDS TRANSFER FORM" – laid out to match the bank's printed form.
// Coordinates are measured from the scanned form (design space ~1515 x 2225)
// and scaled uniformly into the printable area. Filled-in values stay inside
// their own dotted line: they shrink to a minimum readable size, then wrap,
// then truncate with an ellipsis – never printed over another field.
import { BaseSlip } from './base-slip';
import { SlipData } from '../interfaces/slip-data.interface';
import type { PdfDoc } from '../interfaces/pdf-doc.type';

const BLUE = '#1d8fd0';
const INK = '#0b2a6f'; // filled-in values
const RED = '#c0272d';
const BLACK = '#000000';

// Artwork bounding box in the scan (design px)
const OX = 95;
const OY = 30;
const FORM_W = 1515;
const FORM_H = 2225;

type Data = SlipData & Record<string, any>;
type Row = [number, number, number]; // [x1, x2, lineY]

export class ECOBankSlip extends BaseSlip {
  readonly bankCode = 'ECOBANK';
  readonly templateNo = 4;

  /** Blank slip: every field is an empty string. */
  getEmptyData(): SlipData {
    const e: any = {};
    Object.keys(this.getDefaultData()).forEach((k) => (e[k] = ''));
    return e;
  }

  draw(doc: PdfDoc, raw: SlipData): void {
    doc.page.margins.bottom = 0; // we position everything; never paginate

    const d = raw as Data;
    const M = this.pageMargin;
    const s = Math.min(
      (doc.page.width - M * 2) / FORM_W,
      (doc.page.height - M * 2) / FORM_H,
    );
    const px = (v: number) => M + (v - OX) * s;
    const py = (v: number) => M + (v - OY) * s;
    const ps = (v: number) => v * s;

    const str = (v: unknown): string => (v == null ? '' : String(v).trim());
    const money = (v: unknown): string => {
      const t = str(v);
      if (!t) return '';
      const n = Number(t.replace(/,/g, ''));
      return Number.isFinite(n)
        ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : t;
    };

    // ── Field values (resolved once) ────────────────────────────────────────
    const receipt_no = str(d.receipt_no);
    const date = str(d.date);
    const currency = str(d.currency);
    const amount_figures = money(d.amount_figures);
    const amount_bif = d.amount_bif
      ? `${money(d.amount_bif)} ${str(d.local_currency)}`.trim()
      : '';
    const rate = d.exchange_rate ? String(Number(d.exchange_rate)) : '';
    const total = d.total_amount
      ? money(d.total_amount)
      : amount_figures
        ? `${currency} ${amount_figures}`.trim()
        : '';
    const amount_letters = str(d.amount_letters);

    const sender_name = str(d.sender_name);
    const sender_address = str(d.sender_address);
    const sender_contact = [str(d.sender_phone), str(d.sender_email)].filter(Boolean).join('  |  ');
    const sender_account = str(d.sender_account);
    const charges_account = str(d.charges_account) || sender_account;

    const beneficiary_name = str(d.beneficiary_name);
    const beneficiary_address = str(d.beneficiary_address);
    const account_iban = str(d.account_iban);
    const ibanLike = /^[A-Za-z]{2}\d{2}[A-Za-z0-9]{10,30}$/.test(account_iban.replace(/\s+/g, ''));
    const beneficiary_bank = str(d.beneficiary_bank);
    const beneficiary_branch = str(d.beneficiary_branch);
    const bank_code = str(d.bank_code);
    const branch_code = str(d.branch_code);
    const rib = str(d.rib);
    const swift_bic = str(d.swift_bic);
    const routing_number = str(d.routing_number);
    const details = [str(d.motif), str(d.license_no) ? `LICENSE NO: ${str(d.license_no)}` : '']
      .filter(Boolean)
      .join(' - ');

    // ── primitives ──────────────────────────────────────────────────────────
    const hline = (x1: number, x2: number, y: number, w = 0.8) => {
      doc.save().lineWidth(w).strokeColor(BLUE).moveTo(px(x1), py(y)).lineTo(px(x2), py(y)).stroke().restore();
    };
    const vline = (x: number, y1: number, y2: number, w = 0.8) => {
      doc.save().lineWidth(w).strokeColor(BLUE).moveTo(px(x), py(y1)).lineTo(px(x), py(y2)).stroke().restore();
    };
    const rect = (x: number, y: number, w: number, h: number, lw = 0.8) => {
      doc.save().lineWidth(lw).strokeColor(BLUE).rect(px(x), py(y), ps(w), ps(h)).stroke().restore();
    };
    const dots = (x1: number, x2: number, y: number) => {
      doc
        .save()
        .lineWidth(0.6)
        .strokeColor(BLUE)
        .dash(0.7, { space: 1.7 })
        .moveTo(px(x1), py(y))
        .lineTo(px(x2), py(y))
        .stroke()
        .undash()
        .restore();
    };
    const tickBox = (x: number, y: number, size: number, ticked: boolean) => {
      const X = px(x);
      const Y = py(y);
      const S = ps(size);
      doc.save().lineWidth(1).strokeColor(BLUE).rect(X, Y, S, S).stroke().restore();
      if (!ticked) return;
      doc
        .save()
        .lineWidth(1.3)
        .strokeColor(INK)
        .moveTo(X + S * 0.2, Y + S * 0.2)
        .lineTo(X + S * 0.8, Y + S * 0.8)
        .moveTo(X + S * 0.8, Y + S * 0.2)
        .lineTo(X + S * 0.2, Y + S * 0.8)
        .stroke()
        .restore();
    };

    /** Printed label; (x, y) = left edge / vertical centre in design px. Size in design px. */
    const label = (
      t: string,
      x: number,
      y: number,
      size: number,
      o: { bold?: boolean; color?: string } = {},
    ) => {
      const fs = size * s;
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fs).fillColor(o.color ?? BLUE);
      doc.text(t, px(x), py(y) - fs * 0.5, { lineBreak: false });
      doc.fillColor(BLACK);
    };

    /** Printed label scaled so it spans exactly `width` design px (matches the scan). */
    const labelFit = (
      t: string,
      x: number,
      y: number,
      width: number,
      o: { bold?: boolean; color?: string } = {},
    ) => {
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
      const fs = (ps(width) / doc.widthOfString(t)) * 10;
      doc.fontSize(fs).fillColor(o.color ?? BLUE).text(t, px(x), py(y) - fs * 0.5, { lineBreak: false });
      doc.fillColor(BLACK);
    };

    /**
     * Filled-in value inside [x1, x2], sitting on the dotted rule at lineY.
     *  1. one line, shrinking to a readable minimum;
     *  2. otherwise wrapped (bottom-aligned on the rule) inside `maxH` design px;
     *  3. anything beyond that is cut with an ellipsis.
     */
    const val = (text: unknown, x1: number, x2: number, lineY: number, size = 9, maxH = 34) => {
      const t = str(text);
      if (!t) return;
      const w = ps(x2 - x1) - 4;
      const x = px(x1) + 2;

      let fs = size;
      doc.font('Helvetica-Bold').fontSize(fs);
      while (fs > 6.5 && doc.widthOfString(t) > w) {
        fs -= 0.25;
        doc.fontSize(fs);
      }
      if (doc.widthOfString(t) <= w) {
        doc.fillColor(INK).text(t, x, py(lineY) - fs - 1.5, { lineBreak: false });
        doc.fillColor(BLACK);
        return;
      }

      const hMax = ps(maxH);
      fs = Math.min(size, 7);
      doc.fontSize(fs);
      while (fs > 4.8 && doc.heightOfString(t, { width: w }) > hMax) {
        fs -= 0.25;
        doc.fontSize(fs);
      }
      const h = Math.min(doc.heightOfString(t, { width: w }), hMax);
      doc.fillColor(INK).text(t, x, py(lineY) - h - 1.5, { width: w, height: h + 0.5, ellipsis: true });
      doc.fillColor(BLACK);
    };

    /** Value flowed word-by-word over several dotted rules (top to bottom). */
    const flow = (text: unknown, rows: Row[], size = 9) => {
      const t = str(text);
      if (!t) return;
      const words = t.split(/\s+/);
      let i = 0;
      rows.forEach(([x1, x2, y], r) => {
        if (i >= words.length) return;
        const maxW = ps(x2 - x1) - 4;
        doc.font('Helvetica-Bold').fontSize(size);
        let ln = '';
        while (i < words.length) {
          const cand = ln ? `${ln} ${words[i]}` : words[i];
          if (!ln || doc.widthOfString(cand) <= maxW) {
            ln = cand;
            i++;
          } else break;
        }
        if (r === rows.length - 1 && i < words.length) {
          ln = `${ln} ${words.slice(i).join(' ')}`;
          i = words.length;
        }
        let f = size;
        doc.fontSize(f);
        while (f > 5 && doc.widthOfString(ln) > maxW) {
          f -= 0.25;
          doc.fontSize(f);
        }
        doc.fillColor(INK).text(ln, px(x1) + 2, py(y) - f - 1.5, { lineBreak: false });
        doc.fillColor(BLACK);
      });
    };

    /** Value centred inside a box, shrinking to fit the box width. */
    const boxVal = (t: string, x: number, y: number, w: number, h: number, size = 10) => {
      if (!t) return;
      let fs = size;
      doc.font('Helvetica-Bold').fontSize(fs);
      while (fs > 5 && doc.widthOfString(t) > ps(w) - 6) {
        fs -= 0.25;
        doc.fontSize(fs);
      }
      doc.fillColor(INK).text(t, px(x), py(y + h / 2) - fs * 0.5, {
        lineBreak: false,
        width: ps(w),
        align: 'center',
      });
      doc.fillColor(BLACK);
    };

    // ── Header ──────────────────────────────────────────────────────────────
    labelFit('FUNDS TRANSFER FORM', 117, 108, 431, { bold: true });
    labelFit('/ORDRE DE VIREMENT', 117, 146, 383, { bold: true });
    labelFit('/GUSABA KURUNGIKA AMAFARANGA', 117, 183, 645, { bold: true });

    // Serial / voucher number (red, as the stamped number on the form)
    label('NO.', 778, 125, 38, { bold: true, color: RED });
    if (receipt_no) {
      doc.font('Helvetica-Bold').fontSize(10);
      const fs = Math.min(14, (ps(165) / doc.widthOfString(receipt_no)) * 10);
      doc.fontSize(fs).fillColor(RED).text(receipt_no, px(850), py(125) - fs * 0.5, { lineBreak: false });
      doc.fillColor(BLACK);
    }

    // Ecobank logo (text + swoosh) and address
    labelFit('Ecobank', 1112, 97, 283);
    doc
      .save()
      .lineWidth(1.6)
      .strokeColor(BLUE)
      .moveTo(px(1232), py(80))
      .bezierCurveTo(px(1290), py(35), px(1350), py(30), px(1405), py(48))
      .stroke()
      .restore();
    label('S.A', 1420, 117, 30);
    labelFit('6, rue de la Science, Premium house', 1100, 150, 492);
    labelFit('B.P.270 Bujumbura-Burundi', 1100, 183, 370);

    // Date box
    labelFit('Date/Igenekerezo :', 1112, 248, 200);
    rect(1320, 222, 268, 52);
    if (date) boxVal(date, 1320, 222, 268, 52, 11);
    else label('........... /......... /20......', 1335, 248, 24);

    // Instructions
    labelFit(
      'Please issue (Tick Appropriately) * Provide any Documentary evidence for any transfer above USD 3,000 or its equivalent /',
      112, 310, 1103,
    );
    labelFit('(Veuillez Cocher la case appropriée) / (Shira akamenyetso aho kabwirizwa kuja)', 112, 345, 713);

    // ── Transfer type ───────────────────────────────────────────────────────
    tickBox(126, 392, 32, false);
    label('RTGS', 172, 408, 28);
    tickBox(126, 450, 32, Boolean(swift_bic)); // SWIFT ticked when a SWIFT code exists
    label('SWIFT', 172, 467, 28);
    tickBox(125, 508, 32, false);
    label('Regional collections / collections', 172, 515, 28);
    label('Régionales / Kurungika muri EAC', 172, 545, 28);

    tickBox(1088, 391, 32, false);
    label('Electronic Funds Transfer/ Transfer des', 1137, 384, 25);
    label('fonds Electronic/Kurungika ukoresheje', 1137, 415, 25);
    label('interneti', 1142, 446, 25);
    tickBox(1089, 520, 32, false);
    label('Internal Account To Account/Compte à', 1135, 510, 25);
    label('Compte Interne/ Kurungika kuyindi konti', 1135, 544, 25);
    label('muri Ecobanki', 1135, 578, 25);

    // ── Applicant ───────────────────────────────────────────────────────────
    labelFit("Applicant Name/Nom du donneur d'ordre/Izina ry'uwurungitse :", 120, 592, 680);
    dots(808, 1600, 603);
    val(sender_name, 808, 1600, 601);

    labelFit("Adress of Applicant/ Adresse du donneur d'ordre/Aho akorera canke aba :", 120, 632, 778);
    dots(906, 1595, 642);
    val(sender_address, 906, 1595, 640);

    labelFit('Telephone, Email/Téléphone, courriel/Iterefone, email :', 120, 670, 588);
    dots(715, 1595, 680);
    val(sender_contact, 715, 1595, 678);

    labelFit('Debit Account n°/Débiter le compte n°/kura kuri konti nomero :', 120, 707, 665);
    dots(792, 1590, 717);
    val(sender_account, 792, 1590, 715);

    labelFit('Debit charges to account n°/Frais à débiter sur le compte/Impembo ya Banki :', 120, 745, 808);
    dots(935, 1590, 755);
    val(charges_account, 935, 1590, 753);

    // Correspondent charges
    labelFit(
      'Correspond Bank Charges be Paid by/Frais du correspondant/Uwuriha Impembo ya Banki yo hanze:',
      113, 790, 1047,
    );
    tickBox(113, 832, 32, false);
    labelFit("Sender/Donneur d'ordre/uwurungitse", 153, 846, 402);
    tickBox(681, 833, 32, false);
    labelFit('Beneficiairy /Béneficiare/uwuyakira', 727, 849, 375);
    tickBox(1226, 834, 32, false);
    labelFit('Shared/ Partagé/ Bompi', 1271, 855, 254);

    // ── Currency / amount table ─────────────────────────────────────────────
    const colX = [243, 475, 663, 906, 1189, 1386];
    rect(243, 888, 1143, 149);
    hline(243, 1386, 980);
    colX.slice(1, -1).forEach((x) => vline(x, 888, 1037));

    labelFit('Currency/Devise/', 247, 918, 205);
    labelFit("Ubwoko bw'amafaranga", 247, 945, 215);
    labelFit('Amount/Montant/', 485, 918, 168);
    labelFit('Igitigiri', 485, 945, 62);
    labelFit('BIF amount/Montant en', 671, 918, 225);
    labelFit('FBU/igitigiri mu marundi', 671, 945, 225);
    labelFit('Rate/Cours/Igiciro', 930, 920, 163);
    labelFit("kw'ifarangarimwe ry'agaciro", 930, 946, 253);
    labelFit('Total amount/', 1196, 907, 130);
    labelFit('Montant total/', 1196, 935, 138);
    labelFit('Amaranga arishwe', 1196, 962, 182);

    const cells = [currency, amount_figures, amount_bif, rate, total];
    cells.forEach((v, i) => boxVal(v, colX[i], 980, colX[i + 1] - colX[i], 57, 10));

    // Amount in words (label sits above its rule, so the value goes right of the label)
    labelFit('Amount in Words/Montant en toutes lettres/Igitigiri mu majambo :', 110, 1062, 708);
    dots(110, 1385, 1085);
    val(amount_letters, 826, 1385, 1082, 8.5, 34);

    // ── Beneficiary ─────────────────────────────────────────────────────────
    labelFit("Beneficiary Name/Nom du Bénéficiaire/Izina ry'uwurungikiwe amafaranga :", 112, 1146, 783);
    dots(905, 1580, 1157);
    val(beneficiary_name, 905, 1580, 1155);

    labelFit("Beneficiary Adress/Adresse du Bénéficiaire/Aho uwurungikiwe amafaranga aba :", 112, 1185, 832);
    dots(953, 1590, 1195);
    val(beneficiary_address, 953, 1590, 1193);

    labelFit("Benifiaciairy Account No/No du Compte du Bénéficiaire/inomero ya Konte y'uwurungikiwe :", 112, 1223, 954);
    dots(1075, 1585, 1234);
    val(account_iban, 1075, 1585, 1232);

    labelFit('IBAN :', 110, 1261, 65);
    dots(178, 950, 1268);
    if (ibanLike) val(account_iban, 178, 950, 1266);

    labelFit("Beneficiairy Bank Name/ Nom de la banque bénéficiaire/Izina rya banki", 110, 1300, 752);
    labelFit('iyarungikiwe :', 110, 1337, 132);
    dots(248, 975, 1345);
    val(beneficiary_bank, 248, 975, 1343, 9, 24);

    labelFit('Branche/Agence/Ishami :', 110, 1375, 255);
    dots(370, 972, 1383);
    val(beneficiary_branch, 370, 972, 1381);

    labelFit('Bank code/Code Banque/ Ikode ya Banki :', 110, 1413, 430);
    dots(545, 972, 1421);
    val(bank_code, 545, 972, 1419);

    labelFit("Branch code/ Code guichet/Ikode y'ishami :", 110, 1451, 445);
    dots(560, 972, 1459);
    val(branch_code, 560, 972, 1457);

    labelFit('RIB :', 108, 1490, 47);
    dots(158, 968, 1497);
    val(rib, 158, 968, 1495);

    labelFit('Swift Code /Code Swift/ ikode Swift ya Banki :', 108, 1529, 477);
    dots(590, 972, 1536);
    val(swift_bic, 590, 972, 1534);

    labelFit('Routing Number/No du Routing/ Nomero ya Routing :', 108, 1566, 569);
    dots(682, 970, 1574);
    val(routing_number, 682, 970, 1572);

    labelFit("Details of payment/Motif de Paiement/Imvo y'irungikwa :", 108, 1604, 607);
    dots(720, 975, 1611);
    dots(108, 972, 1649);
    flow(details, [[720, 975, 1609], [108, 972, 1647]], 8.5);

    labelFit('Authorized Signature (S) /Signature Autorisé/Umukono', 107, 1681, 581);
    rect(98, 1700, 340, 75);
    rect(489, 1700, 341, 77);

    // ── Bank-use grid (right) ───────────────────────────────────────────────
    rect(980, 1278, 560, 522);
    vline(1270, 1278, 1800);
    [1346, 1411, 1460, 1524, 1572, 1617, 1662, 1708, 1755].forEach((y) => hline(980, 1540, y));

    const grid: Array<[string, number, number, number]> = [
      ['Signature (s)verified by/', 1013, 1294, 182],
      ['Signature Vérifier par/', 1013, 1312, 167],
      ['umukono wasuzumwe na', 1013, 1331, 192],
      ['Available Account Balance/Solde', 1010, 1357, 245],
      ['Disponible dans le Compte/', 1010, 1376, 180],
      ['Amafaranga Ari kuri Konti', 1010, 1395, 192],
      ['Approved by/Authorisé par/', 1009, 1428, 211],
      ['vyemejwe na', 1009, 1447, 96],
      ['Signature of inputer officer/', 1010, 1473, 210],
      ["Signature de l'agent/umukono", 1010, 1492, 228],
      ["y'umukozi wa banki", 1013, 1511, 147],
      ['Account Position/Position du', 1010, 1537, 216],
      ['Compte/Aho iKonti Igeze', 1010, 1556, 186],
      ['Authorizer/Autoriser/', 1007, 1585, 163],
      ['Vyemejwe', 1007, 1604, 78],
      ['Check for fax indemnity', 1009, 1640, 176],
      ['AML Checked/AML Vérifier/', 1009, 1678, 209],
      ['AML Yasuzumwe', 1009, 1697, 126],
      ['Call back checked', 1009, 1730, 131],
      ['Call back date and time', 1006, 1772, 175],
    ];
    grid.forEach(([t, x, y, w]) => labelFit(t, x, y, w));

    // ── Legal notices ───────────────────────────────────────────────────────
    rect(158, 1810, 1327, 430);

    const left = [
      '-La Banque n\'est pas responsable de toute erreur, retards ou omissions qui peuvent se produire dans la transmission de ces renseignements. / Banki ntizofatwa ku makosa ashobora kubonekera mu gucererwa canke kubitandistwe aha hejuru./ The Bank is not liable for any mistake, delays or omissions occured in the transmission of the instructions.',
      '-Pour le transfert de plus de 3,000$, les pièces justificatives seront nécessaires, par exemple la facture proforma etc / Ku barungika amafaranga arenga amadolari 3000,Harakenerwa ivyangombwa nka Fagitire nibindi... /For the transfer of USD 3 000 or above, Supporting documents will be required, eg : proforma invoice….ect',
      "-Nous avons lu les conditions et acceptons d'en assumer les conséquences./Inyuma yo gusoma no gutahura ivyandistwe, Ndemeye ko mukora ivyavuzwe hejuru kuri conti yanje kandi nishinze ingaruka zavyo zose / I/We have read terms and conditions and agree to be bouced by them..",
    ].join('\n\n');
    const right = [
      "-La banque n'est pas responsable d'erreur d'interprétation par la banque correspondante en effectuant les instructions de paiement. / Banki ntizofatwa Ku makosa y'ukudatomoke-rwa kwa Banki yo hanze mu gihe c'irungikwa / The Bank is not liable for any misinterpretation in affecting the payment instruction by the correspondant bank.",
      "-Pour le transfert de plus de 5,000$, en plus des pièces justificatives, une licence d'Importation est obligatoire/Ku barungika amafaranga agera canke arenza amadolari 5000,Harakenerwa Licence d'Importation iri kumwe n'ivyangombwa nka Fagitire nibindi.../For the transfer of USD 5000 or above,Supporting documents will be required in additional of the Importation licence.",
    ].join('\n\n');

    const lx = 200, lw = 590, ly = 1818;
    const rx = 845, rw = 610, ry = 1845;
    const bottom = 2232;
    let fs = 7.6;
    doc.font('Helvetica');
    for (; fs > 4.5; fs -= 0.1) {
      doc.fontSize(fs);
      const lh = doc.heightOfString(left, { width: ps(lw) });
      const rh = doc.heightOfString(right, { width: ps(rw) });
      if (py(ly) + lh <= py(bottom) && py(ry) + rh <= py(bottom)) break;
    }
    doc.font('Helvetica').fontSize(fs).fillColor(BLUE);
    doc.text(left, px(lx), py(ly), { width: ps(lw) });
    doc.text(right, px(rx), py(ry), { width: ps(rw) });
    doc.fillColor(BLACK);
  }
}