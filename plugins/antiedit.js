import { Command, config, settings } from '../lib/index.js';

const p = () => config.PREFIX || '.';
const isJid = (s) => s.endsWith('@g.us') || s.endsWith('@s.whatsapp.net') || s.endsWith('@lid');

const help = () => `*ANTIEDIT*

${p()}antiedit on | off
${p()}antiedit status on | off  (status edits)
${p()}antiedit self on | off  (your own edits)
${p()}antiedit -o | -h  (send to own chat | this chat)
${p()}antiedit -g | -gm | -pm  (all | groups | private)
${p()}antiedit -f | -fi @user  (only | ignore that user)
${p()}antiedit <to-jids> <from-jids>  (comma separated)`;

const view = (c) => `*ANTIEDIT*

Enabled: ${c.on ? 'yes' : 'no'}
To: ${(c.to ?? ['own']).join(', ')}
Type: ${c.type ?? 'all'}
From: ${c.from?.length ? c.from.join(', ') : 'global'}
Sender filter: ${c.sf ? `${c.sf.mode} ${c.sf.lids.join(', ')}` : 'none'}
Status: ${c.status ? 'on' : 'off'}
Own edits: ${c.self === false ? 'off' : 'on'}`;

const parseArgs = (arg, mentionLids = []) => {
    const out = {};
    const groups = [];
    const flagTo = [];

    for (const part of arg.split(/\s+/)) {
        if (part === '-h') flagTo.push('here');
        else if (part === '-o') flagTo.push('own');
        else if (part === '-gm') out.type = 'groups';
        else if (part === '-pm') out.type = 'pm';
        else if (part === '-g') out.type = 'all';
        else if ((part === '-f' || part === '-fi') && mentionLids.length) {
            out.sf = { mode: part === '-f' ? 'only' : 'ignore', lids: mentionLids };
        } else {
            const jids = part.split(',').map(s => s.trim()).filter(isJid);
            if (jids.length) groups.push(jids);
        }
    }

    const to = [...flagTo, ...(groups[0] ?? [])];
    if (to.length) out.to = to;
    if (groups[1]) out.from = groups[1];
    return out;
};

Command({
    pattern: 'antiedit ?(.*)',
    desc: 'Show messages before and after they are edited',
    type: 'owner',
    sudo: true,
}, async (message, match, manji) => {
    const arg = match?.trim() || '';
    const cfg = await settings.get('antiedit', 'config', {});
    const save = (patch) => settings.set('antiedit', 'config', { ...cfg, ...patch });

    if (!arg) return message.send(view(cfg));
    if (arg === 'help') return message.send(help());

    const toggles = {
        'on':         { on: true, to: ['own'], from: [], type: 'all', sf: null },
        'off':        { on: false },
        'status on':  { status: true },
        'status off': { status: false },
        'self on':    { self: true },
        'self off':   { self: false },
    };
    if (Object.hasOwn(toggles, arg)) {
        await save(toggles[arg]);
        return message.send(`Antiedit: ${arg}`);
    }

    const VALID = new Set(['-h', '-o', '-gm', '-pm', '-g', '-f', '-fi']);
    const invalid = arg.split(/\s+/).filter(s => s.startsWith('-') && !VALID.has(s));
    if (invalid.length) return message.send(`Invalid flags: ${invalid.join(', ')}\nUse ${p()}antiedit help`);

    const mentionLids = await manji.getUserLid(message, arg);
    const parsed = parseArgs(arg, mentionLids);
    if (!Object.keys(parsed).length) return message.send(help());
    if (parsed.to) parsed.to = parsed.to.map(t => t === 'here' ? message.chat : t);

    const next = { ...cfg, on: cfg.on ?? true, ...parsed };
    await save(next);
    return message.send(view(next));
});