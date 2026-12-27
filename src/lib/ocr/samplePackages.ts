import { MedicineCategory } from "@/types/expilo";

export interface SamplePackageSpec {
  id: string;
  label: string;
  subtitle: string;
  category: MedicineCategory;
  generateImageDataUrl: () => string;
}

function drawMedicineBox(params: {
  title: string;
  strengthLine: string;
  lines: string[];
  accentColor: string;
  lowContrast?: boolean;
}): string {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Clean medicine carton background
  ctx.fillStyle = params.lowContrast ? "#E8ECEB" : "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle box border
  ctx.strokeStyle = "#CBD5E1";
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

  // Left clinical stripe
  ctx.fillStyle = params.accentColor;
  ctx.fillRect(18, 18, 28, canvas.height - 36);

  // Header badge
  ctx.fillStyle = "#F1F5F9";
  ctx.fillRect(72, 42, 340, 38);
  ctx.fillStyle = "#334155";
  ctx.font = "bold 20px Arial, sans-serif";
  ctx.fillText("SAMPLE HOUSEHOLD PACKAGE", 86, 68);

  // Medicine Name
  ctx.fillStyle = params.lowContrast ? "#64748B" : "#0F172A";
  ctx.font = "bold 46px Arial, sans-serif";
  ctx.fillText(params.title, 72, 145);

  // Form / Strength line
  ctx.fillStyle = params.lowContrast ? "#64748B" : "#334155";
  ctx.font = "bold 28px Arial, sans-serif";
  ctx.fillText(params.strengthLine, 72, 195);

  // Divider
  ctx.strokeStyle = "#CBD5E1";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 228);
  ctx.lineTo(canvas.width - 64, 228);
  ctx.stroke();

  // Printed stamp panel
  ctx.fillStyle = params.lowContrast ? "#DDE3E2" : "#F8FAFC";
  ctx.fillRect(72, 256, canvas.width - 136, 220);
  ctx.strokeStyle = "#94A3B8";
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 256, canvas.width - 136, 220);

  ctx.fillStyle = params.lowContrast ? "#475569" : "#0F172A";
  ctx.font = "bold 34px monospace";
  params.lines.forEach((line, idx) => {
    ctx.fillText(line, 102, 320 + idx * 54);
  });

  return canvas.toDataURL("image/png");
}

function addMonthsFormatted(baseDate: Date, monthsOffset: number): { mm: string; yyyy: string } {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + monthsOffset, 1);
  return {
    mm: String(d.getMonth() + 1).padStart(2, "0"),
    yyyy: String(d.getFullYear()),
  };
}

export function getSamplePackageSpecs(now: Date = new Date()): SamplePackageSpec[] {
  const plus10m = addMonthsFormatted(now, 10);
  const plus1m = addMonthsFormatted(now, 0); // expires end of this month -> expiring soon!
  const minus2m = addMonthsFormatted(now, -2);

  return [
    {
      id: "sample-paracetamol",
      label: "Paracetamol 500mg (Clear Expiry)",
      subtitle: "Clear EXP MM/YYYY + Batch number",
      category: "Pain & Fever",
      generateImageDataUrl: () =>
        drawMedicineBox({
          title: "Paracetamol 500mg Tablets",
          strengthLine: "Oral Pain & Fever Relief - 16 Tablets",
          accentColor: "#0F766E",
          lines: [
            `BATCH NO: PCM-408A`,
            `MFG: 04/2025`,
            `EXP: ${plus10m.mm}/${plus10m.yyyy}`,
          ],
        }),
    },
    {
      id: "sample-ambiguous-amoxicillin",
      label: "Oral Rehydration Salts (Ambiguous Date)",
      subtitle: "DD/MM vs MM/DD format triggers safety confirmation",
      category: "Digestive",
      generateImageDataUrl: () =>
        drawMedicineBox({
          title: "Electrolyte ORS Sachets",
          strengthLine: "Oral Rehydration Powder - 10 Sachets",
          accentColor: "#D97706",
          lines: [
            `LOT: ORS-9921`,
            `EXP: 04/06/${plus10m.yyyy}`,
            `STORE BELOW 25C`,
          ],
        }),
    },
    {
      id: "sample-epipen-near",
      label: "Cetirizine 10mg (Expiring Soon)",
      subtitle: "Expires within 30-day window -> triggers stock check",
      category: "Allergy",
      generateImageDataUrl: () =>
        drawMedicineBox({
          title: "Cetirizine 10mg Tablets",
          strengthLine: "Emergency Allergy Relief - 10 Tablets",
          accentColor: "#B45309",
          lines: [
            `BATCH: CTZ-772B`,
            `EXP: ${plus1m.mm}/${plus1m.yyyy}`,
            `KEEP OUT OF REACH OF CHILDREN`,
          ],
        }),
    },
    {
      id: "sample-mfg-only",
      label: "Antiseptic Cream (MFG Only / Low Contrast)",
      subtitle: "Only MFG date printed — agent refuses to guess expiry",
      category: "First Aid",
      generateImageDataUrl: () =>
        drawMedicineBox({
          title: "Antiseptic First Aid Cream",
          strengthLine: "Topical Tube 30g - Emergency Kit",
          accentColor: "#475569",
          lowContrast: true,
          lines: [
            `B.NO: AFC-118`,
            `MFG: ${minus2m.mm}/${minus2m.yyyy}`,
            `FOR EXTERNAL USE ONLY`,
          ],
        }),
    },
  ];
}
