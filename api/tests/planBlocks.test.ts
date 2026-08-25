import assert from 'node:assert/strict';
import { test } from 'node:test';

import { modelBlockSchema } from '../src/lib/planBlocks';
import { ARRANGE_TOOLS, SUGGEST_TOOLS } from '../src/lib/planPrompt';

/**
 * The model may only be required to send what the model can actually send.
 *
 * The emit tool's JSON Schema is the whole of what the model is allowed to
 * produce: it sets `additionalProperties: false`, so a field the tool does not
 * name cannot appear in a block no matter what the prompt says. If the zod
 * schema on the receiving side requires such a field, every block fails to
 * parse and is dropped, silently, because dropping is how the gate is supposed
 * to behave when a block is malformed.
 *
 * That combination emptied an entire hand once: eight verified places came
 * back as no cards at all, because `photoRef` was required by zod and absent
 * from the tool schema. The failure looked like the model refusing to emit
 * cards, which is a much more interesting bug than the one it was.
 *
 * These tests parse a block containing exactly what the tool permits and
 * nothing more, which is the shape a well behaved model actually sends.
 */

/** The property names an emit tool actually offers the model for a block type. */
function toolProperties(tools: { name: string; input_schema: unknown }[], blockType: string) {
  const emit = tools.find((tool) => tool.name === 'emit_blocks');
  assert.ok(emit, 'emit_blocks is missing from the tool list');

  const schema = emit.input_schema as {
    properties: { blocks: { items: { anyOf: { properties: Record<string, unknown> }[] } } };
  };
  const variant = schema.properties.blocks.items.anyOf.find(
    (option) => (option.properties.t as { const?: string })?.const === blockType
  );
  assert.ok(variant, `${blockType} is missing from the emit_blocks schema`);
  return Object.keys(variant.properties);
}

test('a suggestionCard with only the fields the tool offers is accepted', () => {
  const offered = toolProperties(SUGGEST_TOOLS, 'suggestionCard');
  assert.ok(!offered.includes('photoRef'), 'the model cannot know a photo reference');

  const parsed = modelBlockSchema.safeParse({
    t: 'suggestionCard',
    id: 'c1',
    placeId: 'stub_kyoto_kissa',
    name: 'Kissa Master',
    description: 'Dim old kissaten where the coffee is siphon brewed to order.',
    area: 'Shimogyo',
    opensAt: '08:00',
  });

  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
});

test('an arrangedItem with only the fields the tool offers is accepted', () => {
  const offered = toolProperties(ARRANGE_TOOLS, 'arrangedItem');
  assert.ok(!offered.includes('travelToNext'), 'travel legs are measured, not written');

  const parsed = modelBlockSchema.safeParse({
    t: 'arrangedItem',
    id: 'a1',
    placeId: 'stub_kyoto_fushimi',
    name: 'Fushimi Inari Taisha',
    time: '09:30',
    itemType: 'activity',
    subtitle: 'Torii gates',
  });

  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
});

test('every field the tool offers is one the receiving schema understands', () => {
  // The other direction. A field the tool advertises but zod rejects would
  // also drop the block, and reads as the model misbehaving rather than as a
  // contract that does not agree with itself.
  for (const [tools, blockType] of [
    [SUGGEST_TOOLS, 'suggestionCard'],
    [ARRANGE_TOOLS, 'arrangedItem'],
  ] as const) {
    const offered = toolProperties(tools, blockType);
    const shape =
      blockType === 'suggestionCard'
        ? ['t', 'id', 'placeId', 'name', 'description', 'area', 'opensAt', 'photoRef']
        : [
            't',
            'id',
            'placeId',
            'existingItemId',
            'name',
            'time',
            'itemType',
            'subtitle',
            'note',
            'photoRef',
            'address',
            'travelToNext',
          ];

    for (const field of offered) {
      assert.ok(shape.includes(field), `${blockType}.${field} is offered but never read`);
    }
  }
});
