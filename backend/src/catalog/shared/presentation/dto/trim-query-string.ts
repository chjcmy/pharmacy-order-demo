export function trimQueryString({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim() : value;
}
