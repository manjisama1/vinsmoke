import { Command, lang } from '../lib/index.js';


Command({
    pattern: 'star',
    desc: 'Star a message (reply to message)',
    type: 'owner',
    sudo: true
}, async (message) => {
    try {
        if (!message.quoted) {
            return await message.reply(lang.plugins.star.noQuoted);
        }
        await message.star(message.quoted);
    } catch (error) {
        await message.reply(lang.plugins.star.error.format(error.message));
    }
});


Command({
    pattern: 'unstar',
    desc: 'Unstar a message (reply to message)',
    type: 'owner',
    sudo: true
}, async (message) => {
    try {
        if (!message.quoted) {
            return await message.reply(lang.plugins.unstar.noQuoted);
        }
        await message.unstar(message.quoted);
    } catch (error) {
        await message.reply(lang.plugins.unstar.error.format(error.message));
    }
});

Command({
    pattern: 'disappear ?(.*)',
    aliases: ['dis'],
    desc: lang.plugins.disappear.desc,
    type: 'owner',
    sudo: true
}, async (message, match) => {
    try {
        const text = (match || '').trim();
        const [first, ...rest] = text.split(/\s+/);
        const option = ['1', '7', '90', 'off'].includes(first.toLowerCase()) ? first.toLowerCase() : null;
        const raw = rest.join(' ').trim();
        const digits = raw.replace(/\D/g, '');
        const jid = !raw ? null : raw.includes('@') ? raw.replace(/\s/g, '') : digits.length >= 7 ? `${digits}@s.whatsapp.net` : undefined;
        if (!option || jid === undefined) return await message.send(lang.plugins.disappear.usage);
        await message.disappear(option === 'off' ? 'off' : 'on', Number(option), jid);
        await message.send(option === 'off' ? lang.plugins.disappear.off : lang.plugins.disappear.on.format(option));
    } catch (error) {
        await message.send(lang.plugins.disappear.error.format(error.message));
    }
});


Command({
    pattern: 'archive ?(.*)',
    desc: lang.plugins.archive.desc,
    type: 'owner',
    sudo: true
}, async (message, match) => {
    try {
        const text = (match || '').trim();
        const [first, ...rest] = text.split(/\s+/);
        const hasOption = ['on', 'off'].includes(first.toLowerCase());
        const option = hasOption ? first.toLowerCase() : 'on';
        const raw = (hasOption ? rest.join(' ') : text).trim();
        const digits = raw.replace(/\D/g, '');
        const jid = !raw ? null : raw.includes('@') ? raw.replace(/\s/g, '') : digits.length >= 7 ? `${digits}@s.whatsapp.net` : undefined;
        if (jid === undefined) return await message.send(lang.plugins.archive.usage);
        await message.archive(option === 'on', jid);
        await message.send(option === 'on' ? lang.plugins.archive.on : lang.plugins.archive.off);
    } catch (error) {
        await message.send(lang.plugins.archive.error.format(error.message));
    }
});


Command({
    pattern: 'chatmute ?(.*)',
    aliases: ['cmute'],
    desc: lang.plugins.chatmute.desc,
    type: 'owner',
    sudo: true
}, async (message, match) => {
    try {
        const options = { '8h': 28800000, '1w': 604800000, 'always': -1, 'off': null };
        const text = (match || '').trim();
        const [first, ...rest] = text.split(/\s+/);
        const hasOption = first.toLowerCase() in options;
        const option = hasOption ? first.toLowerCase() : '8h';
        const raw = (hasOption ? rest.join(' ') : text).trim();
        const digits = raw.replace(/\D/g, '');
        const jid = !raw ? null : raw.includes('@') ? raw.replace(/\s/g, '') : digits.length >= 7 ? `${digits}@s.whatsapp.net` : undefined;
        if (jid === undefined) return await message.send(lang.plugins.chatmute.usage);
        await message.chatmute(options[option], jid);
        await message.send(option === 'off' ? lang.plugins.chatmute.off : lang.plugins.chatmute.on.format(option));
    } catch (error) {
        await message.send(lang.plugins.chatmute.error.format(error.message));
    }
});


Command({
    pattern: 'chatpin ?(.*)',
    desc: lang.plugins.chatpin.desc,
    type: 'owner',
    sudo: true
}, async (message, match) => {
    try {
        const text = (match || '').trim();
        const [first, ...rest] = text.split(/\s+/);
        const hasOption = ['on', 'off'].includes(first.toLowerCase());
        const option = hasOption ? first.toLowerCase() : 'on';
        const raw = (hasOption ? rest.join(' ') : text).trim();
        const digits = raw.replace(/\D/g, '');
        const jid = !raw ? null : raw.includes('@') ? raw.replace(/\s/g, '') : digits.length >= 7 ? `${digits}@s.whatsapp.net` : undefined;
        if (jid === undefined) return await message.send(lang.plugins.chatpin.usage);
        await message.chatpin(option === 'on', jid);
        await message.send(option === 'on' ? lang.plugins.chatpin.on : lang.plugins.chatpin.off);
    } catch (error) {
        await message.send(lang.plugins.chatpin.error.format(error.message));
    }
});


Command({
    pattern: 'chatdel ?(.*)',
    aliases: ['clear'],
    desc: lang.plugins.chatdel.desc,
    type: 'owner',
    sudo: true
}, async (message, match) => {
    try {
        const raw = (match || '').trim();
        const digits = raw.replace(/\D/g, '');
        const jid = !raw ? null : raw.includes('@') ? raw.replace(/\s/g, '') : digits.length >= 7 ? `${digits}@s.whatsapp.net` : undefined;
        if (jid === undefined) return await message.send(lang.plugins.chatdel.usage);
        await message.chatdel(jid);
        if (jid) await message.send(lang.plugins.chatdel.done);
    } catch (error) {
        await message.send(lang.plugins.chatdel.error.format(error.message));
    }
});

