import { neon } from '@neondatabase/serverless';
import Anthropic from '@anthropic-ai/sdk';

/**
 * Seed one city's landmarks from Wikidata and Wikimedia Commons.
 *
 * WHY THIS EXISTS
 *
 * Google's terms let us keep a place id and essentially nothing else, so every
 * card is rented: fetched for the moment it is on screen, then forgotten, and
 * paid for again next time. That is the right trade for a restaurant, whose
 * details move and whose photographs belong to its owner.
 *
 * A landmark is the opposite. It does not change, and Wikidata and Commons
 * publish it under licences that explicitly permit storage and redistribution
 * with attribution. So the famous half of a city can be owned outright: no
 * lookup, no per request cost, no caching question, and a photograph that is
 * actually of the thing rather than of its car park.
 *
 * WHAT IS STILL RENTED
 *
 * Opening hours. They are the one fact here that goes stale and the one the
 * product promises, so a seeded card is still checked against the live
 * provider at deal time. Owning the description and the photograph does not
 * mean guessing at the gate times.
 *
 * Run: npx tsx --env-file=.env.local scripts/seed-landmarks.mjs "Geneva, Switzerland" Q71
 */

const SPARQL = 'https://query.wikidata.org/sparql';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const WIKIDATA_ENTITY = 'https://www.wikidata.org/wiki/Special:EntityData';

// Wikidata asks for a descriptive agent with contact details, and refuses
// generic ones. This is a courtesy that costs nothing and gets us served.
const AGENT = 'DriftTravelApp/1.0 (https://drift-api-cyan.vercel.app; hello@drift.app)';

const LIMIT = 30;

/**
 * What counts as somewhere worth seeing.
 *
 * Broad on purpose, because the ranking does the real work: asking for every
 * museum, monument, church, park, bridge and tourist attraction in the city
 * and then taking the most written about thirty gives a better list than any
 * hand written type filter, and it works the same way in every city.
 */
const TYPES = [
  'Q570116', // tourist attraction
  'Q33506', // museum
  'Q4989906', // monument
  'Q16970', // church building
  'Q22698', // park
  'Q12280', // bridge
  'Q23413', // castle
  'Q41176', // building
  'Q839954', // archaeological site
  'Q207694', // art museum
];

/** Wikidata type to one of the app's categories. */
function categoryFor(types) {
  if (types.includes('Q33506') || types.includes('Q207694')) return 'activity';
  if (types.includes('Q22698')) return 'activity';
  return 'landmark';
}

async function sparql(query) {
  const url = `${SPARQL}?format=json&query=${encodeURIComponent(query)}`;
  const response = await fetch(url, { headers: { 'User-Agent': AGENT, Accept: 'application/sparql-results+json' } });
  if (!response.ok) throw new Error(`Wikidata ${response.status}: ${await response.text()}`);
  return response.json();
}

/**
 * The city's landmarks, most written about first.
 *
 * Sitelinks is the count of Wikipedias with an article about the item, which
 * is the closest thing to an honest notability signal that does not need a
 * model and does not encode one country's idea of importance.
 *
 * P131 is "located in the administrative territorial entity", walked
 * transitively so that something in a district of the city still counts.
 */
function landmarkQuery(cityQid) {
  const types = TYPES.map((t) => `wd:${t}`).join(' ');
  return `
    SELECT ?item ?itemLabel ?itemDescription ?image ?coord ?sitelinks
           (GROUP_CONCAT(DISTINCT STRAFTER(STR(?type), "entity/"); separator=",") AS ?types)
    WHERE {
      VALUES ?wanted { ${types} }
      ?item wdt:P31/wdt:P279* ?wanted .
      ?item wdt:P131* wd:${cityQid} .
      ?item wdt:P18 ?image .
      ?item wdt:P625 ?coord .
      ?item wikibase:sitelinks ?sitelinks .
      ?item wdt:P31 ?type .
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    }
    GROUP BY ?item ?itemLabel ?itemDescription ?image ?coord ?sitelinks
    ORDER BY DESC(?sitelinks)
    LIMIT ${LIMIT}
  `;
}

/** "Point(6.14 46.20)" as numbers. */
function parseCoord(literal) {
  const match = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(literal ?? '');
  if (!match) return { latitude: null, longitude: null };
  return { longitude: Number(match[1]), latitude: Number(match[2]) };
}

/**
 * The licence and credit for one Commons file.
 *
 * This is the part that makes the row legal to keep, so a file whose licence
 * cannot be read is skipped rather than stored hopefully. Commons returns the
 * artist as HTML, because it is a link, and it is flattened to text here: an
 * attribution nobody can read is not an attribution.
 */
async function commonsCredit(fileUrl) {
  const title = decodeURIComponent(fileUrl.split('/').pop() ?? '');
  if (!title) return null;

  const url = `${COMMONS}?action=query&format=json&origin=*&titles=${encodeURIComponent(
    `File:${title}`
  )}&prop=imageinfo&iiprop=url|extmetadata`;

  const response = await fetch(url, { headers: { 'User-Agent': AGENT } });
  if (!response.ok) return null;

  const body = await response.json();
  const pages = body?.query?.pages ?? {};
  const page = Object.values(pages)[0];
  const info = page?.imageinfo?.[0];
  if (!info) return null;

  const meta = info.extmetadata ?? {};
  const strip = (html) =>
    String(html ?? '')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const licence = strip(meta.LicenseShortName?.value);
  const artist = strip(meta.Artist?.value) || strip(meta.Credit?.value);
  if (!licence) return null;

  return {
    photoUrl: info.url,
    photoSourceUrl: info.descriptionurl ?? null,
    photoLicense: licence,
    photoAttribution: artist ? `${artist} / ${licence}` : licence,
  };
}

/**
 * One model call for all thirty descriptions.
 *
 * Per place would be thirty round trips to say thirty sentences, and the model
 * writes a better set when it can see the set: it stops calling everything
 * historic once it has already called three things historic.
 */
async function describe(places) {
  const client = new Anthropic();
  const model = process.env.ANTHROPIC_MODEL?.trim() || 'claude-haiku-4-5';

  const list = places
    .map((p, i) => `${i + 1}. ${p.name}${p.blurb ? ` (${p.blurb})` : ''}`)
    .join('\n');

  const message = await client.messages.create({
    model,
    max_tokens: 2000,
    system: [
      'You write one line about a place for a travel app called Drift.',
      '',
      'A line is specific to that place and could not be said of a second one.',
      '"Gothic cathedral you can climb for the whole city" is the bar.',
      '"A beautiful historic landmark" is not: it is true everywhere and so',
      'says nothing.',
      '',
      'Ninety characters or fewer. Plain and short. Never invent a detail to',
      'make a line more specific, and never use an em dash.',
      '',
      'Answer as a JSON array of strings and nothing else, one per numbered',
      'place, in the same order.',
    ].join('\n'),
    messages: [{ role: 'user', content: list }],
  });

  const text = message.content.find((block) => block.type === 'text')?.text ?? '[]';
  const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);

  let lines = [];
  try {
    lines = JSON.parse(json);
  } catch {
    console.error('could not parse descriptions, falling back to Wikidata blurbs');
  }

  return { lines, usage: message.usage, model };
}

async function main() {
  const destination = process.argv[2];
  const cityQid = process.argv[3];
  if (!destination || !cityQid) {
    throw new Error('usage: seed-landmarks.mjs "Geneva, Switzerland" Q71');
  }

  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL_UNPOOLED is not set');
  const sql = neon(url);

  console.log(`querying Wikidata for ${destination} (${cityQid})`);
  const result = await sparql(landmarkQuery(cityQid));
  const rows = result.results.bindings;
  console.log(`  ${rows.length} candidates`);

  const places = rows.map((row) => {
    const { latitude, longitude } = parseCoord(row.coord?.value);
    return {
      wikidataId: row.item.value.split('/').pop(),
      name: row.itemLabel?.value ?? '',
      blurb: row.itemDescription?.value ?? '',
      image: row.image?.value ?? null,
      sitelinks: Number(row.sitelinks?.value ?? 0),
      category: categoryFor((row.types?.value ?? '').split(',')),
      latitude,
      longitude,
    };
  });

  console.log('fetching Commons licences');
  let withPhoto = 0;
  for (const place of places) {
    if (!place.image) continue;
    try {
      const credit = await commonsCredit(place.image);
      if (credit) {
        Object.assign(place, credit);
        withPhoto += 1;
      }
    } catch (error) {
      console.error(`  ${place.name}: ${error.message}`);
    }
    // Commons is a courtesy of the Wikimedia Foundation, not a product we buy.
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  console.log(`  ${withPhoto} of ${places.length} have a usable licensed photo`);

  console.log('writing descriptions');
  const { lines, usage, model } = await describe(places);
  places.forEach((place, i) => {
    place.description = (lines[i] ?? place.blurb ?? '').slice(0, 200);
  });

  console.log('storing');
  let stored = 0;
  for (const place of places) {
    await sql.query(
      `INSERT INTO seeded_places
         (id, wikidata_id, destination, name, category, area, latitude, longitude,
          description, photo_url, photo_license, photo_attribution, photo_source_url, sitelinks)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (wikidata_id) DO UPDATE SET
         description = excluded.description,
         photo_url = excluded.photo_url,
         photo_license = excluded.photo_license,
         photo_attribution = excluded.photo_attribution,
         photo_source_url = excluded.photo_source_url,
         sitelinks = excluded.sitelinks`,
      [
        `seed_${place.wikidataId.toLowerCase()}`,
        place.wikidataId,
        destination.toLowerCase(),
        place.name,
        place.category,
        '',
        place.latitude,
        place.longitude,
        place.description,
        place.photoUrl ?? null,
        place.photoLicense ?? null,
        place.photoAttribution ?? null,
        place.photoSourceUrl ?? null,
        place.sitelinks,
      ]
    );
    stored += 1;
  }

  // Haiku list pricing, so the number below is what this cost to run.
  const cost = (usage.input_tokens / 1e6) * 1 + (usage.output_tokens / 1e6) * 5;

  console.log('');
  console.log(`stored ${stored} landmarks for ${destination}`);
  console.log(`photos: ${withPhoto}/${places.length} licensed and usable`);
  console.log(
    `model: ${model}, ${usage.input_tokens} in, ${usage.output_tokens} out, $${cost.toFixed(4)}`
  );
  console.log('');
  for (const place of places.slice(0, 8)) {
    console.log(`  ${place.name} (${place.sitelinks} wikis)`);
    console.log(`    ${place.description}`);
    console.log(`    ${place.photoLicense ?? 'NO PHOTO'}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
