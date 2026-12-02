import { parentPort, workerData } from "node:worker_threads";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

try {
  const pdf = await getDocument({ data: new Uint8Array(workerData), isEvalSupported: false, useSystemFonts: false,
    disableFontFace: true, useWorkerFetch: false, stopAtErrors: true }).promise;
  if (pdf.numPages > 20) throw new Error("PDF는 최대 20쪽입니다.");
  let text = "";
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    text += content.items.map(item => item.str ?? "").join(" ") + "\n";
    if (text.length > 64000) throw new Error("추출 텍스트가 너무 깁니다.");
    page.cleanup();
  }
  await pdf.destroy();
  parentPort.postMessage({ text });
} catch { parentPort.postMessage({ error: "PDF 텍스트를 읽을 수 없습니다. 형식, 암호화 및 페이지 제한을 확인하세요." }); }
