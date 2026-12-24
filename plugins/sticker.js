import {
    Command,
    sticker,
    cropSticker,
    stickerAudio,
    addExif,
    exif,
    tgStk,
    lang,
    waChatss,
    formatTime,
} from '../lib/index.js';
import fs from 'fs';

Command({
    pattern: 'sticker ?(.*)',
    aliases: ['s', 'skt', 'skr', 'sti'],
    desc: lang.plugins.sticker.desc,
    type: 'sticker',
}, async (message, match) => {
    const isMedia = (m) => m?.image || m?.video || m?.gif || m?.document?.image;
    const src = isMedia(message) ? message : message.quoted;
    if (!isMedia(src)) return message.send(lang.plugins.sticker.reply_required);
    const wantAud = /(?:^|\s)(?:-a|\+\+)(?=\s|$)/i.test(match || '');
    if (wantAud && (!src.video || src.gif)) return message.send(lang.plugins.sticker.video_required);
    const buffer = await sticker(message.raw);
    if (!buffer) return message.send(lang.plugins.cs.error);
    if (!wantAud) return message.send({ sticker: buffer });
    const video = await src.download('buffer');
    const sound = video && await stickerAudio(video);
    const sent = sound && await message.send({ sticker: buffer, sound })
        .catch((e) => console.error('Sound send error:', e));
    if (sent) return;
    await message.send(lang.plugins.sticker.no_audio);
    await message.send({ sticker: buffer });
});

Command({
    pattern: 'cs ?(.*)',
    aliases: ['cropsticker'],
    desc: lang.plugins.cs.desc,
    type: 'sticker',
}, async (message, match) => {
    try {
        const isCrop = (m) => m?.image || m?.video || m?.gif || m?.document?.image;
        const src = isCrop(message) ? message : message.quoted;
        if (!isCrop(src)) return message.send(lang.plugins.cs.reply_required);
        const wantAud = /(?:^|\s)(?:-a|\+\+)(?=\s|$)/i.test(match || '');
        if (wantAud && (!src.video || src.gif)) return message.send(lang.plugins.cs.video_required);
        const buffer = await cropSticker(message.raw);
        if (!buffer) return message.send(lang.plugins.cs.error);
        if (!wantAud) return message.send({ sticker: buffer });
        const video = await src.download('buffer');
        const sound = video && await stickerAudio(video);
        const sent = sound && await message.send({ sticker: buffer, sound })
            .catch((e) => console.error('Sound send error:', e));
        if (sent) return;
        await message.send(lang.plugins.cs.no_audio);
        await message.send({ sticker: buffer });
    } catch (e) {
        console.error('CS error:', e);
        await message.send(lang.plugins.cs.error);
    }
});

Command({
    pattern: 'steal ?(.*)',
    aliases: ['t', 'take'],
    desc: lang.plugins.steal.desc,
    type: 'sticker',
}, async (message, match) => {
    const src = message.sticker ? message : message.quoted;
    if (!src?.sticker) return message.send(lang.plugins.steal.reply_required);
    const [pack, author] = match?.trim().split(',').map((x) => x.trim() || undefined) ?? [];
    const buffer = await sticker(message.raw, pack, author);
    if (!buffer) return message.send(lang.plugins.cs.error);
    const sound = src.isAudioSticker && await src.download('buffer', { audio: true });
    const sent = sound && await message.send({ sticker: buffer, sound })
        .catch((e) => console.error('Sound send error:', e));
    if (!sent) await message.send({ sticker: buffer });
});

Command({
    pattern: 'exif',
    aliases: ['getexif', 'stickerinfo'],
    desc: lang.plugins.exif.desc,
    type: 'sticker',
}, async (message) => {
    const data = await exif(message.raw);
    if (!data) return message.send(lang.plugins.exif.no_data);
    const { packname, author, packId, emojis } = data;
    await message.send(lang.plugins.exif.info.format(packname, author, packId, emojis));
});

Command({
    pattern: 'tg ?(.*)',
    aliases: ['telegram'],
    desc: lang.plugins.tg.desc,
    type: 'sticker',
}, async (message, match) => {
    const link = match?.trim();
    if (!link) return message.send(lang.plugins.tg.reply_required);
    const status = await message.send(lang.plugins.tg.fetching);
    try {
        await tgStk(link, async (path) => {
            await message.send({ sticker: fs.readFileSync(await addExif(path)) });
            fs.rmSync(path, { force: true });
        });
        await message.send(lang.plugins.tg.done);
    } catch (e) {
        console.error('TG error:', e);
        await message.send(lang.plugins.tg.failed);
    } finally {
        await status?.delete?.().catch(() => {});
    }
});

Command({
    pattern: 'ws ?(.*)',
    desc: lang.plugins.ws.desc,
    type: 'sticker',
}, async (message, match, manji) => {
    const { quoted } = message;
    const text = quoted?.text || match?.trim();
    if (!text) return message.send(lang.plugins.ws.noText);
    let path, pic;
    try {
        const time = await formatTime(quoted?.timestamp || message.timestamp);
        try { pic = await manji.fetchProfilePic(quoted?.sender || message.sender); } catch {}
        path = await waChatss(text, quoted?.name || message.name || 'User', time, pic);
        if (path) await message.send({ sticker: await sticker(path) });
    } catch (e) {
        console.error('WS error:', e);
    } finally {
        if (path) fs.rmSync(path, { force: true });
    }
});