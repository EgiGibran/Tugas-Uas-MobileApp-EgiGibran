import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createAccountAction } from './accountAction.ts';
import { createAccountRequest } from './accountRequest.ts';
import { chooseAvatar, imageFormat, withUploadCancellation } from './avatar.ts';
import { createProfileSaver, onProfileChange, profileName } from './profile.ts';

const owner = randomUUID();
const base = 'https://local.invalid/storage/v1/object/public/avatars/' + owner + '/';
const old = 'avatar-' + randomUUID() + '.jpg';
const profile = { id: owner, name: 'First', avatar_url: base + old };
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const signal = () => new AbortController().signal;
const flush = () => new Promise(resolve => setImmediate(resolve));

function pick(base64 = png) {
  return chooseAvatar({
    requestMediaLibraryPermissionsAsync: async () => ({ granted: true, accessPrivileges: 'limited' }),
    launchImageLibraryAsync: async options => {
      assert.ok(options.base64);
      assert.deepEqual(options.mediaTypes, ['images']);
      return { canceled: false, assets: [
        { uri: 'file:///cache/photo.heic', width: 1, height: 1, mimeType: 'image/heic', base64 },
      ] };
    },
  }, signal());
}

function setup(respond) {
  const calls = [];
  let user = owner;
  const client = createClient('https://local.invalid', randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: withUploadCancellation(async (url, init) => {
      const request = { url: new URL(url), method: init.method, signal: init.signal,
        headers: new Headers(init.headers), body: init.body instanceof ArrayBuffer ? init.body : JSON.parse(init.body) };
      calls.push(request);
      const response = await respond?.(request);
      if (response) return response;
      if (request.method === 'POST') return Response.json({ Key: request.url.pathname, Id: randomUUID() });
      if (request.method === 'PATCH') return Response.json([{ ...profile, ...request.body }]);
      return Response.json([]);
    }) },
  });
  client.auth.getSession = async () => ({ data: { session: { user: { id: user }, access_token: randomUUID() } }, error: null });
  return { calls, save: createProfileSaver(client, owner, randomUUID), switchAccount: () => { user = randomUUID(); } };
}

test('web photo selection opens synchronously, frees the blob and uploads the verified bytes', async t => {
  const released = [];
  t.mock.method(URL, 'revokeObjectURL', uri => released.push(uri));
  let opened = false;
  const selection = chooseAvatar({
    requestMediaLibraryPermissionsAsync: assert.fail,
    launchImageLibraryAsync: async options => {
      opened = true;
      assert.equal(options.base64, true);
      assert.equal(options.allowsEditing, undefined);
      return { canceled: false, assets: [{ uri: 'blob:preview', width: 1, height: 1, base64: png }] };
    },
  }, signal(), true);
  assert.ok(opened);
  const photo = await selection;
  assert.deepEqual(released, ['blob:preview']);
  assert.equal(photo.uri, 'data:image/png;base64,' + png);
  const { save, calls } = setup();
  const saved = await save(profile, 'First', photo, signal());
  assert.deepEqual(Buffer.from(calls[0].body), Buffer.from(png, 'base64'));
  assert.equal(calls[0].headers.get('content-type'), 'image/png');
  assert.ok(saved.avatar_url.startsWith(base + 'avatar-'));
  assert.ok(saved.avatar_url.endsWith('.png'));
});

test('trimmed name changes only touch the current row and never reset the existing photo', async () => {
  const { save, calls } = setup();
  assert.throws(() => profileName(' \n\t '), /display name/);
  await assert.rejects(save(profile, '   ', null, signal()), /display name/);
  assert.equal(calls.length, 0);
  const saved = await save(profile, '  Test Name  ', null, signal());
  assert.equal(saved.avatar_url, profile.avatar_url);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.searchParams.get('id'), 'eq.' + owner);
  assert.deepEqual(calls[0].body, { name: 'Test Name' });
});

test('denied permission, cancellation and an account change during permission prompt never produce a new avatar', async () => {
  await assert.rejects(chooseAvatar({ requestMediaLibraryPermissionsAsync: async () => ({ granted: false }),
    launchImageLibraryAsync: assert.fail }, signal()), /photo library/);
  const allowed = async () => ({ granted: true });
  assert.equal(await chooseAvatar({ requestMediaLibraryPermissionsAsync: allowed,
    launchImageLibraryAsync: async () => ({ canceled: true, assets: null }) }, signal()), null);
  const controller = new AbortController();
  const pending = chooseAvatar({ requestMediaLibraryPermissionsAsync: allowed, launchImageLibraryAsync: assert.fail }, controller.signal);
  controller.abort();
  assert.equal(await pending, null);
});

test('the decoded image determines the MIME and extension, including mismatched iPhone metadata', async () => {
  const photo = await pick();
  assert.equal(photo.type, 'image/png');
  assert.equal(photo.extension, 'png');
  assert.ok(photo.bytes instanceof ArrayBuffer);
  assert.deepEqual(Buffer.from(photo.bytes), Buffer.from(png, 'base64'));
  await assert.rejects(pick(Buffer.from('invalid image masquerading as a JPEG').toString('base64')), /valid/);
  assert.equal(imageFormat(Buffer.from(png, 'base64').subarray(0, 26)), null);
  const branded = brand => Buffer.from('0000001866747970' + Buffer.from(brand).toString('hex') +
    '000000006d69663168656963', 'hex');
  assert.equal(imageFormat(branded('heic')).type, 'image/heic');
  assert.equal(imageFormat(branded('avif')), null);
});

test('JPEG picker output with HEIC metadata uploads as JPEG and cannot remove another account’s object', async () => {
  // One local 1x1 JPEG. iOS can return JPEG bytes even for an original HEIC.
  const jpeg = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcp' +
    'LDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy' +
    'MjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAA' +
    'AgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6' +
    'Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXG' +
    'x8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREA' +
    'AgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5' +
    'OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPE' +
    'xcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD5/ooooA//2Q==';
  const { save, calls } = setup();
  const photo = await pick(jpeg);
  const result = await save({ ...profile, avatar_url: profile.avatar_url.replace(owner, randomUUID()) },
    'Edited', photo, signal());
  await flush();
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PATCH']);
  assert.equal(calls[0].headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(calls[0].body), Buffer.from(jpeg, 'base64'));
  assert.ok(result.avatar_url.endsWith('.jpg'));
  await assert.rejects(pick(jpeg.slice(0, -4)), /valid/);
});

test('real Storage SDK receives owned binary uploads and a unique URL, then Profile and Home receive the confirmed row', async t => {
  const { calls, save } = setup();
  const events = [];
  t.after(onProfileChange(owner, row => events.push(['home', row])));
  t.after(onProfileChange(owner, row => events.push(['profile', row])));
  t.after(onProfileChange(randomUUID(), assert.fail));
  const photo = await pick();
  const requestSignal = signal();
  const saved = await save(profile, 'New', photo, requestSignal);
  await flush();
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PATCH', 'DELETE']);
  const [upload, update, cleanup] = calls;
  assert.ok(upload.url.pathname.startsWith('/storage/v1/object/avatars/' + owner + '/avatar-'));
  assert.ok(upload.url.pathname.endsWith('.png'));
  assert.equal(upload.headers.get('content-type'), 'image/png');
  assert.equal(upload.headers.get('x-upsert'), 'false');
  assert.equal(upload.signal, requestSignal);
  assert.deepEqual(Buffer.from(upload.body), Buffer.from(png, 'base64'));
  assert.deepEqual(update.body, { name: 'New', avatar_url: base + upload.url.pathname.split('/').pop() });
  assert.deepEqual(cleanup.body.prefixes, [owner + '/' + old]);
  assert.deepEqual(events, [['home', saved], ['profile', saved]]);
  const replacement = await save(saved, 'New', await pick(), signal());
  assert.notEqual(replacement.avatar_url, saved.avatar_url);
});

test('failed upload leaves the old avatar untouched, keeps the draft and permits retry', async () => {
  let offline = true;
  const { calls, save } = setup(() => offline ? Response.json({ message: 'private' }, { status: 403 }) : undefined);
  const photo = await pick();
  await assert.rejects(save(profile, 'Edited', photo, signal()), /upload your photo/);
  assert.deepEqual(calls.map(r => r.method), ['POST']);
  offline = false;
  const retry = await save(profile, 'Edited', photo, signal());
  assert.equal(retry.name, 'Edited');
  assert.ok(retry.avatar_url.startsWith(base));
});

test('failed profile write neither deletes the old avatar nor re-uploads a staged photo on retry', async t => {
  let fail = true;
  const { calls, save } = setup(r => fail && r.method === 'PATCH'
    ? Response.json({ message: 'private' }, { status: 403 }) : undefined);
  const photo = await pick();
  const updates = [];
  t.after(onProfileChange(owner, row => updates.push(row)));
  await assert.rejects(save(profile, 'Edited', photo, signal()), /confirm/);
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PATCH']);
  assert.equal(updates.length, 0);
  fail = false;
  await save(profile, 'Updated', photo, signal());
  await flush();
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PATCH', 'PATCH', 'DELETE']);
  assert.equal(calls[1].body.avatar_url, calls[2].body.avatar_url);
  assert.equal(updates[0].name, 'Updated');
});

test('account changes during an upload prevent profile writes and suppress obsolete results', async t => {
  const waiting = Promise.withResolvers();
  const { calls, save, switchAccount } = setup(() => waiting.promise);
  t.after(onProfileChange(owner, assert.fail));
  const pending = save(profile, 'Edited', await pick(), signal());
  await flush();
  switchAccount();
  waiting.resolve(Response.json({ Key: 'uploaded' }));
  await assert.rejects(pending, /session changed/);
  assert.deepEqual(calls.map(r => r.method), ['POST']);
});

test('concurrent submissions are rejected and unmount aborts the actual Storage request', async () => {
  const waiting = Promise.withResolvers();
  const { calls, save } = setup(() => waiting.promise);
  const photo = await pick();
  const action = createAccountAction(() => {}, message => { if (message) assert.fail(); });
  const work = s => save(profile, 'New', photo, s);
  assert.ok(action.run(work, assert.fail, 'Failed'));
  assert.equal(action.run(work, assert.fail, 'Failed'), false);
  await flush();
  assert.equal(calls.length, 1);
  action.cancel();
  assert.equal(calls[0].signal.aborted, true);
  waiting.resolve(Response.json({ Key: 'uploaded' }));
  await flush();
  assert.equal(calls.length, 1);
});

test('a confirmed profile supersedes the earlier Home read even if its response arrives late', async t => {
  const { save } = setup();
  const earlier = Promise.withResolvers();
  let latest;
  const request = createAccountRequest((id, state) => { latest = state.data; });
  t.after(onProfileChange(owner, row => { request.cancel(); latest = row; }));
  request.start(owner, () => earlier.promise);
  const confirmed = await save(profile, 'Saved', null, signal());
  earlier.resolve(profile);
  await flush();
  assert.deepEqual(latest, confirmed);
});

test('timeout unlocks a retry, suppresses late completion and keeps raw errors out of feedback', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const late = Promise.withResolvers();
  const messages = [];
  const action = createAccountAction(() => {}, message => messages.push(message));
  action.run(() => late.promise, assert.fail, 'Failed');
  t.mock.timers.tick(30_000);
  assert.match(messages.at(-1), /timed out/);
  assert.ok(action.run(async () => { throw Error('private'); }, assert.fail, 'Safe failure'));
  late.resolve();
  await flush();
  assert.equal(messages.at(-1), 'Safe failure');
});
