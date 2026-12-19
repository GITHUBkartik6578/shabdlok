import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Types } from 'mongoose';
import type { Env } from '../config/env.js';
import { Purchase, Reader } from '../models/index.js';

export const READER_COOKIE = 'sl.reader';
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
// No 0/O, 1/I/L or U: the code is read aloud and typed by hand.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newAccessCode(): string {
  let out = '';
  while (out.length < 16) {
    for (const b of randomBytes(24)) {
      // Rejection sampling keeps every letter equally likely.
      if (out.length < 16 && b < 256 - (256 % ALPHABET.length)) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out.match(/.{4}/g)!.join('-');
}

/** Spaces, dashes and lower case do not matter when a reader types the code. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return raw.length === 16 ? raw.match(/.{4}/g)!.join('-') : null;
}

export const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');

export function cookieCode(req: Request): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === READER_COOKIE) return normalizeCode(rest.join('='));
  }
  return null;
}

export function setReaderCookie(res: Response, env: Env, code: string) {
  res.cookie(READER_COOKIE, code, { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', maxAge: ONE_YEAR_MS, path: '/' });
}

export async function readerFor(code: string | null): Promise<Types.ObjectId | null> {
  if (!code) return null;
  const r = await Reader.findOne({ code_hash: hashCode(code) }).select('_id').lean();
  return r ? (r._id as Types.ObjectId) : null;
}

export async function hasPurchased(req: Request, contentId: Types.ObjectId): Promise<boolean> {
  const reader = await readerFor(cookieCode(req));
  if (!reader) return false;
  return Boolean(await Purchase.exists({ reader_id: reader, content_id: contentId, status: 'paid' }));
}
