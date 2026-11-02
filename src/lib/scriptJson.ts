/**
 * JSON inside a `<script>` tag, escaped for the one character that ends it.
 *
 * `JSON.stringify` is not safe in an HTML script context: a payload holding
 * `</script>` closes the element early and everything after it is parsed as
 * markup, so a string that merely mentions a closing tag becomes a hole in the
 * document. Escaping `<` as `\u003c` keeps the JSON byte-identical when parsed
 * and makes it impossible for a value to end the tag.
 *
 * The structured data on the landing page is written this way, so a translation
 * or an operator edit cannot turn an FAQ answer into markup.
 */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
