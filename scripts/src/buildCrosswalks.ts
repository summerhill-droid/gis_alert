/**
 * 서울 횡단보도 CSV → 모바일 앱 번들용 컴팩트 JSON.
 *
 * - lat/lng 컬럼명 자동 감지 (위도/경도, lat/lng, latitude/longitude 등).
 * - 이름 컬럼 자동 감지 (관리번호, name, id 우선순위).
 * - 객체 대신 배열-of-배열 포맷으로 저장하여 파일 크기 최소화: [[id, name, lat, lng], ...].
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
const NAME_PATTERNS = [/^횡단보도종류$/, /^name$/i, /^자치구$/, /^관리번호$/];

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
  const nameIdx = pickColumn(headers, NAME_PATTERNS);
  const guIdx = headers.findIndex((h) => h === "자치구");

  if (latIdx < 0 || lngIdx < 0) {
    throw new Error(
      `lat/lng 컬럼을 찾을 수 없습니다. headers=${headers.join(",")}`,
    );
  }
  console.log(
    `[detect] lat="${headers[latIdx]}" lng="${headers[lngIdx]}" id="${headers[idIdx] ?? ""}" name="${headers[nameIdx] ?? ""}" gu="${headers[guIdx] ?? ""}"`,
  );

  const rows: Array<[string, string, number, number]> = [];
  let skipped = 0;
  for (let r = 1; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r]);
    const lat = Number.parseFloat(cells[latIdx]);
    const lng = Number.parseFloat(cells[lngIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      skipped++;
      continue;
    }
    if (lat < 33 || lat > 39 || lng < 124 || lng > 132) {
      skipped++;
      continue;
    }
    const id = idIdx >= 0 ? (cells[idIdx] || `${r}`) : `${r}`;
    const namePart = nameIdx >= 0 ? cells[nameIdx] : "";
    const gu = guIdx >= 0 ? cells[guIdx] : "";
    const name = [gu, namePart].filter(Boolean).join(" ") || id;
    rows.push([id, name, lat, lng]);
  }

  mkdirSync(dirname(OUTPUT), { recursive: true });
  // 사람이 읽기 어려워도 번들 크기 우선: 줄바꿈 없이 한 줄로.
  writeFileSync(OUTPUT, JSON.stringify(rows));

  const bytes = readFileSync(OUTPUT).byteLength;
  console.log(
    `[done] rows=${rows.length} skipped=${skipped} bytes=${bytes} → ${OUTPUT}`,
  );
}

main();
