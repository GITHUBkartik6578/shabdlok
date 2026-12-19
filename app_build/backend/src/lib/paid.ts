/**
 * What a visitor who has not paid may see of a paid work. Every public path goes through these functions,
 * so the full text of a paid work never leaves the server for an unpaid reader.
 */

export const DEFAULT_PRICE_INR = 29;

interface PaidFields {
  body: string;
  body_format: 'verse' | 'prose';
  excerpt: string;
  is_paid?: boolean | null;
}

/** The free opening: never more than about a quarter of the work. */
export function paidPreview(body: string, format: 'verse' | 'prose'): string {
  if (format === 'verse') {
    const lines = body.split('\n');
    const total = lines.filter((l) => l.trim()).length;
    const take = Math.max(1, Math.min(4, Math.floor(total / 4)));
    const out: string[] = [];
    let seen = 0;
    for (const line of lines) {
      if (line.trim()) {
        if (seen === take) break;
        seen += 1;
      }
      out.push(line);
    }
    return out.join('\n').trim();
  }
  const chars = [...body];
  const limit = Math.min(400, Math.floor(chars.length / 4));
  const cut = chars.slice(0, limit).join('');
  const space = cut.search(/\s\S*$/);
  return `${(space > 0 ? cut.slice(0, space) : cut).trim()}…`;
}

/**
 * The excerpt is written by an editor, but one made from a submission is simply the first 200 characters.
 * For a short paid work that would give most of it away, so the preview is used instead.
 */
export function publicExcerpt(c: PaidFields): string {
  if (!c.is_paid || [...c.excerpt].length <= [...c.body].length * 0.4) return c.excerpt;
  return paidPreview(c.body, c.body_format).slice(0, 300);
}

/** The text that search may match on. Otherwise a search could be used to read a paid work piece by piece. */
export function searchableBody(c: Pick<PaidFields, 'body' | 'body_format' | 'is_paid'>): string {
  return c.is_paid ? paidPreview(c.body, c.body_format) : c.body;
}

export const readMinutes = (body: string) => Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 180));
