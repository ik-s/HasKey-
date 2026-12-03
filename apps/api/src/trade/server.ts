// 키 탈취 데모 API. 프레임워크 없이 node:http.
//   GET  /api/view?scope=workspace|operator  SecurityView (프론트 securityApi와 같은 모양 + 체인 증거)
//   GET  /api/evidence                   금고 이벤트 전부 (체인에서 읽음, 오래된 순)
//   GET  /api/config                     MetaMask 연결용: 체인 ID·RPC·탐색기·금고 주소·관리자 주소
//   POST /api/demo/:scenario             reset | start | detect | attempt | replace | settle | retry
//   POST /api/workspace                  { company: "buyer" | "supplier" }
//   POST /api/settings/revocation-failure { enabled: boolean }  (다음 폐기 반영 실패 재현)
//   POST /api/agents                     AgentConnection (외부 Agent 연동 등록)
//   POST /api/agents/:id/report          보안 담당자 수동 신고
//   POST /api/agents/:id/revoke          { txHash? }  (MetaMask로 보냈으면 txHash)
//   POST /api/agents/:id/rotate          { txHash? }  G1 폐기 + G2 발급을 관리자 승인 한 번으로 (금고 grant)
//   POST /api/incidents/:id/review
//   POST /api/sync                       MetaMask로 보낸 뒤 화면만 다시 그리게
//   GET  /api/events                     SSE: change (내용 없음, 받으면 /api/view를 다시 읽기)
//   GET  /health
// 오류: { error: { code, message, details? } }. WALLET_REQUIRED면 details에 MetaMask로 보낼 함수·인자.

import type { IncomingMessage, ServerResponse } from "node:http";
import { SECURITY_SCENARIOS, type AgentConnection, type SecurityScenario } from "@offchase/core";
import { agentVaultAbi } from "@offchase/hashkey-vault";
import { DocumentError, PDF_LIMIT } from "../offchain/documents.js";
import { ZodError } from "zod";
import { FlowError, type TradeEngine } from "./engine.js";
import { createWalletSessions } from "./walletSession.js";

export interface TradeServerDeps {
  engine: TradeEngine;
  corsOrigin?: string;
  heartbeatMs?: number;
  /** MetaMask 연결 정보 */
  wallet: { chainId: number; rpcUrl?: string; chainName: string; explorer?: string };
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function readBytes(req: IncomingMessage,limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) throw new HttpError(413,"TOO_LARGE","요청 크기 한도를 초과했습니다.");
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}
async function readJson(req: IncomingMessage,limit = 10000): Promise<Record<string, unknown>> {
  const body = (await readBytes(req,limit)).toString("utf8");
  try {
    const v = body ? (JSON.parse(body) as unknown) : {};
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "BAD_JSON", "body must be a JSON object");
  }
}

export function createTradeHandler(deps: TradeServerDeps) {
  const cors = deps.corsOrigin ?? "http://localhost:5173";
  const { engine } = deps;
  const sessions = createWalletSessions();
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": cors, "cache-control": "no-store" });
    res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  };
  const fail = (res: ServerResponse, status: number, code: string, message: string, details?: unknown) =>
    json(res, status, { error: { code, message, ...(details === undefined ? {} : { details }) } });

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const m = req.method ?? "GET";
      const is = (method: string, ...path: string[]) => m === method && p.length === path.length && path.every((x, i) => x === "*" || x === p[i]);

      const origin = req.headers.origin;
      if (origin && origin !== "http://" + req.headers.host && origin !== cors &&
          !(cors === "http://localhost:5173" && origin === "http://127.0.0.1:5173")) {
        return fail(res,403,"ORIGIN","허용되지 않은 브라우저 출처입니다.");
      }
      if (m === "OPTIONS") {
        res.writeHead(204, { "access-control-allow-origin": cors, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" });
        return void res.end();
      }
      if (is("GET", "health")) return json(res, 200, { ok: true });
      const sessionOrigin = !origin || origin === cors || (cors === "http://localhost:5173" && origin === "http://127.0.0.1:5173");
      const walletOrigin = origin ?? cors;
      const session = sessionOrigin ? sessions.read(req, origin) : null;
      if (is("GET", "api", "auth", "session")) {
        return json(res, 200, { session, mode: engine.mode, chainId: deps.wallet.chainId, chainName: deps.wallet.chainName });
      }
      if (p[0] === "api" && p[1] === "auth") {
        if (!sessionOrigin) throw new HttpError(403, "ORIGIN", "서비스에 등록된 주소에서 로그인하세요.");
        if (is("POST", "api", "auth", "challenge")) {
          const { address, chainId = deps.wallet.chainId } = await readJson(req);
          if (typeof chainId !== "number" || !Number.isSafeInteger(chainId) || chainId <= 0 ||
              (engine.mode === "live" && chainId !== deps.wallet.chainId)) {
            throw new HttpError(400, "WRONG_CHAIN", "MetaMask의 네트워크를 확인하세요.");
          }
          const challenge = typeof address === "string" ? sessions.challenge(address, walletOrigin, chainId) : null;
          if (!challenge) throw new HttpError(400, "BAD_CHALLENGE", "지갑 주소를 확인하고 다시 시도하세요.");
          return json(res, 200, challenge);
        }
        if (is("POST", "api", "auth", "verify")) {
          const { nonce, signature } = await readJson(req);
          const address = typeof nonce === "string" && typeof signature === "string" ? await sessions.verify(nonce, signature, walletOrigin) : null;
          if (!address) throw new HttpError(401, "BAD_SIGNATURE", "서명이 유효하지 않거나 만료되었습니다. 다시 로그인하세요.");
          if (engine.mode === "live" && (await engine.vaultOwner()).toLowerCase() !== address.toLowerCase()) {
            throw new HttpError(403, "WALLET_FORBIDDEN", "이 지갑은 커피의 신 Vault 관리자로 등록되어 있지 않습니다.");
          }
          if (!sessions.login(req, res, address, walletOrigin)) throw new HttpError(503, "SESSION_LIMIT", "잠시 후 다시 로그인하세요.");
          return json(res, 200, { address });
        }
        if (is("POST", "api", "auth", "logout")) {
          sessions.logout(req, res, walletOrigin);
          return json(res, 200, { ok: true });
        }
        throw new HttpError(404, "NOT_FOUND", "알 수 없는 로그인 요청입니다.");
      }
      if (p[0] === "api" && (engine.mode === "live" || p[1] === "onboarding") && !session) {
        throw new HttpError(401, "SIGN_IN_REQUIRED", "MetaMask로 로그인하세요.");
      }
      if (is("GET", "api", "onboarding")) return json(res, 200, await engine.onboarding());
      if (is("POST", "api", "onboarding", "deposit")) {
        const { amount } = await readJson(req);
        if (typeof amount !== "string") throw new HttpError(400, "BAD_AMOUNT", "USDC 금액을 입력하세요.");
        await engine.depositMock(amount);
        return json(res, 200, await engine.onboarding());
      }
      if (is("POST", "api", "onboarding", "agent")) {
        await engine.connectOnboardingAgent();
        return json(res, 200, await engine.onboarding());
      }
      if (is("POST", "api", "onboarding", "policy")) {
        const { maxPerPayment, dailyCap, totalCap, expiresAt } = await readJson(req);
        if (typeof maxPerPayment !== "string" || typeof dailyCap !== "string" || typeof totalCap !== "string" || typeof expiresAt !== "number") {
          throw new HttpError(400, "BAD_POLICY", "결제 한도와 유효 기간을 입력하세요.");
        }
        await engine.configureOnboarding({ maxPerPayment, dailyCap, totalCap, expiresAt });
        return json(res, 200, { ok: true });
      }
      const scope = url.searchParams.get("scope") === "operator" ? "operator" : "workspace";
      const buyer = session ? "buyer" : undefined;
      if (is("GET", "api", "view")) return json(res, 200, await engine.view(scope, scope === "workspace" && url.searchParams.get("presentation") !== "1" ? buyer : undefined));
      if (is("POST","api","documents")) {
        if ((req.headers["content-type"] ?? "").split(";")[0] !== "application/pdf") throw new HttpError(415,"TYPE","application/pdf 필요");
        await engine.upload(await readBytes(req,PDF_LIMIT),url.searchParams.get("name") ?? "invoice.pdf");
        return json(res,201,{ok:true});
      }
      if (is("POST","api","documents","sample","*")) {
        if (p[3] !== "normal" && p[3] !== "mismatch") throw new HttpError(400,"BAD_SAMPLE","알 수 없는 테스트 문서");
        await engine.upload(p[3],p[3] + ".pdf"); return json(res,201,{ok:true});
      }
      if (is("POST","api","documents","propose")) { await engine.propose(); return json(res,200,{ok:true}); }
      if (is("POST","api","documents","decide")) { await engine.decide(); return json(res,200,{ok:true}); }
      if (is("GET","api","documents","*")) {
        const pdf = await engine.store.original(p[2]!);
        res.writeHead(200,{"content-type":"application/pdf","content-disposition":"attachment; filename=invoice.pdf","cache-control":"no-store"});
        res.end(pdf); return;
      }
      if (is("GET","api","bundles","*")) return json(res,200,await engine.store.load(p[2]!));
      if (is("POST","api","verify")) {
        const data = await readJson(req,3*1024*1024);
        if (data.pdf !== undefined && typeof data.pdf !== "string") throw new HttpError(400,"BAD_PDF","PDF 인코딩 오류");
        const pdf = typeof data.pdf === "string" ? Buffer.from(data.pdf,"base64") : undefined;
        return json(res,200,await engine.verify(data.bundle,pdf));
      }
      if (is("GET", "api", "evidence")) return json(res, 200, await engine.evidence());
      if (is("GET", "api", "config")) {
        const v = (await engine.view()).vault!;
        return json(res, 200, { ...deps.wallet, vault: v.address, owner: v.owner, adminOnServer: v.adminOnServer, abi: agentVaultAbi });
      }
      if (is("POST", "api", "demo", "*")) {
        const s = p[2] as SecurityScenario;
        if (!SECURITY_SCENARIOS.includes(s)) throw new HttpError(404, "UNKNOWN_SCENARIO", `scenarios: ${SECURITY_SCENARIOS.join(", ")}`);
        await engine.run(s);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "workspace")) {
        const b = await readJson(req);
        if (b.company !== "buyer" && b.company !== "supplier") throw new HttpError(400, "BAD_INPUT", "company: buyer | supplier");
        await engine.setWorkspace(b.company);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "settings", "revocation-failure")) {
        const b = await readJson(req);
        await engine.setRevocationFailure(b.enabled === true);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "agents")) {
        await engine.connect((await readJson(req)) as unknown as AgentConnection, buyer);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "agents", "*", "report")) {
        await engine.report(p[2]!, buyer);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "agents", "*", "revoke")) {
        const b = await readJson(req);
        const tx = typeof b.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(b.txHash) ? b.txHash : undefined;
        await engine.revoke(p[2]!, tx, buyer);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "agents", "*", "rotate")) {
        const b = await readJson(req);
        const tx = typeof b.txHash === "string" && /^0x[0-9a-fA-F]{64}$/.test(b.txHash) ? b.txHash : undefined;
        await engine.rotate(p[2]!, tx, buyer);
        return json(res, 200, { ok: true });
      }
      if (is("POST", "api", "incidents", "*", "review")) {
        await engine.review(p[2]!, buyer);
        return json(res, 200, { ok: true });
      }
      if (is("GET", "api", "events")) return sse(req, res);
      throw new HttpError(404, "NOT_FOUND", `${m} ${url.pathname}`);
    } catch (e) {
      if (e instanceof HttpError) return fail(res, e.status, e.code, e.message);
      if (e instanceof DocumentError || e instanceof ZodError) return fail(res,422,"DOCUMENT_OR_POLICY",e.message);
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return fail(res,404,"NOT_FOUND","파일을 찾을 수 없습니다.");
      if (e instanceof FlowError) return fail(res, e.status, e.code, e.message, e.details);
      const name = (e as { errorName?: string }).errorName;
      if (name) return fail(res, 409, "CHAIN_REVERT", `contract reverted: ${name}`);
      console.error(e);
      return fail(res, 500, "INTERNAL", e instanceof Error ? e.message : String(e));
    }
  };

  function sse(req: IncomingMessage, res: ServerResponse) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "access-control-allow-origin": cors });
    res.write(": connected\n\n");
    const onChange = () => res.write("event: change\ndata: {}\n\n");
    engine.events.on("change", onChange);
    const hb = setInterval(() => res.write(": ping\n\n"), deps.heartbeatMs ?? 15_000);
    req.on("close", () => {
      clearInterval(hb);
      engine.events.off("change", onChange);
    });
  }
}
