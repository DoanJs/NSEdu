import { saveAs } from "file-saver";
import { convertWordToPdf } from "./convertWordToPdf";
import { generateReportPdfBlob } from "./generateReportPdfBlob_fixed";

type ReportPdfData = Parameters<typeof generateReportPdfBlob>[0];

export async function exportReportPdf(data: ReportPdfData) {
  // Tạo DOCX trong bộ nhớ
  const wordBlob = await generateReportPdfBlob(data);

  // Chuyển DOCX thành PDF
  const pdfBlob = await convertWordToPdf(wordBlob);

  // Tải PDF
  const fileName = `BC.${data.title}.${data.child || "tre"}.pdf`;

  saveAs(pdfBlob, fileName);
}
