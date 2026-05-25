/**
 * 서울 횡단보도 CSV → 모바일 앱 번들용 컴팩트 JSON.
 *
 * - lat/lng/id/주소/교차로명/자치구 컬럼명 자동 감지 (한/영 패턴).
 * - 객체 대신 튜플 배열 포맷으로 저장하여 파일 크기 최소화:
 *   [[id, gu, address, intersection, lat, lng], ...]
 * - 교차로명이 "-" 또는 빈 문자열이면 빈 문자열로 정규화 → 소비측 분기 간단.
 *
 * 실행: `pnpm --filter @workspace/scripts run build-crosswalks`
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../..");
const INPUT = resolve(REPO_ROOT, "서울_횡단보도_WGS84변환.csv");
const OUTPUT = resolve(REPO_ROOT, "artifacts/mobile/assets/crosswalks.json");

const LAT_PATTERNS = [/^위도$/, /^lat$/i, /^latitude$/i, /lat/i];
const LNG_PATTERNS = [/^경도$/, /^(lng|lon)$/i, /^longitude$/i, /(lng|lon|long)/i];
const ID_PATTERNS = [/^관리번호$/, /^id$/i, /^name$/i, /^순번$/];
const GU_PATTERNS = [/^자치구$/, /^gu$/i, /^district$/i];
const ADDRESS_PATTERNS = [/^주소$/, /^address$/i, /^addr$/i];
const INTERSECTION_PATTERNS = [/^교차로명$/, /^intersection$/i, /^crossing$/i];

/** UTF-8 BOM 처리 + 따옴표가 있는 CSV 셀 파싱. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') { inQuotes = false; }
      else { cur += c; }
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else { cur += c; }
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function pickColumn(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const i = headers.findIndex((h) => pat.test(h));
    if (i >= 0) return i;
  }
  return -1;
}

/** "-" / 공백 / 빈 값을 모두 ""로 정규화. */
function normalizeLabel(v: string | undefined): string {
  if (!v) return "";
  const t = v.trim();
  if (!t || t === "-") return "";
  return t;
}

/**
 * 교차로명에서 괄호 부분 제거. 한글/영문 괄호 모두 처리.
 * 예) "석탑프라자(경보)" → "석탑프라자", "논현지구대(연등)" → "논현지구대"
 * 괄호 제거 후 빈 문자열이 되면 빈 문자열 반환 (소비측이 그대로 falsy 분기).
 */
function stripParens(v: string): string {
  // ASCII () 및 전각 （） 모두 매칭. 비탐욕적으로 매칭하여 중첩 없는 일반적인 케이스 처리.
  return v.replace(/[(（][^)）]*[)）]/g, "").trim();
}

function main() {
  const raw = readFileSync(INPUT, "utf-8").replace(/^\uFEFF/, "");
  const lines = raw.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error(`CSV has no rows: ${INPUT}`);
  }
  const headers = parseCsvLine(lines[0]);

  const latIdx = pickColumn(headers, LAT_PATTERNS);
  const lngIdx = pickColumn(headers, LNG_PATTERNS);
  const idIdx = pickColumn(headers, ID_PATTERNS);
  const guIdx = pickColumn(headers, GU_PATTERNS);
  const addrIdx = pickColumn(headers, ADDRESS_PATTERNS);
  const interIdx = pickColumn(headers, INTERSECTION_PATTERNS);

  if (latIdx < 0 || lngIdx < 0) {
    throw new Error(
      `lat/lng 컬럼을 찾을 수 없습니다. headers=${headers.join(",")}`,
    );
  }
  console.log(
    `[detect] lat="${headers[latIdx]}" lng="${headers[lngIdx]}" id="${headers[idIdx] ?? ""}" gu="${headers[guIdx] ?? ""}" addr="${headers[addrIdx] ?? ""}" inter="${headers[interIdx] ?? ""}"`,
  );

  // 튜플: [id, gu, address, intersection, lat, lng]
  const rows: Array<[string, string, string, string, number, number]> = [];
  let skipped = 0;
  for (let r = 1; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r]);
    const lat = Number.parseFloat(cells[latIdx]);
    const lng = Number.parseFloat(cells[lngIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) { skipped++; continue; }
    if (lat < 33 || lat > 39 || lng < 124 || lng > 132) { skipped++; continue; }
    const id = idIdx >= 0 ? (cells[idIdx] || `${r}`) : `${r}`;
    const gu = guIdx >= 0 ? normalizeLabel(cells[guIdx]) : "";
    const address = addrIdx >= 0 ? normalizeLabel(cells[addrIdx]) : "";
    const intersection = interIdx >= 0 ? stripParens(normalizeLabel(cells[interIdx])) : "";
    rows.push([id, gu, address, intersection, lat, lng]);
  }

  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, JSON.stringify(rows));

  const bytes = readFileSync(OUTPUT).byteLength;
  console.log(
    `[done] rows=${rows.length} skipped=${skipped} bytes=${bytes} → ${OUTPUT}`,
  );
}

main();
