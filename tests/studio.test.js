import test from 'node:test';
import assert from 'node:assert/strict';
import { blocks, prose, escapeText, heading, checkAnswer, readChats } from '../public/format.js';
import { contextFor, deviceState, deviceChat, installDevice } from '../public/engine.js';
import { challenges, content } from '../public/lessons.js';

test('code keeps indentation and a partial fence renders during streaming', () => {
  const fence = '\x60'.repeat(3);
  const answer = ['Example', fence + 'python', 'if ready:', '    run()'].join('\n');
  const parts = blocks(answer);
  assert.deepEqual(parts[1], { code: true, language: 'python', text: 'if ready:\n    run()' });
  assert.equal(blocks(answer + '\n' + fence + '\nDone').at(-1).text, 'Done');
});
test('markup stays inert in questions and model output', () => {
  assert.equal(escapeText('<test> & "x"'), '&lt;test&gt; &amp; &quot;x&quot;');
  assert.equal(prose('**Hello** \x60x > 1\x60'), '<strong>Hello</strong> <code>x &gt; 1</code>');
  assert.doesNotMatch(prose('<img src=example> **<script>**'), /<(img|script)/);
  assert.equal(heading('   One line\nanother line'), 'One line');
  assert.ok(heading('x'.repeat(300)).length <= 72);
});
test('history discards broken entries and keeps up to 60 conversations', () => {
  const row = { id: crypto.randomUUID(), title: 'A title', time: 123456, turns: [{ q: 'q', a: 'a' }] };
  assert.deepEqual(readChats('broken JSON'), []);
  assert.deepEqual(readChats(JSON.stringify([null, {}, row, { ...row, turns: [] }])), [row]);
  assert.equal(readChats(JSON.stringify(Array(70).fill(row))).length, 60);
});
test('context uses recent complete exchanges within the character budget', () => {
  const turns = Array.from({ length: 10 }, (_, i) => ({ q: 'q' + i, a: 'a' + i }));
  turns[9].interrupted = true;
  assert.deepEqual(contextFor(turns, 'why?'), turns.slice(3, 9));
  assert.deepEqual(contextFor(turns, 'why?', true), turns.slice(6, 9));
  assert.deepEqual(contextFor(turns, 'x'.repeat(29999)), []);
});
test('each exercise has one valid answer and completing it twice counts once', () => {
  const progress = [];
  assert.equal(challenges.length, 6);
  for (const [i, task] of challenges.entries()) {
    assert.equal(checkAnswer(progress, challenges, i, (task.correct + 1) % 3), false);
    assert.equal(checkAnswer(progress, challenges, i, task.correct), true);
    checkAnswer(progress, challenges, i, task.correct);
    assert.equal(progress.length, i + 1);
    for (const language of Object.values(content)) {
      assert.ok(language.puzzles[i].answer && language.puzzles[i].hint && language.topics[i]);
    }
  }
});
test('no device model is downloaded while checking availability', async () => {
  let created = false;
  const model = {
    availability: async () => 'downloadable',
    create: async () => {
      created = true;
    },
  };
  assert.equal(await deviceState(model), 'downloadable');
  assert.equal(await deviceState({}), 'unavailable');
  await assert.rejects(deviceChat({ question: 'Hello' }, new AbortController().signal, () => {}, model));
  assert.equal(created, false);
});
test('an explicit download reports progress and releases the session', async () => {
  let released = false,
    progress = 0;
  const model = {
    create: async (opts) => {
      opts.monitor({
        addEventListener(type, fn) {
          assert.equal(type, 'downloadprogress');
          fn({ loaded: 0.5 });
        },
      });
      return {
        destroy() {
          released = true;
        },
      };
    },
  };
  await installDevice(new AbortController().signal, (p) => (progress = p), model);
  assert.equal(progress, 50);
  assert.equal(released, true);
});
test('a local streaming reply uses the conversation and frees the session', async () => {
  let released = false,
    parts = '',
    prompts;
  const model = {
    availability: async () => 'available',
    create: async (opts) => {
      prompts = opts.initialPrompts;
      return {
        async *promptStreaming(question) {
          yield 'You asked ';
          yield question;
        },
        destroy() {
          released = true;
        },
      };
    },
  };
  const result = await deviceChat(
    { question: 'How?', instruction: 'Teach me', history: [{ q: 'Q', a: 'A' }] },
    new AbortController().signal,
    (part) => (parts += part),
    model,
  );
  assert.deepEqual(
    prompts.map((p) => p.role),
    ['system', 'user', 'assistant'],
  );
  assert.equal(parts, 'You asked How?');
  assert.equal(result.model, 'On-device AI');
  assert.equal(released, true);
});
