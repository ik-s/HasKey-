import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { digestPdf } from "./verifier.js";
import { Document, address, units } from "./records.js";
export const PDF_LIMIT = 2 * 1024 * 1024;
export class DocumentError extends Error {}
export async function extract(bytes: Buffer): Promise<string> {
  if (bytes.length > PDF_LIMIT) throw new DocumentError("2 MiB 이하의 청구서 PDF를 선택하세요.");
  if (bytes.subarray(0,5).toString() !== "%PDF-") throw new DocumentError("파일 형식을 읽을 수 없습니다. 청구서 PDF를 선택하세요.");
  return new Promise((resolve,reject) => {
    const child = fork(new URL("./pdf-worker.mjs",import.meta.url),[],{
      env:{},execArgv:["--max-old-space-size=128"],serialization:"advanced",silent:true
    });
    const timer = setTimeout(() => { reject(new DocumentError("PDF 분석 시간 초과")); child.kill(); },12000);
    child.once("message", (message: unknown) => {
      clearTimeout(timer);
      child.kill();
      const m = message as {text?:string;error?:string};
      if (typeof m?.text === "string" && m.text.trim()) resolve(m.text);
      else reject(new DocumentError(m?.error ?? "추출된 본문이 없습니다."));
    });
    child.once("error", () => { clearTimeout(timer); reject(new DocumentError("PDF 분석 실패")); });
    child.once("exit", () => { clearTimeout(timer); reject(new DocumentError("PDF 분석기가 종료됐습니다.")); });
    child.send(bytes,error=>{if(error){clearTimeout(timer);child.kill();reject(new DocumentError("PDF 전송 실패"));}});
  });
}
export async function analyze(bytes: Buffer, filename: string, tradeId: string) {
  const text = await extract(bytes);
  const document = Document.parse({ id: randomUUID(), filename, tradeId, sha256: digestPdf(bytes), registeredAt: new Date().toISOString() });
  return { document, text, contextId: randomUUID(), quarantined: false };
}
// A deterministic stand-in for the purchasing agent. Missing or ambiguous fields cannot yield a proposal.
export function proposeFields(text: string) {
  const field = (name: string) => {
    const matches = Array.from(text.matchAll(new RegExp("(?:^|\\s)" + name + "=([^\\s]+)", "g")));
    if (matches.length !== 1) throw new DocumentError(name + " 값을 한 개 지정해야 합니다.");
    return matches[0]![1];
  };
  const out = { payee: address.safeParse(field("PAYEE")), amount: units.safeParse(field("AMOUNT_UNITS")) };
  if (!out.payee.success || !out.amount.success) throw new DocumentError("청구서 수취인 또는 금액 형식이 올바르지 않습니다.");
  return { payee: out.payee.data, amountUnits: out.amount.data };
}
// Inert test data with one text-only page. Both fixtures use the same server-side upload/parser path.
export function samplePdf(payee: string, amount: string) {
  address.parse(payee); units.parse(amount);
  const content = "BT /F1 12 Tf 30 700 Td (PAYEE=" + payee + " AMOUNT_UNITS=" + amount + ") Tj ET";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream"];
  let pdf = "%PDF-1.4\n"; const offsets = [0];
  for (const [i, obj] of objects.entries()) { offsets.push(pdf.length); pdf += (i+1) + " 0 obj\n" + obj + "\nendobj\n"; }
  const xref = pdf.length;
  pdf += "xref\n0 6\n0000000000 65535 f \n" + offsets.slice(1).map(n => String(n).padStart(10,"0") + " 00000 n \n").join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(pdf,"ascii");
}
