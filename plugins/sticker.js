import {
    Command,
    sticker,
    cropSticker,
    stickerAudio,
    addExif,
    exif,
    tgStk,
    lang,
    config,
    Tracker,
    waChatss,
    formatTime
} from '../lib/index.js';

import fs from 'fs';


Command({
    pattern: 'sticker ?(.*)',
    aliases: ['s', 'skt', 'skr', 'sti'],
    desc: lang.plugins.sticker.desc,
    type: 'sticker',
}, async (message, match) => {
    const { quoted } = message;
    const own = message.image || message.video || message.gif || message.document?.image;
    const src = own ? message : quoted;
    const ok = src?.image || src?.video || src?.gif || src?.document?.image;
    if (!ok) return message.send(lang.plugins.sticker.reply_required);
    const wantAud = /(?:^|\s)(?:-a|\+\+)(?=\s|$)/i.test(match || '');
    if (wantAud && (!src.video || src.gif)) return message.send(lang.plugins.sticker.video_required);
    const stickerBuffer = await sticker(message.raw);
    if (!stickerBuffer) return message.send(lang.plugins.sticker.reply_required);
    if (!wantAud) return message.send({ sticker: stickerBuffer });
    const video = await src.download('buffer');
    const audio = video ? await stickerAudio(video) : null;
    const sent = audio ? await message.send({
        sticker: stickerBuffer,
        sound: audio,
    }).catch((e) => { console.error('Sound send error:', e); return null; }) : null;
    if (sent) return;
    await message.send(lang.plugins.sticker.no_audio);
    await message.send({ sticker: stickerBuffer });
});

Command({
    pattern: 'cs ?(.*)',
    aliases: ['cropsticker'],
    desc: lang.plugins.cs.desc,
    type: 'sticker',
}, async (message, match) => {
    try {
        const own = message.image || message.video || message.gif || message.document?.image;
        const src = own ? message : message.quoted;
        const wantAud = /(?:^|\s)(?:-a|\+\+)(?=\s|$)/i.test(match || '');
        if (wantAud && (!src?.video || src.gif)) return message.send(lang.plugins.cs.video_required);
        const stickerBuffer = await cropSticker(message.raw);
        if (!stickerBuffer) return message.send(lang.plugins.cs.reply_required);
        if (!wantAud) return message.send({ sticker: stickerBuffer });
        const video = await src.download('buffer');
        const audio = video ? await stickerAudio(video) : null;
        const sent = audio ? await message.send({
            sticker: stickerBuffer,
            sound: audio,
        }).catch((e) => { console.error('Sound send error:', e); return null; }) : null;
        if (sent) return;
        await message.send(lang.plugins.cs.no_audio);
        await message.send({ sticker: stickerBuffer });
    } catch (err) {
        console.error('CS error:', err);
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
    const [pack, author] = match?.trim().split(',').map(x => x?.trim() || undefined) || [];
    const stickerBuffer = await sticker(message.raw, pack, author);
    if (!stickerBuffer) return message.send(lang.plugins.steal.reply_required);
    const audio = src.isAudioSticker ? await src.download('buffer', { audio: true }) : null;
    if (!audio) return message.send({ sticker: stickerBuffer });
    const sent = await message.send({
        sticker: stickerBuffer,
        sound: audio,
    }).catch((e) => { console.error('Sound send error:', e); return null; });
    if (!sent) await message.send({ sticker: stickerBuffer });
});


Command({
    pattern: 'exif',
    aliases: ['getexif', 'stickerinfo'],
    desc: lang.plugins.exif.desc,
    type: 'sticker',
}, async (message) => {
    const exifData = await exif(message.raw);

    if (!exifData) {
        return await message.send(lang.plugins.exif.no_data);
    }

    const info = lang.plugins.exif.info.format(
        exifData.packname,
        exifData.author,
        exifData.packId,
        exifData.emojis
    );

    await message.send(info);
});


Command({
    pattern: "tg ?(.*)",
    aliases: ["telegram"],
    desc: lang.plugins.tg.desc,
    type: "sticker",
}, async (message, match) => {
    const link = match?.trim();
    if (!link) return message.send(lang.plugins.tg.reply_required);

    const msgFetching = await message.send(lang.plugins.tg.fetching);

    try {
        await tgStk(link, async (filePath) => {
            const stickerBuffer = fs.readFileSync(await addExif(filePath));
            await message.send({ sticker: stickerBuffer });
            fs.rmSync(filePath, { force: true });
        });

        await message.send(lang.plugins.tg.done);

    } catch (err) {
        console.error(err);
        await message.send(lang.plugins.tg.failed);
    } finally {
        await msgFetching?.delete?.().catch(() => { });
    }
});


Command({
    pattern: 'ws ?(.*)',
    desc: lang.plugins.ws.desc,
    type: 'sticker'
}, async (message, match, manji) => {
    const text = message.quoted?.text || match?.trim();
    if (!text) return message.send(lang.plugins.ws.noText);

    let imagePath = null;
    try {
        const senderName = message.quoted?.name || message.name || 'User';
        const timeText   = await formatTime(message.quoted?.timestamp || message.timestamp);
        const senderJid  = message.quoted?.sender || message.sender;

        let profilePicUrl;
        try { profilePicUrl = await manji.fetchProfilePic(senderJid); } catch {}

        imagePath = await waChatss(text, senderName, timeText, profilePicUrl);
        if (!imagePath) return;

        await message.send({ sticker: await sticker(imagePath) });
    } catch (error) {
        console.error('WS:', error);
    } finally {
        if (imagePath && fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
    }
});