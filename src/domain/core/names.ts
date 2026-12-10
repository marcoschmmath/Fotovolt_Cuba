export const MAX_NAME_LENGTH = 100;

export function limitName(name: string, max = MAX_NAME_LENGTH): string {
  // No cortar por la mitad un par UTF-16 (por ejemplo, un emoji).
  return name.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
}

export function copyName(name: string): string {
  const suffix = ' (copia)';
  const base = name.replace(/(?: \(copia\))+$/u, '');
  return limitName(base, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix;
}
