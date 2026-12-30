import { jsPDF } from "jspdf";

/**
 * A synthetic NBR e-Return PDF with the same printed layout as the portal's "Return-<TIN>.pdf"
 * (IT-11GA page 1, statement page, IT-10B, employment annex). All values are made up.
 */
export const SYN = {
  name: "TEST TAXPAYER ONE",
  nid: "1990123456",
  tin: "123412341234",
  circle: "Circle-101",
  zone: "10, Dhaka",
  dob: "15/04/1990",
  father: "Md. Test Father",
  address: "House 1, Road 2, Test Area, Dhaka",
  mobile: "01700000000",
  email: "taxpayer.one@example.com",
  employer: "Example Software Ltd",
  designation: "Senior Analyst",
  netWealth: "8,45,250",
  inst: "1,20,000",
  other: "35,500",
};

export function syntheticReturnBytes(opts: { ay?: string; tin?: string } = {}): Uint8Array {
  const ay = opts.ay ?? "2025-2026";
  const tin = opts.tin ?? SYN.tin;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  let y = 60;
  const row = (...cols: [number, string][]) => {
    for (const [x, t] of cols) doc.text(t, x, y);
    y += 16;
  };
  const spaced = (x: number, digits: string) => digits.split("").map((d, i) => [x + i * 14, d] as [number, string]);

  row([200, "National Board of Revenue"], [460, "IT-11GA (2023)"]);
  row([40, "1. Name of the Taxpayer:"], [170, SYN.name]);
  row([40, "2. National ID No. / Passport No. (If No"], [260, SYN.nid]);
  row([40, "NID):"]);
  row([40, "3. TIN:"], ...spaced(110, tin));
  row([40, "4. (a) Circle"], [120, SYN.circle], [300, "(b) Taxes Zone:"], [380, SYN.zone]);
  row([40, "5. Assessment Year:"], [140, ay], [260, "6. Residential Status:"], [380, "Resident"]);
  row([40, "9. Date of Birth (DD MM YYYY):"]);
  row(...spaced(50, SYN.dob.replace(/\//g, "")));
  row([40, "10. Wife/Husband's Name:"]);
  row([40, "TIN (if spouse is a Taxpayer):"]);
  row([40, "11. Address:"], [100, SYN.address]);
  row([50, "Telephone:"], [200, "Mobile:"], [240, SYN.mobile], [360, "e-mail:"], [395, SYN.email]);
  row([40, "12. If employed, employer\u2019s name (latest employer\u2019s name in case of multiple employment):"], [430, SYN.employer]);

  doc.addPage();
  y = 60;
  row([40, "Statement of Income and Tax during the Income Year ended on 30/6/2025"]);
  row([40, "Name of the Taxpayer:"], [140, SYN.name], [380, "TIN:"], ...spaced(400, tin));
  row([40, "I"], [50, SYN.name], [160, "father / husband:"], [235, SYN.father + "TIN"], ...spaced(330, tin), [500, "solemnly"]);

  doc.addPage();
  y = 60;
  row([400, "IT-10B (2023)"]);
  row([60, "5. Net Wealth at the Last Date of this Financial Year (3 \u2013 4)"], [480, SYN.netWealth]);
  row([60, "6. Personal Liabilities Outside Business"]);
  row([70, "(a) Institutional Liabilities"], [400, SYN.inst]);
  row([70, "(b) Non-Institutional Liabilities"]);
  row([70, "(c) Other Liabilities"], [400, SYN.other]);

  doc.addPage();
  y = 60;
  row([200, "PARTICULARS OF INCOME FROM EMPLOYMENT"]);
  row([40, "Taxpayer Name:"], [120, SYN.name], [380, "Assessment Year:"], [460, ay]);
  row([40, "Employment Type:"], [140, "Private/Other than Government"], [300, "Designation:"], [380, SYN.designation]);
  return new Uint8Array(doc.output("arraybuffer"));
}
export const syntheticReturn = (opts: { ay?: string; tin?: string } = {}) => Buffer.from(syntheticReturnBytes(opts));

export function notAReturn() {
  const doc = new jsPDF();
  doc.text("Monthly newsletter. Nothing to see here.", 20, 20);
  return Buffer.from(doc.output("arraybuffer"));
}
