import { Command, lang, config, wait } from '../lib/index.js';
import moment from 'moment-timezone';

Command({
    pattern: 'jid ?(.*)',
    desc: lang.plugins.jid.desc,
    type: 'tools',
}, async (message, match, manji) => {
    const input = match || message.quoted?.text;
    const [info] = (input?.includes('chat.whatsapp.com') && await manji.gInfoCode(input).catch(() => null)) || [];
    const found = info?.id ? [info.id] : await manji.getUserJid(message, match);
    const jids = found.length ? found : [message.chat];
    return await message.send({
        interactive: {
            body: jids.join('\n'),
            nativeFlow: {
                buttons: jids.slice(0, 3).map((code, i) => ({
                    type: 'cta_copy',
                    text: jids.length > 1 ? `Copy ${i + 1}` : 'Copy JID',
                    code,
                })),
            },
        },
    });
});

Command({
    pattern: 'lid ?(.*)',
    desc: lang.plugins.lid.desc,
    type: 'tools',
}, async (message, match, manji) => {
    const lids = await manji.getUserLid(message, match);
    return await message.send(lids.length ? lids.join('\n') : lang.plugins.lid.nouser);
});

Command({
    pattern: 'num ?(.*)',
    desc: lang.plugins.num.desc,
    type: 'tools',
}, async (message, match, manji) => {
    const jids = await manji.getUserJid(message, match);
    if (!jids.length) return await message.send(lang.plugins.num.nouser);
    return await message.send(jids.map(jid => `+${jid.split('@')[0]}`).join('\n'));
});

Command({
    pattern: 'pfp ?(.*)',
    desc: lang.plugins.pfp.desc,
    type: 'tools',
}, async (message, match, manji) => {
    const raw = match?.trim() || message.quoted?.sender || '';
    const getJid = () => {
        if (!raw) return message.isGroup ? message.chat : null;
        if (/@(g\.us|s\.whatsapp\.net|lid)$/.test(raw)) return raw;
        const clean = raw.replace(/[^0-9]/g, '');
        return clean ? `${clean}@s.whatsapp.net` : null;
    };
    const jid = getJid();
    if (!jid) return await message.send(lang.plugins.pfp.invalid);
    const url = await manji.fetchProfilePic(jid, 'high');
    return url === 'https://i.imgur.com/dmxYQ8h.png'
        ? await message.send(lang.plugins.pfp.notFound)
        : await message.send({ image: { url } });
});

Command({
    pattern: 'onwa ?(.*)',
    desc: lang.plugins.onwa.desc,
    type: 'tools',
}, async (msg, match, manji) => {
    if (!match) return await msg.send(lang.plugins.onwa.usage.format(config.PREFIX));
    const input = match.trim();
    if ((input.match(/x/g) || []).length > 3) return await msg.send(lang.plugins.onwa.maxXAllowed);
    const gen = t => t.includes('x') ? [...Array(10).keys()].flatMap(d => gen(t.replace('x', d))) : [t];
    const numbers = gen(input);
    if (numbers.length > 999) return await msg.send(lang.plugins.onwa.tooManyNumbers);
    const chunk = (arr, size) => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size));
    const fmt = d => moment(d).tz(config.TIMEZONE || 'Asia/Kolkata').format('hh:mm:ssa  |  DD-MM-YYYY');
    const phone = jid => `+${jid.split('@')[0]}`;
    const cats = { pfpbio: [], nopfpbio: [], pfp_nobio: [], nopfp_nobio: [], notwa: [] };
    for (const c of chunk(numbers, 100)) {
        const check = await manji.checkOnWhatsApp(c);
        const exists = check.filter(r => r.exists).map(r => r.jid);
        cats.notwa.push(...check.filter(r => !r.exists).map(r => phone(r.jid)));
        if (!exists.length) continue;
        const [pfp, bio] = await Promise.all([manji.isPfp(exists), manji.getBio(exists)]);
        for (const jid of exists) {
            const b = Array.isArray(bio) ? bio.find(x => x.jid === jid) : bio;
            const hasBio = b?.status;
            const hasPfp = pfp.find(x => x.jid === jid)?.exists;
            if (hasBio) cats[hasPfp ? 'pfpbio' : 'nopfpbio'].push(lang.plugins.onwa.bioInfo.format(phone(jid), hasBio, fmt(b.setAt)));
            else cats[hasPfp ? 'pfp_nobio' : 'nopfp_nobio'].push(phone(jid));
        }
        await wait(1000);
    }
    const sects = [
        ['hasPfpBio', 'pfpbio', '\n\n'],
        ['noPfpBio', 'nopfpbio', '\n\n'],
        ['pfpNoBio', 'pfp_nobio', ', '],
        ['noPfpNoBio', 'nopfp_nobio', ', '],
        ['notOnWhatsApp', 'notwa', ', '],
    ];
    const out = sects
        .filter(([, key]) => cats[key].length)
        .map(([label, key, sep]) => `${lang.plugins.onwa[label]}\n${cats[key].join(sep)}`)
        .join('\n\n');
    await msg.send(`${lang.plugins.onwa.checked.format(numbers.length)}\n\n${out}`);
});