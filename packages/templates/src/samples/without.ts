/** A copy of `document` without what `keys` name: how a "missing optional" sample is made from a full one. */
export function without<T extends object>(document: T, ...keys: (keyof T)[]): T {
  const copy = { ...document };
  for (const key of keys) Reflect.deleteProperty(copy, key);
  return copy;
}
