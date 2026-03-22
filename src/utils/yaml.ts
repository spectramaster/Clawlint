import { parse, stringify } from 'yaml';

/** Parse a YAML string into a JavaScript object. */
export function parseYaml(content: string): unknown {
  return parse(content);
}

/** Stringify a JavaScript object into a YAML string. */
export function stringifyYaml(data: unknown): string {
  return stringify(data as Record<string, unknown>);
}
