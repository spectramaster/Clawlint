import JSON5 from 'json5';

/** Parse a JSON5 string (OpenClaw config format) into a JavaScript object. */
export function parseJson5(content: string): unknown {
  return JSON5.parse(content);
}

/** Stringify a JavaScript object into a JSON5 string. */
export function stringifyJson5(data: unknown, indent = 2): string {
  return JSON5.stringify(data, null, indent);
}
