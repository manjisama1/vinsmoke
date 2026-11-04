import { Command, downLoad, lang, config, settings, cleanupTemp, getCurrentHash, getLatestHash, hasUpdates, getCommits, updateToCommit } from '../lib/index.js';

const p = () => config.PREFIX || '.';

const isJid = (s) => s.endsWith('@g.us') || s.endsWith('@s.whatsapp.net') || s.endsWith('@lid');

const parseAD = (arg, mentionLids = []) => {
    const parts = arg.trim().split(/\s+/);
    let to = [], from = [];
    let type = null, sfMode = null, sfLids = [];
    const jidGroups = [];

    for (const part of parts) {
        if (part === '-h')  { to.push('here');   continue; }
        if (part === '-o')  { to.push('own');    continue; }
        if (part === '-gm') { type = 'groups';   continue; }
        if (part === '-pm') { type = 'pm';       continue; }
        if (part === '-g')  { type = 'all';      continue; }
        if (part === '-f')  { sfMode = 'only';   sfLids = mentionLids; continue; }
        if (part === '-fi') { sfMode = 'ignore'; sfLids = mentionLids; continue; }
        const jids = part.split(',').map(s => s.trim()).filter(isJid);
        if (jids.length) jidGroups.push(jids);
    }

    if (jidGroups.length === 1) to.push(...jidGroups[0]);
    else if (jidGroups.length >= 2) { to.push(...jidGroups[0]); from.push(...jidGroups[1]); }

    const sf = sfMode && sfLids.length ? { mode: sfMode, lids: sfLids } : null;
    return { to: to.length ? to : null, from: from.length ? from : null, type, sf };
};

const adView = (cfg) => {
    const toLabel   = (cfg.to ?? ['own']).map(t => t === 'own' ? 'own' : t === 'here' ? 'here' : t).join(', ');
    const fromLabel = cfg.from?.length ? cfg.from.join(', ') : 'global';
    const sfLabel   = cfg.sf ? `${cfg.sf.mode} ${(cfg.sf.lids ?? [cfg.sf.lid] ?? []).join(', ')}` : 'none';
    return lang.plugins.antidelete.view.format(
        cfg.on ? 'yes' : 'no', toLabel, cfg.type ?? 'all', fromLabel, sfLabel, cfg.status ? 'on' : 'off'
    );
};

Command({
    pattern: 'var ?(.*)',
    desc: lang.plugins.var.desc,
    type: 'owner',
    sudo: true,
}, async (msg, match) => {
    const px   = config.PREFIX || '.';
    const args = match?.trim().split(' ') ?? [];
    const act  = args[0]?.toLowerCase();
    const input = args.slice(1).join(' ');

    if (!act) return msg.send(lang.plugins.var.usage.format(px));

    if (act === 'help') return msg.send(lang.plugins.var.help.format(px));

    if (act === 'all') {
        const text = config.display(config.getAll(), { mask: !msg.isSudo });
        return msg.send(text || lang.plugins.var.all.empty);
    }

    if (act === 'del') {
        const key = args[1]?.toUpperCase();
        if (!key) return msg.send(lang.plugins.var.del.usage.format(px));
        return msg.send(
            config.deleteEnv(key)
                ? lang.plugins.var.del.success.format(key)
                : lang.plugins.var.set.failed.generic
        );
    }

    if (act === 'see') {
        const key  = args[1]?.toUpperCase();
        if (!key) return msg.send(lang.plugins.var.see.usage.format(px));
        const val  = config.getAll()[key];
        return msg.send(
            val
                ? lang.plugins.var.see.value.format(key, val)
                : lang.plugins.var.see.notFound.format(key)
        );
    }

    const isMut = act === 'set' || act === 'add' || act === 'edit';
    if (!isMut) return msg.send(lang.plugins.var.unknown.format(act));

    let key, val;
    if (msg.quoted) {
        key = input.trim().toUpperCase();
        val = msg.quoted.text;
    } else {
        if (!input.includes('=')) return msg.send(lang.plugins.var[act].usage.format(px));
        const parts = input.split('=');
        key = parts[0].trim().toUpperCase();
        val = parts.slice(1).join('=').trim();
    }

    if (!key) return msg.send(lang.plugins.var.set.failed.emptyKey);
    if (act === 'edit' && !config.getAll()[key])
        return msg.send(lang.plugins.var.edit.notFound.format(key));

    const ok = act === 'add'
        ? config.addToEnv(key, val)
        : config.updateEnv(key, val);

    return msg.send(
        ok
            ? lang.plugins.var[act].success.format(key, val)
            : lang.plugins.var.set.failed.generic
    );
});

Command({
    pattern: 'mode ?(.*)',
    desc: lang.plugins.mode.desc,
    type: 'general',
    sudo: true,
}, async (msg, match) => {
    if (!match) return msg.send(lang.plugins.mode.current.format(config.BOT_MODE || 'private'));
    const mode = match.trim().toLowerCase();
    if (mode !== 'public' && mode !== 'private')
        return msg.send(lang.plugins.mode.example.format(config.PREFIX));
    config.updateEnv('BOT_MODE', mode);
    return msg.send(lang.plugins.mode.status.format(mode));
});

Command({
    pattern: 'setsudo ?(.*)',
    desc: lang.plugins.setsudo.desc,
    type: 'owner',
    owner: true,
}, async (msg) => {
    const targets = [
        ...msg.mention,
        msg.quoted?.lid,
        !msg.isGroup ? msg.key.remoteJid : null,
    ].filter(Boolean);

    if (!targets.length) return msg.send(lang.plugins.setsudo.provide);

    const current = config.getEnvList('SUDO');
    const added   = [];
    const exists  = [];

    [...new Set(targets)].forEach(t => {
        const id = t.split(/[:@]/)[0];
        current.includes(id)
            ? exists.push(id)
            : config.addToEnv('SUDO', id) && added.push(id);
    });

    const response = [
        added.length  && lang.plugins.setsudo.added.format(added.map(v => `@${v}`).join(', ')),
        exists.length && lang.plugins.setsudo.exists.format(exists.map(v => `@${v}`).join(', ')),
    ].filter(Boolean).join('\n');

    return msg.send(response, { mentions: targets });
});


Command({
    pattern: 'delsudo ?(.*)',
    desc: lang.plugins.delsudo.desc,
    type: 'owner',
    owner: true,
}, async (msg) => {
    const targets = [
        ...msg.mention,
        msg.quoted?.lid,
        !msg.isGroup ? msg.key.remoteJid : null,
    ].filter(Boolean);

    if (!targets.length) return msg.send(lang.plugins.delsudo.provide);

    const removed  = [];
    const notFound = [];

    [...new Set(targets)].forEach(t => {
        const id = t.split(/[:@]/)[0];
        config.removeFromEnv('SUDO', id)
            ? removed.push(id)
            : notFound.push(id);
    });

    const response = [
        removed.length  && lang.plugins.delsudo.removed.format(removed.map(v => `@${v}`).join(', ')),
        notFound.length && lang.plugins.delsudo.not_found.format(notFound.map(v => `@${v}`).join(', ')),
    ].filter(Boolean).join('\n');

    return msg.send(response, { mentions: targets });
});


Command({
    pattern: 'username ?(.*)',
    desc: lang.plugins.username.desc,
    type: 'owner',
    sudo: true
}, async (message, match, manji) => {
    const name = match?.trim();
    if (!name) return message.send(lang.plugins.username.noName);
    await manji.userName(name);
    await message.send(lang.plugins.username.updated.format(name));
});


Command({
    pattern: 'userbio ?(.*)',
    desc: lang.plugins.userbio.desc,
    type: 'owner',
    sudo: true
}, async (message, match, manji) => {
    const bio = match?.trim();
    if (!bio) return message.send(lang.plugins.userbio.noBio);
    const success = await manji.userBio(bio);
    if (success) await message.send(lang.plugins.userbio.updated.format(bio));
});


Command({
    pattern: 'pp ?(.*)',
    desc: lang.plugins.pp.desc,
    type: 'owner',
    sudo: true
}, async (message, match, manji) => {
    const jid = message.botJid;
    const arg = (match || '').trim().toLowerCase();

    if (arg === 'remove') {
        await manji.ppUpdate({ jid, action: 'remove' });
        return message.send(lang.plugins.pp.removed);
    }

    const image = message.image || message.quoted?.image;
    if (!image) return message.send(lang.plugins.pp.noMedia);

    const media = await downLoad(message.raw, 'buffer');
    if (!media) return message.send(lang.plugins.pp.downloadFail);

    await manji.ppUpdate({ jid, action: 'add', media });
    await message.send(lang.plugins.pp.updated);
});

Command({
    pattern: 'fullpp ?(.*)',
    desc: lang.plugins.fullpp.desc,
    type: 'owner',
    sudo: true,
}, async (message, match, manji) => {
    const jid = message.botJid;
    const arg = (match || '').trim().toLowerCase();

    if (arg === 'remove') {
        await manji.ppUpdate({ jid, action: 'remove' });
        return message.send(lang.plugins.fullpp.removed);
    }

    const image = message.image || message.quoted?.image;
    if (!image) return message.send(lang.plugins.fullpp.noMedia);

    const media = await downLoad(message.raw, 'buffer');
    if (!media) return message.send(lang.plugins.fullpp.downloadFail);

    await manji.ppUpdate({ jid, action: 'add', media, isFull: true });
    return message.send(lang.plugins.fullpp.updated);
});

Command({
    pattern: 'reboot',
    desc: lang.plugins.desc,
    type: 'owner',
    sudo: true
}, async (message, _, manji) => {
    await manji.wait(2000);
    await cleanupTemp();
    await message.react('');
    await message.send(lang.plugins.reboot.reboot,);
    const { exec } = await import('child_process');
    exec("npm restart", (error) => {
        if (error) {
            process.exit(0);
        }
    });
});


Command({
    pattern: 'update ?(.*)',
    desc: lang.plugins.update.desc,
    type: 'owner',
    sudo: true,
}, async (message, match) => {
    try {
        const cur = await getCurrentHash();

        if (!match) {
            const hasUp = await hasUpdates();
            if (!hasUp) return await message.send(lang.plugins.update.upToDate.format(cur));

            const latest = await getLatestHash();
            return await message.send(lang.plugins.update.available.format(cur, latest));
        }

        const raw = match.trim();
        const cmd = raw.toLowerCase();

        if (cmd.startsWith('list')) {
            const limit     = parseInt(raw.split(' ')[1]) || 15;
            const list      = await getCommits(limit);
            const formatted = list.map((c) => `> ${c.date} - \`${c.hash}\` : ${c.message}`).join('\n');
            return await message.send(lang.plugins.update.commits.format(formatted));
        }

        const isNow  = cmd === 'now';
        const hash   = isNow ? await getLatestHash() : raw;
        const target = isNow ? 'origin/main' : raw;

        await message.send(lang.plugins.update.updatingTo.format(hash));
        await updateToCommit(target);
        await message.send(lang.plugins.update.updated);

        process.exit(0);
    } catch (err) {
        await message.send(lang.plugins.update.failed.format(err.message));
    }
});

Command({
    pattern: 'antidelete ?(.*)',
    desc: lang.plugins.antidelete.desc,
    type: 'owner',
    sudo: true,
}, async (message, match, manji) => {
    const arg = match?.trim() || '';

    const get  = async () => await settings.get('antidelete', 'config', {});
    const save = async (v) => await settings.set('antidelete', 'config', v);

    const initialCfg = await get();

    if (!arg) return message.send(adView(initialCfg));
    if (arg === 'help') return message.send(lang.plugins.antidelete.help.format(p()));

    if (arg === 'on') { 
        await save({ ...initialCfg, on: true, to: ['own'], from: [], type: 'all', sf: null });  
        return message.send(lang.plugins.antidelete.on); 
    }
    if (arg === 'off') { 
        await save({ ...initialCfg, on: false });     
        return message.send(lang.plugins.antidelete.off); 
    }
    if (arg === 'status on') { 
        await save({ ...initialCfg, status: true });  
        return message.send(lang.plugins.antidelete.statusOn); 
    }
    if (arg === 'status off') { 
        await save({ ...initialCfg, status: false }); 
        return message.send(lang.plugins.antidelete.statusOff); 
    }
    if (arg === 'status') return message.send(lang.plugins.antidelete.statusUsage.format(p()));

    const VALID = new Set(['-h', '-o', '-gm', '-pm', '-g', '-f', '-fi']);
    const invalid = arg.split(/\s+/).filter(s => s.startsWith('-') && !VALID.has(s));
    if (invalid.length) return message.send(lang.plugins.antidelete.invalidFlags.format(invalid.join(', '), p()));

    const mentionLids = await manji.getUserLid(message, arg);
    const parsed = parseAD(arg, mentionLids);

    const resolvedTo = parsed.to
        ? parsed.to.map(t => t === 'here' ? message.chat : t)
        : (initialCfg.to ?? ['own']);

    const next = {
        ...initialCfg,
        on: initialCfg.on ?? true,
        to: resolvedTo,
        from: parsed.from !== null ? parsed.from : (initialCfg.from ?? []),
        type: parsed.type !== null ? parsed.type : (initialCfg.type ?? 'all'),
        sf: parsed.sf !== null ? parsed.sf : (initialCfg.sf ?? null)
    };

    await save(next);

    const toLabel   = resolvedTo.map(t => t === 'own' ? 'own' : t).join(', ');
    const fromLabel = (next.from ?? []).length ? next.from.join(', ') : 'global';
    const reply = next.sf
        ? lang.plugins.antidelete.updatedSender.format(toLabel, next.type ?? 'all', fromLabel, `${next.sf.mode} ${(next.sf.lids ?? [next.sf.lid] ?? []).join(', ')}`)
        : lang.plugins.antidelete.updated.format(toLabel, next.type ?? 'all', fromLabel);

    message.send(reply);
});