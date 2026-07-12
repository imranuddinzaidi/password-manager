import { CryptoService } from "./crypto-service.js";

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const NUMBER = "23456789";
const SYMBOL = "!#$%&*+-=?@_";
const WORDS = ["amber", "anchor", "apricot", "birch", "cinder", "cobalt", "comet", "coral", "dawn", "ember", "fern", "glacier", "harbor", "indigo", "juniper", "lilac", "meadow", "nectar", "orbit", "pebble", "quartz", "raven", "saffron", "timber", "velvet", "willow"] as const;

function randomIndex(crypto: CryptoService, upperExclusive: number): number {
  const limit = 256 - (256 % upperExclusive);
  for (;;) { const byte = crypto.randomBytes(1)[0]!; if (byte < limit) return byte % upperExclusive; }
}
function shuffle(crypto: CryptoService, values: string[]): string[] { for (let index = values.length - 1; index > 0; index--) { const target = randomIndex(crypto, index + 1); [values[index], values[target]] = [values[target]!, values[index]!]; } return values; }

export async function generatePassword(options: { length: number; uppercase: boolean; lowercase: boolean; numbers: boolean; symbols: boolean; minimumDigits: number; minimumSymbols: number }): Promise<string> {
  const crypto = new CryptoService(); await crypto.ready();
  if (!Number.isSafeInteger(options.length) || options.length < 8 || options.length > 128 || options.minimumDigits < 0 || options.minimumSymbols < 0 || options.minimumDigits + options.minimumSymbols > options.length) throw new Error("Invalid password generator options.");
  const groups = [options.uppercase ? UPPER : "", options.lowercase ? LOWER : "", options.numbers ? NUMBER : "", options.symbols ? SYMBOL : ""].filter(Boolean);
  if (!groups.length) throw new Error("Select at least one character set.");
  if (options.minimumDigits > 0 && !options.numbers || options.minimumSymbols > 0 && !options.symbols) throw new Error("Minimum character requirements need their character sets enabled.");
  const output: string[] = []; for (let index = 0; index < options.minimumDigits; index++) output.push(NUMBER[randomIndex(crypto, NUMBER.length)]!); for (let index = 0; index < options.minimumSymbols; index++) output.push(SYMBOL[randomIndex(crypto, SYMBOL.length)]!);
  const alphabet = groups.join(""); while (output.length < options.length) output.push(alphabet[randomIndex(crypto, alphabet.length)]!);
  return shuffle(crypto, output).join("");
}

export async function generatePassphrase(options: { words: number; separator: string; capitalize: boolean; includeDigit: boolean; includeSymbol: boolean }): Promise<string> {
  const crypto = new CryptoService(); await crypto.ready(); if (!Number.isSafeInteger(options.words) || options.words < 3 || options.words > 12 || options.separator.length > 4) throw new Error("Invalid passphrase options.");
  const result = Array.from({ length: options.words }, () => { const word = WORDS[randomIndex(crypto, WORDS.length)]!; return options.capitalize ? `${word[0]!.toUpperCase()}${word.slice(1)}` : word; });
  if (options.includeDigit) result.push(NUMBER[randomIndex(crypto, NUMBER.length)]!); if (options.includeSymbol) result.push(SYMBOL[randomIndex(crypto, SYMBOL.length)]!);
  return result.join(options.separator);
}
