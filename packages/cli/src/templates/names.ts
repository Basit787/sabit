// Displays a canonical pattern in the `:param` form people expect in URLs.
export function displayPath(pattern: string): string {
  return pattern
    .replace(/\[\[\.\.\.(\w+)\]\]/g, "*$1?")
    .replace(/\[\.\.\.(\w+)\]/g, "*$1")
    .replace(/\[(\w+)\]/g, ":$1");
}

/*
 * Names derived from a resource folder such as `users` or `blog-posts`: `file` stem, `service` and `data`
 * variables, `entity` type (User) and lowercase `label` for messages.
 */
export interface ResourceNames {
  readonly file: string;
  readonly service: string;
  readonly data: string;
  readonly entity: string;
  readonly label: string;
}

export function resourceNames(folder: string): ResourceNames {
  const words = folder.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const safe = words.length > 0 ? words : ["resource"];
  const camel = safe
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0]?.toUpperCase() + w.slice(1).toLowerCase()))
    .join("");
  const singularWords = [...safe.slice(0, -1), singular(safe.at(-1) as string)];
  const entity = singularWords.map((w) => w[0]?.toUpperCase() + w.slice(1).toLowerCase()).join("");
  const identifier = (name: string) => (/^[0-9]/.test(name) ? `_${name}` : name);

  return {
    file: folder,
    service: identifier(`${camel}Service`),
    data: RESERVED.has(camel) ? `${camel}List` : identifier(camel),
    entity: identifier(entity),
    label: singularWords.join(" ").toLowerCase(),
  };
}

const RESERVED = new Set(
  "break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await".split(
    " ",
  ),
);

function singular(word: string): string {
  if (/ies$/i.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ss|us|is)$/i.test(word)) return word;
  if (/s$/i.test(word)) return word.slice(0, -1);

  return word;
}

export function capitalize(text: string): string {
  return text[0]?.toUpperCase() + text.slice(1);
}
