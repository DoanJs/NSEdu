import { saveAs } from "file-saver";
import { convertWordToPdf } from "./convertWordToPdf";
import { generatePlanPdfBlob } from "./generatePlanPdfBlob_fixed";

type PlanPdfData = Parameters<typeof generatePlanPdfBlob>[0];

export async function exportPlanPdf(data: PlanPdfData) {
  // Tạo DOCX trong bộ nhớ
  const wordBlob = await generatePlanPdfBlob(data);

  // Chuyển DOCX thành PDF
  const pdfBlob = await convertWordToPdf(wordBlob);

  // Tải PDF
  const fileName = `KH.${data.title}.${data.child || "tre"}.pdf`;

  saveAs(pdfBlob, fileName);
}