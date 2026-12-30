import { FileStore, readCandidates, writeSafe } from './storage';

/** The login kept on this phone. The password itself is never stored, only a scramble of it. */
export interface Account {
  name: string;
  salt: string;
  hash: string;
  signedIn: boolean;
}

const FILE = 'account.json';
const ROUNDS = 1000;

const PRIMES = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** SHA-256 of a text, as hex. Written out here because the app has no library for it. */
export function sha256(text: string): string {
  const bytes: number[] = [];
  // As UTF-8: every %XX that the encoder writes is one byte of it.
  const utf8 = encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));
  const bits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bits / 2 ** (i * 8)) & 0xff);

  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array<number>(64).fill(0);
  const turn = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let start = 0; start < bytes.length; start += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) {
        const at = start + i * 4;
        w[i] = (bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!;
      } else {
        const a = w[i - 15]!;
        const b = w[i - 2]!;
        w[i] = (w[i - 16]! + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7]! + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10))) | 0;
      }
    }
    let [a, b, c, d, e, f, g, last] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const one = (last + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + PRIMES[i]! + w[i]!) | 0;
      const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [last, g, f, e, d, c, b, a] = [g, f, e, (d + one) | 0, c, b, a, (one + two) | 0];
    }
    [a, b, c, d, e, f, g, last].forEach((v, i) => (h[i] = (h[i]! + v) | 0));
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Scrambled many times over with a random salt, so that guessing from the file is slower. */
function scramble(password: string, salt: string): string {
  let out = sha256(`${salt}:${password}`);
  for (let i = 1; i < ROUNDS; i++) out = sha256(`${out}:${salt}`);
  return out;
}

/** What is wrong with a new name and password, in words for the person, or null if nothing is. */
export function newAccountProblem(name: string, password: string, again: string): string | null {
  if (name.trim().length < 3 || name.trim().length > 20) return 'Pick a username of 3 to 20 characters.';
  if (password.length < 6) return 'Use a password of at least 6 characters.';
  if (password !== again) return 'The two passwords are not the same.';
  return null;
}

export class AccountStore {
  constructor(private fs: FileStore, private random: () => number = Math.random) {}

  load(): Account | null {
    const { values } = readCandidates(this.fs, FILE, (text) => {
      const a = JSON.parse(text) as Account;
      if (typeof a.name !== 'string' || typeof a.hash !== 'string' || typeof a.salt !== 'string') throw new Error('Damaged account');
      return a;
    });
    return values[0] ?? null;
  }

  private save(account: Account) {
    writeSafe(this.fs, FILE, JSON.stringify(account));
  }

  create(name: string, password: string): void {
    const salt = Array.from({ length: 16 }, () => Math.floor(this.random() * 16).toString(16)).join('');
    this.save({ name: name.trim(), salt, hash: scramble(password, salt), signedIn: true });
  }

  /** True if the name and password are right. The name may be typed with any capitals. */
  signIn(name: string, password: string): boolean {
    const account = this.load();
    if (!account || name.trim().toLowerCase() !== account.name.toLowerCase()) return false;
    if (scramble(password, account.salt) !== account.hash) return false;
    this.save({ ...account, signedIn: true });
    return true;
  }

  signOut(): void {
    const account = this.load();
    if (account) this.save({ ...account, signedIn: false });
  }

  /** Forgets the login and nothing else: projects and media stay. */
  remove(): void {
    for (const path of [FILE, `${FILE}.tmp`, `${FILE}.bak`]) if (this.fs.exists(path)) this.fs.remove(path);
  }
}
