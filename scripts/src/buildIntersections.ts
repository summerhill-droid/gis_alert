/**
 * 서울 교차로 위치정보 XLSX → 모바일 앱 번들용 JSON.
 *
 * 입력 컬럼:
 *   - 교차로 ID (itstId)
 *   - 교차로명 (itstNm)
 *   - 위도 (Latitude)
 *   - 경도 (Longitude)
 *
 * 출력 튜플: [itstId, name, lat, lng]
 *
 * 실행: `pnpm --filter @workspace/scripts run build-intersections`
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import pkg from "xlsx";
const { readFile: readXlsxFile, utils: xlsxUtils } = pkg;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../..");
const INPUT = resolve(REPO_ROOT, "서울시_교차로_위치정보_리스트.xlsx");
const OUTPUT = resolve(REPO_ROOT, "artifacts/mobile/assets/intersections.json");

const ID_PATTERNS = [/itstId/i, /교차로\s*ID/];
const NAME_PATTERNS = [/itstNm/i, /교차로명/];
const LAT_PATTERNS = [/^위도/, /latitude/i, /^lat$/i];
const LNG_PATTERNS = [/^경도/, /longitude/i, /^(lng|lon)$/i];

function pickKey(headers: string[], patterns: RegExp[]): string | undefined {
  for (const pat of patterns) {
    const h = headers.find((k) => pat.test(k));
    if (h) return h;
  }
  return undefined;
}

function toNum(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number.parseFloat(v.trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function main() {
  const wb = readXlsxFile(INPUT);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = xlsxUtils.sheet_to_json<Record<string, unknown>>(ws, { defval: null });
  if (!rows.length) throw new Error(`XLSX has no rows: ${INPUT}`);

  const headers = Object.keys(rows[0]);
  const idKey = pickKey(headers, ID_PATTERNS);
  const nameKey = pickKey(headers, NAME_PATTERNS);
  const latKey = pickKey(headers, LAT_PATTERNS);
  const lngKey = pickKey(headers, LNG_PATTERNS);

  if (!idKey || !latKey || !lngKey) {
    throw new Error(
      `필수 컬럼을 찾을 수 없습니다. headers=${headers.join(",")}`,
    );
  }
  console.log(
    `[detect] id="${idKey}" name="${nameKey ?? ""}" lat="${latKey}" lng="${lngKey}"`,
  );

  // [itstId, name, lat, lng]
  const out: Array<[string, string, number, number]> = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const r of rows) {
    const id = toStr(r[idKey]);
    const lat = toNum(r[latKey]);
    const lng = toNum(r[lngKey]);
    if (!id || lat === undefined || lng === undefined) { skipped++; continue; }
    if (lat < 33 || lat > 39 || lng < 124 || lng > 132) { skipped++; continue; }
    if (seen.has(id)) { skipped++; continue; }
    seen.add(id);
    const name = nameKey ? toStr(r[nameKey]) : "";
    out.push([id, name, lat, lng]);
  }

  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, JSON.stringify(out));
  const bytes = readFileSync(OUTPUT).byteLength;
  console.log(
    `[done] rows=${out.length} skipped=${skipped} bytes=${bytes} → ${OUTPUT}`,
  );
}

main();
