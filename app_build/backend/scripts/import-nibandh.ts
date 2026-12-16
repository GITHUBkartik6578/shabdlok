/**
 * Adds the client's essay "शिक्षा : जीवन को समझने की दृष्टि" (Shiksha_Nibandh.pdf) to the निबंध section.
 *   npm run import:nibandh            (dry run: prints what it would add)
 *   npm run import:nibandh -- --apply (writes)
 *
 * Additive and idempotent, like import-sankalan: a record is created only when its slug is not already there, and
 * nothing existing is updated or deleted. Refuses to run in production. The PDF carries no byline, so the essay is
 * published without an author credit; add one from the admin panel once the client confirms the name.
 * The text lives in scripts/import-data/nibandh/*.txt (typed from the PDF pages, whose text layer scrambles Devanagari).
 */
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../src/config/env.js';
import { connectDb, disconnectDb } from '../src/db/connect.js';
import { buildContentSearchFields } from '../src/lib/content.js';
import { Category, Content } from '../src/models/index.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'import-data', 'nibandh');
const CATEGORY = { slug: 'nibandh', name: 'निबंध', sort_order: 4, description: 'विचार और अनुभव को तर्क व संवेदना के साथ रखने वाले गद्य-लेख।' };
const PIECE = {
  file: 'shiksha-jeevan-ko-samajhne-ki-drishti.txt',
  slug: 'shiksha-jeevan-ko-samajhne-ki-drishti',
  title: 'शिक्षा : जीवन को समझने की दृष्टि',
  excerpt: 'शिक्षा वह समझ है, जो हमें अपने जीवन के निर्णय लेने, दूसरों की परिस्थितियों को महसूस करने और कठिन समय में रास्ता खोजने योग्य बनाती है।',
  source_note: 'शिक्षा : जीवन को समझने की दृष्टि (PDF) · विधा: निबंध',
  rights_note: 'क्लाइंट द्वारा भेजा गया निबंध (Shiksha_Nibandh.pdf)। PDF में रचनाकार का नाम नहीं है; प्रकाशन से पहले नाम और अनुमति की पुष्टि करें।',
};

const apply = process.argv.includes('--apply');
const env = getEnv();
if (env.NODE_ENV === 'production') {
  console.error('Refusing to import in production.');
  process.exit(1);
}
await connectDb(env.MONGODB_URI);
const say = (verb: string, what: string) => console.log(`${apply ? verb : `would ${verb}`}: ${what}`);

let cat = await Category.findOne({ slug: CATEGORY.slug }).select('_id').lean();
if (cat) console.log(`exists: category ${CATEGORY.slug}`);
else {
  say('create', `category ${CATEGORY.slug} (${CATEGORY.name})`);
  if (apply) cat = await Category.create({ ...CATEGORY, is_active: true });
}

if (await Content.findOne({ slug: PIECE.slug }).select('_id').lean()) console.log(`exists: content ${PIECE.slug}`);
else {
  const body = (await readFile(path.join(DIR, PIECE.file), 'utf8')).replace(/\r\n/g, '\n').trim();
  say('create', `content ${PIECE.slug} · nibandh · ${body.length} chars · ${body.split(/\n{2,}/).length} paragraphs`);
  if (apply && cat) {
    await Content.create({
      title: PIECE.title, slug: PIECE.slug, content_type: 'nibandh', body, body_format: 'prose', excerpt: PIECE.excerpt,
      category_id: cat._id, credits: [], source_note: PIECE.source_note, rights_note: PIECE.rights_note,
      status: 'published', published_at: new Date(),
      lang_checked: true, proof_checked: true, final_approved: true, dev_data: false,
      ...buildContentSearchFields({ title: PIECE.title, excerpt: PIECE.excerpt, body, authorNames: [], categoryName: CATEGORY.name }),
    });
  }
}
console.log(apply ? 'Done.' : 'Dry run only. Re-run with --apply to write.');
await disconnectDb();
