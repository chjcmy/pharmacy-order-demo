export function packageUnits(value: string | null): string[] {
  if (!value) return [];

  const units = new Set<string>();
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if ("([{（［【".includes(character)) depth++;
    if (")]}）］】".includes(character)) depth = Math.max(0, depth - 1);
    if (depth === 0 && ",，;；\r\n".includes(character)) {
      units.add(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  units.add(value.slice(start).trim());
  units.delete("");
  return [...units];
}
