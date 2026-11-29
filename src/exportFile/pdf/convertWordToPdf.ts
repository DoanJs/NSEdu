export async function convertWordToPdf(
  wordBlob: Blob,
): Promise<Blob> {
  const response = await fetch(
    "https://asia-southeast1-nsedu-e94bd.cloudfunctions.net/convertWordToPdf",

    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      },
      body: wordBlob,
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Chuyển PDF thất bại: ${response.status} - ${errorText}`,
    );
  }

  const pdfBlob = await response.blob();

  if (!pdfBlob.type.includes("pdf")) {
    throw new Error("Cloud Function không trả về PDF hợp lệ.");
  }

  return pdfBlob;
}