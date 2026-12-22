# VINSMOKE Plugin Development Guide

The complete reference for writing VINSMOKE plugins: commands, listeners, events, messages, media and groups.

> `Command`, `Listen`, `Message`, `listen` and `Event` are documented from their source. `manji`, `settings`, `store`, `config` and the utility imports are carried over from the earlier guide.

## Contents

1. [Quick start](#1-quick-start)
2. [Loading and overrides](#2-loading-and-overrides)
3. [Command](#3-command)
4. [Matching and arguments](#4-matching-and-arguments)
5. [Permissions](#5-permissions)
6. [Message object](#6-message-object)
7. [Quoted messages](#7-quoted-messages)
8. [Sending basics](#8-sending-basics)
9. [Media](#9-media)
10. [Poll, contact, location](#10-poll-contact-location)
11. [Buttons, lists and interactive](#11-buttons-lists-and-interactive)
12. [Code, web and table](#12-code-web-and-table)
13. [Message actions](#13-message-actions)
14. [Chat actions](#14-chat-actions)
15. [Groups](#15-groups)
16. [Menu](#16-menu)
17. [Helper methods](#17-helper-methods)
18. [Listen](#18-listen)
19. [Event](#19-event)
20. [listen bus](#20-listen-bus)
21. [Manji](#21-manji)
22. [Store, settings, config, utilities](#22-store-settings-config-utilities)
23. [PluginManager](#23-pluginmanager)
24. [Examples](#24-examples)
25. [Known limits](#25-known-limits)

---

## 1. Quick start

Create `mPlugins/hello.js`:

```javascript
import { Command } from '../lib/index.js';

Command({
    pattern: 'hello ?(.*)',
    desc: 'Say hello',
    type: 'fun',
}, async (message, match) => message.reply(`Hello ${match || 'World'}!`));
```

Send `.hello Sanji` (with `.` as your prefix).

| API | Runs when | Handler receives |
|---|---|---|
| `Command` | a user types a command | `(message, match, manji)` |
| `Listen` | a message of a given type arrives | `(message)` |
| `Event` | a socket event fires | `(data, client)` |
| `listen.on` | a socket event fires (raw bus) | `(data)` |
| `manji.addTracker` | a message passes your filter | `(message, manji)` |

---

## 2. Loading and overrides

| Folder | Source | Loaded |
|---|---|---|
| `mPlugins/` | external (yours) | first |
| `plugins/` | internal (built-in) | second |

- Only `.js` files directly inside the folder are loaded. Subfolders are skipped.
- A missing folder is created.
- A plugin that fails to import is logged and skipped.
- `Command` and `Listen` are also available as globals.

**Overrides**

| Case | Result |
|---|---|
| External command named `menu` | replaces the built-in menu |
| Any other external name that also exists internally | the internal one wins, because it loads later |
| Two commands sharing a name or alias | the last one registered wins |

To override more commands, add their names to `this.overrides` in `PluginManager`.

---

## 3. Command

```javascript
import { Command } from '../lib/index.js';

Command({
    pattern: 'name ?(.*)',
    aliases: ['n'],
    desc: 'What it does',
    usage: 'name <text>',
    type: 'utility',
    react: true,
}, async (message, match, manji) => {
    await message.send(match || 'No input');
});
```

| Key | Alternatives | Type | Default | Meaning |
|---|---|---|---|---|
| `pattern` | `name`, `command` | string | required | trigger word, optionally with `?(.*)` |
| `aliases` | | string[] | `[]` | extra trigger words |
| `desc` | `description` | string | `'No description'` | help text |
| `type` | `category` | string | `'general'` | menu category, lowercased |
| `usage` | | string | `''` | usage hint |
| `prefix` | | boolean | `true` | `false` makes a no-prefix command |
| `group` | `groupOnly` | boolean | `false` | group only |
| `pm` | `pmOnly`, `private` | boolean | `false` | private chat only |
| `sudo` | | boolean | `false` | sudo only |
| `owner` | | boolean | `false` | bot account only |
| `fromMe` | `ownerOnly` | boolean | `false` | bot account only |
| `botOnly` | | boolean | `false` | message must come from the bot account |
| `react` | | boolean or string | `true` | `true` default emoji, `false` none, `'🎉'` custom |
| `execute` | | function | | handler, if not passed as the second argument |

Reactions: the emoji is added before the handler and removed 2 seconds after it finishes. On a thrown error the bot reacts `❌`, replies with an error and sends a report to its own number.

---

## 4. Matching and arguments

**Use a single word as the command name.** Prefixed commands are looked up by the first word only, so `pattern: 'group open'` or `pattern: 'ping|pong'` will not trigger. Use `aliases` and read subcommands from `match`.

| Value | Content for `.tag hello world` |
|---|---|
| `match` | `'hello world'` (trimmed string, `''` if empty) |
| `message.command` | `'tag'` |
| `message.args` | `['hello', 'world']` |
| `message.arg(0, 'x')` | `'hello'` |
| `message.argsText(', ')` | `'hello, world'` |
| `message.text` | `'.tag hello world'` |

```javascript
Command({ pattern: 'group ?(.*)', group: true }, async message => {
    const [sub] = message.args;
    if (sub === 'open') return message.unmute();
    if (sub === 'close') return message.mute();
    return message.reply('Use: group open | close');
});
```

- Matching is case-insensitive.
- Only the first capture group becomes `match`.
- Put a space after the command. `.hello` followed directly by a new line gives an empty `match`.

**No-prefix commands**

```javascript
Command({ pattern: 'ping', prefix: false, react: false }, async message => message.reply('pong'));
```

These are also tested by regex from the start of the text, so `ping` fires on `pingpong`. Guard it when that matters:

```javascript
if (message.text.trim().toLowerCase() !== 'ping') return;
```

**Rate limit:** one command per sender every 3 seconds (1 second for sudo). Extra commands are dropped silently.

---

## 5. Permissions

"Owner" means a message sent from the bot's own number (`message.fromMe`). Checks run in this order:

1. `fromMe`, `botOnly`, `owner`: the bot account only. Silent deny.
2. Sudo and the owner pass here and **skip every check below**.
3. Everyone else is denied in private chats.
4. Settings access: `false` denies, `true` allows even in private mode, otherwise `BOT_MODE` must be public.
5. `pm: true` replies "This is a private chat command."
6. `sudo: true` reacts `🚫` and replies "This command requires sudo access."

What this means for your code:

- `group` and `pm` do not restrict sudo users. Guard inside the handler if the command needs a group.
- Non-sudo users can never run a `pm: true` command.
- `fromMe: true` is stricter than `sudo: true`.

```javascript
if (!message.isGroup) return message.reply('Groups only.');
```

---

## 6. Message object

### Identity and chat

| Property | Meaning |
|---|---|
| `chat`, `gid` | chat JID |
| `chatlid` | group JID or LID form of the chat |
| `sender`, `jid` | sender JID, phone form preferred |
| `lid` | sender LID |
| `botJid`, `botLid` | bot's own JID and LID |
| `name` | push name, or a fallback |
| `isGroup`, `isPrivate` | chat kind |
| `isBroadcast` | `status@broadcast` |
| `fromMe`, `isOwner` | sent by the bot account |
| `isSudo`, `sudo` | sudo or bot account |

### Content and meta

| Property | Meaning |
|---|---|
| `text` | text or caption, else `null` |
| `body` | `text`, `''`, or `'[View Once Message]'` |
| `caption` | same as `text` on media, else `null` |
| `command`, `args` | set for prefixed messages, after `Listen` handlers start |
| `mention` | mentioned JIDs, from extended text messages only |
| `id`, `key` | message id and key |
| `timestamp`, `date` | unix seconds and `Date` |
| `raw` | original Baileys message |
| `client`, `config`, `manji` | client, config, helper (`manji` in commands only) |
| `stubType`, `stubParameters`, `isStub` | system messages |
| `isViewOnceStubMessage` | absent view-once message |

### Type

`message.type` is one of:

`text` `image` `video` `audio` `sticker` `document` `contact` `location` `live_location` `poll` `poll_update` `event` `reaction` `protocol` `button_response` `list_response` `template_response` `interactive` `order` `payment` `send_payment` `request_payment` `cancel_payment` `decline_payment` `invoice` `product` `group_invite` `device_sent` `rich_response` `system`

### Media flags

| Flag | Value |
|---|---|
| `hasMedia` | a typed payload was detected |
| `image`, `video`, `audio` | boolean |
| `sticker` | `{ animated, avatar, ai, lottie, audio }` or `null` |
| `isSticker`, `isAnimated`, `isLottie` | boolean |
| `audioSticker`, `isAudioSticker` | sticker with audio |
| `voice` | voice note |
| `gif` | GIF video |
| `viewOnce`, `ephemeral` | boolean |
| `contact`, `location`, `liveLocation` | boolean |
| `poll`, `event`, `reaction` | boolean |
| `button`, `list`, `template`, `interactive` | reply and interactive types |
| `order`, `payment`, `invoice`, `product`, `groupInvite` | boolean |
| `mimetype`, `filename`, `filesize` | file info |
| `document` | `{ type, audio, video, image, pdf, txt, apk, doc, xls, ppt, zip }` or `null` |

### Raw detail in `message.media`

| Type | Fields |
|---|---|
| `poll` | `question`, `options`, `selectableCount` |
| `event` | `eventName`, `description`, `startTime`, `endTime`, `isCanceled` |
| `contact` | `displayName`, `vcard` |
| `location` | `latitude`, `longitude`, `name`, `address` |
| `live_location` | `latitude`, `longitude`, `accuracyInMeters`, `speedInMps` |
| `document` | `fileName`, `title`, `pageCount`, `mimetype`, `fileLength` |
| `interactive` | `interactiveType`, `body`, `footer` |
| `product` | `productId`, `title`, `description`, `currencyCode`, `priceAmount1000` |
| `order` | `orderId`, `orderTitle`, `sellerJid`, `itemCount`, `status` |
| `group_invite` | `groupJid`, `inviteCode`, `inviteExpiration`, `groupName`, `caption` |

---

## 7. Quoted messages

`message.quoted` is `null` unless the message replies to another one.

| Property | Meaning |
|---|---|
| `id`, `key`, `chat` | identifiers |
| `sender`, `jid`, `lid`, `fromMe` | who sent it |
| `name`, `pushName` | names |
| `timestamp` | `null` if not in the store |
| `message` | raw payload |
| `raw` | stored entry, or `null` |
| `type` | see below |
| `text` | text, or a placeholder such as `'[Image]'` |
| `caption` | real media caption, or `null` |
| `mentions` | mentioned JIDs |
| `hasMedia`, `mimetype`, `filename`, `filesize` | file info |
| `image`, `video`, `audio`, `voice`, `gif` | boolean |
| `sticker` | `{ animated, avatar, ai, lottie, audio }` or `null` |
| `isAnimated`, `isLottie`, `audioSticker`, `isAudioSticker` | sticker flags |
| `document` | same shape as `message.document` |
| `contact`, `location`, `liveLocation`, `poll`, `event`, `reaction` | boolean |
| `button`, `list`, `template`, `interactive` | boolean |
| `product`, `order`, `payment`, `invoice`, `groupInvite` | boolean |
| `ephemeral`, `viewOnce` | boolean |
| `download(type, opts)` | download, default `'buffer'` |

Quoted types use `liveLocation` and `groupInvite`, while top-level types use `live_location` and `group_invite`. There is no `quoted.isSticker`.

**Reading input safely.** `quoted.text` can be a placeholder, so prefer the caption for media:

```javascript
const { quoted } = message;
const input = match || (quoted?.hasMedia ? quoted.caption : quoted?.text);
if (!input) return message.reply('Give me some text.');
```

**LID resolution** runs in the background. Await it when you need the phone JID at once:

```javascript
await message.resolveSenderAndParticipant();
```

---

## 8. Sending basics

```javascript
await message.send(content, options, jid);
await message.reply(content, options, key);
```

| `content` | Result |
|---|---|
| string | text |
| `Buffer` | **image** |
| object | see the sections below |

| Option | Meaning |
|---|---|
| `quoted`, `quote`, `reply` | message to quote |
| `mention` | one JID or number; `@number` is added before the text |
| `mentions`, `men` | JID array for text |

```javascript
await message.send('Hello');
await message.reply('Quoted reply');
await message.send('Hi', {}, '120363000000000000@g.us');
await message.send('Welcome!', { mention: '919999999999' });
await message.send('Hi @919999999999', { mentions: ['919999999999@s.whatsapp.net'] });
await message.send({ text: 'Also text' });
await message.send({ txt: 'Text shorthand' });
```

For media captions, put `mentions` inside the content object:

```javascript
await message.send({ image: buffer, caption: 'Hi @919999999999', mentions: ['919999999999@s.whatsapp.net'] });
```

### Shorthand keys

| Short | Full |
|---|---|
| `txt`, `msg` | `text` |
| `img` | `image` |
| `vid` | `video` |
| `aud` | `audio` |
| `doc` | `document` |
| `stk` | `sticker` |
| `loc` | `location` |
| `con` | `contacts` |
| `fwd` | `forward` |

Write `caption`, `mimetype`, `fileName` and `viewOnce` in full. Other keys are passed to Baileys unchanged.

---

## 9. Media

Any media value can be a `Buffer` or `{ url }`, where `url` is a web link or a file path.

### Image

```javascript
await message.send({ image: buffer, caption: 'Photo' });
await message.send({ img: { url: 'https://example.com/a.jpg' } });
await message.send({ image: buffer, viewOnce: true });
```

### Video, GIF and video note

```javascript
await message.send({ video: buffer, caption: 'Clip' });
await message.send({ video: buffer, gifPlayback: true });
await message.send({ gif: gifBuffer, caption: 'Converted to mp4' });
await message.send({ video: buffer, ptv: true });
```

`gif` takes a `Buffer` or a file path and converts it with ffmpeg.

### Audio

```javascript
await message.send({ audio: buffer, mimetype: 'audio/mpeg' });
await message.send({ audio: opusBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: true });
```

For voice notes from any format, use `voicenote`, which transcodes for you.

### Voice note

```javascript
await message.voicenote(audio);
await message.voicenote(audio, { quoted: message.raw });
await message.voicenote(audio, '919999999999@s.whatsapp.net');
await message.voicenote([first, second]);
```

`audio` is a `Buffer`, a file path, or an array of them.

**With a preview card**

```javascript
await message.voicenote(audio, {
    title: 'Track',
    body: 'Artist',
    thumbnail: imageBuffer,
    url: 'https://example.com',
});
```

| Option | Default | Meaning |
|---|---|---|
| `jid` | current chat | target |
| `quoted` | | works only without card or context options |
| `title`, `body` | `''` | card text |
| `thumbnail`, `image` | | `Buffer` or file path |
| `mediaType` | `1` | card media type |
| `renderLargerThumbnail` | `true` | large card |
| `url`, `sourceUrl` | `''` | card link |
| `showAdAttribution` | `false` | ad label |
| `externalAdReply` | | extra card fields |
| `channelJid`, `channelName`, `serverMessageId` | | channel header |
| `forwardingScore`, `isForwarded` | `999`, `true` | forward label |
| `contextInfo` | | merged last, overrides the above |

To remove the forward label, pass `contextInfo: { forwardingScore: 0, isForwarded: false }`.

### Sticker

```javascript
await message.send({ sticker: webpBuffer });
```

### Document

```javascript
await message.send({
    document: buffer,
    fileName: 'report.pdf',
    mimetype: 'application/pdf',
    caption: 'Report',
});
```

### Album

```javascript
await message.send({
    album: [
        { image: first, caption: 'One' },
        { image: second },
        { video: clip },
    ],
});
```

Only items with `image` or `video` are used. A single item is sent as a normal message. Quoting applies to the album itself.

### HD

```javascript
await message.send({ image: fullBuffer, hd: smallBuffer, caption: 'HD' });
await message.send({ video: fullVideo, hd: smallVideo });
```

`hd` is the **standard quality** version and `image` or `video` is the HD one. Do not pass `hd: true` with an image buffer: it calls `sharp`, which `message.js` does not import.

### Prepared media

```javascript
const media = await message.prepare({ image: buffer });
await message.send({ prepare: { image: buffer }, caption: 'Prepared' });
```

`media` is an alias for the `prepare` key.

### Downloading

```javascript
const path = await message.download();
const buffer = await message.download('buffer');
const quoted = await message.quoted?.download();
```

| Call | Default type |
|---|---|
| `message.download(type, opts)` | `'path'` |
| `message.quoted.download(type, opts)` | `'buffer'` |

---

## 10. Poll, contact, location

### Poll

```javascript
await message.send({ poll: 'Pick one', values: ['A', 'B'], select: 1 });
```

| Key | Alternative | Default |
|---|---|---|
| `poll` | | question |
| `values` | `options` | `[]` |
| `select` | `selectableCount` | `1` |
| `announce` | | `false` |

### Image poll

Every option needs a `name` and an image `Buffer`.

```javascript
await message.send({
    poll: 'Best photo?',
    options: [
        { name: 'First', image: first },
        { name: 'Second', image: second },
    ],
});
```

### Poll result card

```javascript
await message.send({
    progress: {
        name: 'Votes',
        votes: [{ name: 'A', count: 7 }, { name: 'B', count: 3 }],
    },
});
```

`snapshot` is an alias. `title`, `bars`, `label`, `value`, `ctx` and `context` are also accepted. Quoting is not applied.

### Contact

```javascript
const vcard = 'BEGIN:VCARD\nVERSION:3.0\nFN:Zoro\nTEL;waid=919999999999:+919999999999\nEND:VCARD';
await message.send({ contacts: { name: 'Zoro', vcard } });
await message.send({ contacts: { name: 'Crew', vcard: [vcard, other] } });
```

### Location

```javascript
await message.send({
    location: { lat: 23.83, lng: 91.28, name: 'Place', address: 'Address' },
});
```

`latitude` and `longitude` also work.

---

## 11. Buttons, lists and interactive

WhatsApp decides which of these render on each device and account type, so test before relying on them.

### Quick reply, URL, call and copy

```javascript
await message.send({
    btn: 'Choose an action',
    head: 'Title',
    footer: 'VINSMOKE',
    options: [['Ping', '.ping'], 'Cancel'],
    url: ['Open', 'https://example.com'],
    call: ['Call', '+919999999999'],
    copy: ['Copy code', 'ABC123'],
});
```

| Key | Format |
|---|---|
| `btn`, `qr`, `cta` | body text (all three behave the same) |
| `head` | header title |
| `image`, `video`, `document` | media header; `document` also needs `fileName`, `mimetype` |
| `footer` | footer text |
| `options` | `'Text'` or `['Text', 'id']` |
| `url`, `call`, `copy` | `['Text', value]` or an array of those pairs |

A tapped quick reply arrives with its `id` as `message.text`, so an id like `'.ping'` runs that command.

### Menu select

```javascript
await message.send({
    menu: 'Pick a command',
    button: 'Open',
    rows: {
        Tools: [['Ping', 'Check speed', '.ping']],
        Fun: [['Hello', 'Greet', '.hello']],
    },
});
```

A row is `'Name'` or `['Name', 'description', 'id']`. `rows` can also be a plain array.

### Ask for location

```javascript
await message.send({ askloc: 'Share your location' });
```

`aloc` is an alias.

### Flow

```javascript
await message.send({ flow: 'flow_name', text: 'Continue below', params: {} });
```

### Carousel

```javascript
await message.send({
    cards: [
        { image: first, text: 'Card one', options: ['Buy'] },
        { image: second, text: 'Card two', url: ['View', 'https://example.com'] },
    ],
    text: 'Our items',
    footer: 'Swipe',
});
```

`car` is an alias for `cards`.

### Object formats

These are passed to Baileys in the shape shown.

| Key | Alias | Fields |
|---|---|---|
| `list` | | `title`, `body` or `text`, `footer`, `buttonText` or `btn`, `sections` |
| `interactive` | | `header`, `body`, `footer`, `nativeFlow`, `carousel` |
| `replyButtons` | `rbtn` | `header`, `body` or `text`, `footer`, `buttons: [{ id, text }]` |
| `template` | `tpl` | `body` or `text`, `footer`, `buttons` |
| `buttonReply` | `btnReply` | `id`, `displayText` or `text`, `index` |
| `listReply` | | passed as is |
| `nativeFlowResponse` | `flowReply` | `name`, `params`, `body` |

```javascript
await message.send({
    list: {
        title: 'Menu',
        body: 'Choose',
        buttonText: 'Open',
        sections: [{ title: 'Tools', rows: [{ title: 'Ping', rowId: '.ping' }] }],
    },
});
```

### Raw proto

```javascript
await message.send({ raw: { extendedTextMessage: { text: 'Raw message' } } });
const response = message.getIResponse();
```

`raw` ignores all other content keys.

---

## 12. Code, web and table

### `code(src, opts)`

```javascript
await message.code('const a = 1;', { lang: 'js', intro: 'Example:', outro: 'Done.' });
```

| Option | Default |
|---|---|
| `lang` | `'javascript'` |
| `intro` | |
| `outro` | |

Language aliases: `js` `ts` `py` `sh` `rb` `rs` `kt` `cs` `cpp` `c` `go` `java` `php` `swift` `lua` `r` `html` `css` `json` `sql` `dart` `scala`

### `web(html, jid)`

```javascript
await message.web('<h2>Status</h2><p>Online</p>');
```

### `table(blocks)`

```javascript
await message.table([
    { type: 'text', text: 'Leaderboard' },
    { type: 'table', rows: [['Rank', 'User'], ['1', 'Nami']] },
]);
```

The first row is the header. `code` and `table` always send to the current chat and cannot quote.

---

## 13. Message actions

### React

```javascript
await message.react('👍');
await message.unreact();
await message.send({ react: '🔥', key: message.quoted.key });
```

### Edit

Only the bot's own messages can be edited. `message.edit(text)` edits the current message, so to edit a reply keep what `send` returns:

```javascript
const sent = await message.send('Working...');
await message.send({ text: 'Done', edit: sent.key });
```

### Delete

```javascript
await message.delete();
await message.delete('me');
await message.send({ delete: message.quoted.key });
```

| Call | Effect |
|---|---|
| `delete()` | current message, for everyone |
| `delete('me')` | current message, for the bot only |
| `send({ delete: key })` | another message |

Never pass a message to `delete()`: it deletes the current message for the bot instead. Both `delete()` forms return `{ success }`. Deleting other people's messages in a group needs admin.

### Forward

```javascript
await message.forward('919999999999@s.whatsapp.net');
await message.send({ forward: message.quoted.raw, force: true });
```

Check that `quoted.raw` exists first.

### Star and pin

```javascript
await message.star();
await message.unstar(message.quoted);
await message.send({ pin: true, time: 86400 });
await message.send({ pin: 2, key: message.quoted.key });
```

`pin: true` pins. `2` is WhatsApp's unpin value (`false` is sent as `0`). `time` is in seconds.

### Disappearing message

```javascript
await message.sendEphemeral('Gone in a day', '1d');
await message.sendEphemeral({ text: 'Custom' }, 3600);
```

Durations: `'1d'`, `'7d'`, `'90d'` or seconds (default 7 days). The object form takes Baileys keys, not shorthands.

---

## 14. Chat actions

| Method | Effect |
|---|---|
| `disappear('on', 7, jid)` | disappearing timer: 1, 7 or 90 days |
| `disappear('off')` | turn it off |
| `archive(true, jid)` | archive or unarchive |
| `chatmute(ms, jid)` | mute for `ms`; `null` unmutes, `-1` is passed as is |
| `chatpin(true, jid)` | pin or unpin chat |
| `chatdel(jid)` | delete chat |
| `presence('composing')` | `composing`, `recording`, `paused`, `available`, `unavailable` |
| `history(50)` | stored messages, and requests older ones |

```javascript
await message.presence('recording');
await message.chatmute(8 * 60 * 60 * 1000);
await message.disappear(90);
```

---

## 15. Groups

| Method | Effect |
|---|---|
| `kick(jid)` | remove (string or array) |
| `add(jid)` | add |
| `promote(jid)` | make admin |
| `demote(jid)` | remove admin |
| `mute()`, `unmute()` | admins-only chat on or off |
| `lock()`, `unlock()` | admins-only group info on or off |
| `leave()` | leave group |
| `getInviteCode()` | invite code |
| `revokeInvite()` | reset invite |
| `isAdmin(jid)` | admin check, defaults to sender |
| `admin()` | is the sender an admin |

Actions return `false` or `null` outside groups. Most need the bot to be admin, so check first:

```javascript
if (!await manji.isBotAdmin(message.chat)) return message.reply('Make me admin first.');
if (!await message.admin() && !message.isSudo) return message.reply('Admins only.');
```

---

## 16. Menu

```javascript
await message.menu(layout, query, { forceDefault: false });
```

```javascript
const layout = {
    header: '*{botName}* v{version}',
    botInfo: {
        title: '╭─ INFO',
        border: '│ ',
        footer: '╰────',
        fields: [{ key: 'user', label: 'User' }, { key: 'totalCommands', label: 'Commands' }],
    },
    readmore: true,
    categories: { header: '╭─ {category} ({count})', commandLine: '│ {prefix}{name}{alias}', footer: '╰────' },
    symbols: { aliasSeparator: ' | ', externalTag: ' 🔌' },
};
```

| Where | Placeholders |
|---|---|
| header, info, footers | `{botName}` `{developer}` `{version}` `{user}` `{totalCommands}` `{totalCategories}` `{prefix}` |
| category header | the above plus `{category}` `{count}` |
| command line | `{prefix}` `{name}` `{alias}` `{externalTag}` |

- `query` filters by command name, category or alias.
- Returns `null` when nothing matches.
- `admin`, `owner` and `sudo` categories are hidden from non-sudo users.
- `forceDefault` or `ignoreSettings` skips saved settings.
- Saved settings live in the `menu` namespace: `customMenu`, `productMenu`, `layout`, `media`.

---

## 17. Helper methods

| Method | Returns |
|---|---|
| `parseCommand()` | sets `command` and `args` |
| `arg(i, def)` | one argument |
| `argsText(sep)` | joined arguments |
| `hasPermission('owner' \| 'sudo' \| 'user')` | boolean |
| `getUserMention()`, `getBotMention()` | `@number` |
| `getFormattedTime()` | locale date string |
| `getStubInfo()` | `{ type, parameters, isViewOnce }` or `null` |
| `getMediaUrl()`, `getMediaKey()` | media URL and key |
| `getMediaSize()` | bytes |
| `getMediaDuration()` | seconds |
| `getMediaDimensions()` | `{ width, height }` or `null` |
| `isBot(jid)` | `true` for the bot, and for any `fromMe` message |
| `isBotJid(jid)` | strict bot JID check |
| `resolveLidToJid()`, `getBestJid()` | converts a LID chat to phone JID |
| `resolveSenderAndParticipant()` | resolves sender and quoted LIDs |

---

## 18. Listen

Runs for incoming messages, before commands.

```javascript
import { Listen } from '../lib/index.js';

Listen({ on: 'text', group: true }, async message => {
    if (message.fromMe) return;
    if (message.text?.toLowerCase() === 'hi') await message.reply('Hello!');
});
```

| Key | Meaning |
|---|---|
| `on` | a `message.type` value or `'all'` (default) |
| `group`, `groupOnly` | group only |
| `pm`, `pmOnly`, `private` | private only |
| `owner`, `fromMe`, `ownerOnly` | bot account only |
| `botOnly` | sent by the bot account |

Rules:

- The handler **must be `async`**.
- It receives only `message`. `args`, `command` and `message.manji` are not set.
- `sudo: true` is **not enforced**. Check `message.isSudo` yourself.
- Private mode does not apply, so anyone can trigger it.
- It sees the bot's own messages. Guard with `fromMe` to avoid loops.
- Status updates do not reach it. Use `Event` for those.
- Some group texts can be typed `system`. Use `on: 'all'` and check `message.text` if you miss messages.

```javascript
Listen({ on: 'sticker' }, async message => message.react('👀'));
Listen({ on: 'reaction' }, async message => console.log(message.text, message.sender));
```

---

## 19. Event

Grouped handlers for socket events, with an id so a reload replaces the old one.

```javascript
import { Event } from '../lib/eventon.js';

Event({ on: 'call', id: 'my_call' }, async (calls, client) => {
    const [call] = calls;
    if (call.status !== 'offer') return;
    await client.sock.rejectCall(call.id, call.from);
});
```

Adjust the import path to wherever your event file lives.

| Function | Use |
|---|---|
| `Event({ on, id }, fn)` | register; `on` is a string or array, default `'message'` |
| `on(event, id, fn)` | register one |
| `off(event, id)` | remove one |
| `init(client)` | connect all events (core) |
| `destroy(client)` | disconnect all events (core) |

- Always set `id`. Without it, every reload adds a duplicate.
- Do not reuse the core ids: `core_msg`, `core_msg_update`, `wg_core`.
- Make handlers `async`.

### All events

| Event | Baileys source | `data` |
|---|---|---|
| `message` | `messages.upsert` | `{ messages, type }` |
| `message.update` | `messages.update` | `[{ key, update }]` |
| `message.delete` | `messages.delete` | `{ keys }` or `{ jid, all }` |
| `receipt` | `message-receipt.update` | `[{ key, receipt }]` |
| `presence` | `presence.update` | `{ id, presences }` |
| `chat` | `chats.upsert` | chat array |
| `chat.update` | `chats.update` | partial chat array |
| `contact` | `contacts.upsert` | contact array |
| `contact.update` | `contacts.update` | partial contact array |
| `group` | `groups.upsert` | group array |
| `group.update` | `groups.update` | partial group array |
| `group.participants` | `group-participants.update` | `{ id, author, participants, action }` |
| `block` | `blocklist.set` | `{ blocklist }` |
| `block.update` | `blocklist.update` | `{ blocklist, type }` |
| `call` | `call` | `[{ id, from, status, isVideo }]` |
| `label` | `labels.edit` | label |
| `label.assoc` | `labels.association` | `{ association, type }` |
| `history` | `messaging-history.set` | `{ chats, contacts, messages }` |
| `lid` | `lid-mapping.update` | `{ lid, pn }` |
| `phone.share` | `chats.phoneNumberShare` | `{ lid, jid }` |

The `listen` bus also has these, which `Event` does not connect:

| Event | Baileys source | `data` |
|---|---|---|
| `connection` | `connection.update` | `{ connection, lastDisconnect, qr }` |
| `creds` | `creds.update` | partial creds |
| `chat.delete` | `chats.delete` | JID array |

Payload shapes come from Baileys and can differ between versions.

### Examples

```javascript
Event({ on: 'group.participants', id: 'my_join' }, async (data, client) => {
    const { id, participants, action } = data;
    if (action !== 'add') return;
    const users = participants.map(p => typeof p === 'string' ? p : p.phoneNumber ?? p.id);
    await client.sock.sendMessage(id, { text: `Joined: ${users.length}`, mentions: users });
});

Event({ on: 'message', id: 'my_status' }, async ({ messages }) => {
    for (const { key, pushName } of messages) {
        if (key.remoteJid === 'status@broadcast') console.log('Status from', pushName);
    }
});
```

### Built-in core behaviour

| Feature | Trigger |
|---|---|
| Store messages, auto read, pass to commands | `message` with type `notify` |
| Anti-edit | edited messages |
| Re-run edited message | `message.update` |
| Anti-delete | revoked messages |
| Welcome and goodbye | `group.participants` |

An edited message can run a command again.

---

## 20. listen bus

The lower-level `EventEmitter` behind `Event`.

```javascript
import { listen } from '../lib/index.js';

listen.connectTo('message.update', 'my_updates', async updates => {
    for (const { key, update } of updates) {
        if (update?.message === null) console.log('Deleted:', key.id);
    }
});
```

| Method | Use |
|---|---|
| `on(event, fn)`, `once`, `off` | standard emitter (stacks on reload) |
| `on('*', fn)` | all events as `{ event, data }` |
| `connectTo(event, id, fn)` | named; same id replaces |
| `connect(id, fn)` | all events as `fn(event, data)` |
| `disconnect(id)` | remove a named one |
| `onMessage(id, fn)` | `message` |
| `onMessageUpdate(id, fn)` | `message.update` |
| `onMessageDelete(id, fn)` | `message.delete` |
| `onPresence(id, fn)` | `presence` |
| `onCall(id, fn)` | `call` |
| `onGroup(id, fn)` | `group.participants` |
| `onReceipt(id, fn)` | `receipt` |
| `onLidMapping(id, fn)` | `lid` |
| `subscribePresence(jid)` | ask for presence updates |
| `getStats()`, `getConnections()` | inspect |

Errors are not caught for you, so use `try` inside handlers. Never call `disconnectAll()` or `destroy()` from a plugin: they remove the core handlers too.

```javascript
await listen.subscribePresence(message.chat);
listen.onPresence('my_presence', ({ id, presences }) => console.log(id, presences));
```

---

## 21. Manji

Third argument of command handlers. In listeners, create one:

```javascript
import { Listen, Manji } from '../lib/index.js';

Listen({ on: 'image', group: true }, async message => {
    const manji = new Manji(message.client, message.config);
    if (await manji.isBotAdmin(message.chat)) await message.react('✅');
});
```

| Area | Methods |
|---|---|
| Group info | `groupMetadata(gid)`, `getAdmins(gid)`, `getMembers(gid)`, `getUserRole(gid, jid)` |
| Checks | `isBotAdmin(gid)`, `isAdmin(gid, jid)`, `isSuperAdmin(gid, jid)`, `isMember(gid, jid)` |
| Actions | `kick`, `promote`, `acceptRequest` as `(gid, jid)`, `rejectRequests(gid, jids)`, `joinGroup(code)`, `enableDisappearing(gid, '7d')` |
| JID and LID | `getUserJid(message, match)`, `getUserLid(message, match)`, `normalizeToPhoneJid(jid)`, `numToJid(n)`, `jidToNum(jid)`, `lid2pn(lid)`, `pn2lid(number)` |
| Media | `downLoad(raw, 'buffer' \| 'path' \| 'info')`, `downloadFromUrl(url, name)` |
| Env | `envGet(key)`, `envSet(key, value)`, `envAdd(key, value)`, `envRemove(key, value)`, `envList(key)` |
| System | `parseTime('1h30m')`, `formatTime(ms)`, `formatUptime(ms)`, `getMemoryUsage()`, `getSystemInfo()` |

`'info'` returns `{ buffer, path, fileName, extension, size, info }`. See `lib/manji.js` for the full list.

### Trackers

Run on every message before listeners, with no permission checks.

```javascript
const id = manji.addTracker(
    msg => msg.type === 'sticker',
    async msg => console.log(msg.sender),
    { name: 'stickers', description: 'Logs stickers' },
);
manji.toggleTracker(id, false);
manji.removeTracker(id);
manji.getTrackers();
```

Object filter keys: `sender`, `chat`, `isGroup`, `isPrivate`, `isSudo`, `fromMe`, `hasMedia`, `quoted`, `mediaType`, `text` (substring). The limit is 100 and the oldest is evicted.

---

## 22. Store, settings, config, utilities

```javascript
import { store, settings, config, lang } from '../lib/index.js';
```

### Store

| Method | Returns |
|---|---|
| `store.get(id)` | message |
| `store.getRaw(jid, id)` | raw message |
| `store.history(jid, count)` | recent messages |
| `store.stats()` | stats |

### Settings

Persistent, SQLite-backed.

```javascript
await settings.set('myplugin', 'key', { on: true });
const value = await settings.get('myplugin', 'key', {});
await settings.push('myplugin', 'list', 'a', 'b');
```

### Config and language

`config.PREFIX`, `config.BOT_MODE`, `config.SUDO`, `config.TIMEZONE`, `lang.plugins.<name>`

### Utility imports

| Group | Names |
|---|---|
| Download | `downLoad` |
| Convert | `webpToImage`, `webpToMp4`, `videoToAudio` |
| Edit media | `cropImage`, `cropVideo`, `resizeMedia`, `mediaRotate`, `editAudioMeta` |
| Metadata | `imageMeta`, `videoMeta` |
| Scrapers | `spotifyDl`, `instaDl`, `instaData`, `fbDl`, `tgStk`, `pinterest` |
| Other | `Manji`, `wait(ms)` |

---

## 23. PluginManager

Available in commands as `message.client.pluginManager`.

| Method | Returns |
|---|---|
| `getCommand(nameOrAlias)` | command |
| `getAllCommands()` | unique commands |
| `getCommandsByCategory(cat)` | commands |
| `getCategories()` | category names |
| `getCommandCount()` | number |
| `getMenuData(query)` | totals, categories, plugins |
| `getPluginInfo(file)` | `{ name, source, commands, commandCount }` |
| `loadPlugin(path, force, source)` | load one file |
| `reloadPlugins()`, `reloadPlugin(name)` | both reload everything |

Reload clears commands and listeners. It does not remove `listen.on` handlers or trackers, so use `connectTo` and `Event` with ids.

---

## 24. Examples

### Owner command

```javascript
Command({ pattern: 'restart', type: 'system', owner: true, react: false }, async message => {
    await message.send('Restarting...');
    process.exit(0);
});
```

### Kick

```javascript
Command({
    pattern: 'kick',
    desc: 'Kick a user',
    type: 'group',
    group: true,
}, async (message, match, manji) => {
    if (!message.isGroup) return message.reply('Groups only.');
    if (!await manji.isBotAdmin(message.chat)) return message.reply('Make me admin first.');
    if (!await message.admin() && !message.isSudo) return message.reply('Admins only.');
    const user = message.mention[0] ?? message.quoted?.sender;
    if (!user) return message.reply('Mention or reply to a user.');
    await message.kick(user);
});
```

### Poll

```javascript
Command({ pattern: 'poll ?(.*)', type: 'utility' }, async (message, match) => {
    const [poll, ...values] = match.split('|').map(s => s.trim()).filter(Boolean);
    if (values.length < 2) return message.reply('Use: poll question|one|two');
    await message.send({ poll, values });
});
```

### Echo media

```javascript
Command({ pattern: 'echo', type: 'media' }, async message => {
    const { quoted } = message;
    const kind = ['image', 'video', 'audio', 'sticker'].find(k => quoted?.[k]);
    if (!kind) return message.reply('Reply to media.');
    await message.send({ [kind]: await quoted.download() });
});
```

### Safe network call

```javascript
Command({ pattern: 'fetch ?(.*)', type: 'utility' }, async (message, match) => {
    if (!match) return message.reply('Give me a URL.');
    try {
        const res = await fetch(match);
        await message.code((await res.text()).slice(0, 3000), { lang: 'html' });
    } catch { await message.reply('Request failed.'); }
});
```

Keep a command like `fetch` behind `sudo: true`, since it requests any URL from your server.

---

## 25. Known limits

| Limit | Do this instead |
|---|---|
| Multi-word and regex patterns do not match with a prefix | one-word name plus `aliases` |
| External plugins override only `menu` | add names to `overrides` |
| Non-sudo users cannot run any command in private chats | use `Listen` with `pm: true` |
| `group` and `pm` do not limit sudo | guard in the handler |
| `Listen` ignores `sudo` | check `isSudo` |
| `hd: true` with an image buffer fails | pass an `hd` buffer |
| `delete(msg)` does not delete `msg` | `send({ delete: key })` |
| Quoted may be missing on replies from contacts, polls, locations or disappearing non-text media | check `quoted` first |
| `message.mention` misses caption mentions | read the raw `contextInfo` |
| No `sendFromUrl` in `message.js` | `send({ video: { url } })` |