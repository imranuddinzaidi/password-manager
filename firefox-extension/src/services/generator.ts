import { randomBytes } from "../crypto/vault-crypto.js";

export function generatePassword(length = 20, options = { upper: true, lower: true, numbers: true, symbols: true, minDigits: 1, minSymbols: 1 }): string {
  if (!Number.isInteger(length) || length < 8 || length > 128) throw new Error("Password length must be 8–128.");
  const groups = [{ enabled: options.upper, values: "ABCDEFGHJKLMNPQRSTUVWXYZ" }, { enabled: options.lower, values: "abcdefghijkmnopqrstuvwxyz" }, { enabled: options.numbers, values: "23456789" }, { enabled: options.symbols, values: "!#$%&*+-=?@_" }].filter((group) => group.enabled);
  if (!groups.length) throw new Error("Choose at least one character set.");
  const chars = groups.map((group) => group.values).join(""); const output: string[] = [];
  for (let i = 0; i < options.minDigits; i++) output.push(pick("23456789")); for (let i = 0; i < options.minSymbols; i++) output.push(pick("!#$%&*+-=?@_"));
  while (output.length < length) output.push(pick(chars)); for (let i = output.length - 1; i > 0; i--) { const j = uniform(i + 1); [output[i], output[j]] = [output[j]!, output[i]!]; } return output.join("");
}
const WORDS = ["amber", "anchor", "apricot", "bamboo", "cinder", "cobalt", "dawn", "ember", "falcon", "garden", "harbor", "indigo", "juniper", "lantern", "meadow", "orbit", "piano", "quartz", "raven", "saffron", "thistle", "velvet", "willow", "zephyr"];
const DIGITS = "23456789";
const SYMBOLS = "!#$%&*+-=?@_";
export function generatePassphrase(options: { words: number; separator: string; capitalize: boolean; includeDigit: boolean; includeSymbol: boolean }): string {
  const { words, separator, capitalize, includeDigit, includeSymbol } = options;
  if (!Number.isInteger(words) || words < 3 || words > 12 || separator.length > 4) throw new Error("Invalid passphrase options.");
  const result = Array.from({ length: words }, () => { const word = pick(WORDS); return capitalize ? `${word[0]!.toUpperCase()}${word.slice(1)}` : word; });
  if (includeDigit) result.push(pick(DIGITS));
  if (includeSymbol) result.push(pick(SYMBOLS));
  return result.join(separator);
}
function pick(chars: string[]): string; function pick(chars: string): string; function pick(chars: string[] | string): string { return chars[uniform(chars.length)]!; }
function uniform(max: number): number { const cutoff = 256 - (256 % max); let value = 0; do { value = randomBytes(1)[0]!; } while (value >= cutoff); return value % max; }
