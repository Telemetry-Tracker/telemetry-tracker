const WIDTH = 100;
const TOP = 2;
const BOTTOM = 30;

export function sparklinePaths(values: (number | null)[]): { line: string; area: string } {
  const finite = values.filter((value): value is number => value != null && Number.isFinite(value));
  if (!finite.some((value) => value > 0)) return { line: "", area: "" };
  const max = Math.max(...finite);
  const min = Math.min(0, ...finite);
  const step = WIDTH / Math.max(1, values.length - 1);
  const lines: string[] = [];
  const areas: string[] = [];
  let points: string[] = [];
  let first = 0;
  let last = 0;

  function endSegment() {
    if (!points.length) return;
    const segment = `M${points.join("L")}`;
    lines.push(segment);
    areas.push(`${segment}L${last},${BOTTOM}L${first},${BOTTOM}Z`);
    points = [];
  }

  values.forEach((value, index) => {
    if (value == null || !Number.isFinite(value)) {
      endSegment();
      return;
    }
    const x = index * step;
    const y = BOTTOM - ((value - min) / (max - min)) * (BOTTOM - TOP);
    if (!points.length) first = x;
    last = x;
    points.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  });
  endSegment();
  return { line: lines.join(" "), area: areas.join(" ") };
}
