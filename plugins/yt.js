import { Command, Listen, Youtube, config, tempDir, lang } from '../lib/index.js';
import { getInteractiveResponse } from 'baileys';
import fs from 'fs/promises';

const TTL = 120_000;
const pending = new Map();
const getYt = () => new Youtube(config.YT_COOKIE);

const fmtSearch = r => r.map((v, i) => `*${i + 1}.* ${v.title}\n${v.channel} | ${v.duration} | ${v.views}\n${v.url}`).join('\n\n');
const fmtPick = r => r.map((v, i) => `*${i + 1}.* ${v.title}\n     ${v.channel} • ${v.duration}`).join('\n\n');
const fmtDetails = d => lang.plugins.yt.details.format(d.title, d.channel, d.duration, d.views, d.likes, d.url);

const grab = async (yt, method, query, message) => {
    const res = await yt[method](query, tempDir);
    try {
        await message.send(method === 'audio'
            ? { audio: { url: res.file }, mimetype: 'audio/mpeg', fileName: `${res.title}.mp3` }
            : { video: { url: res.file }, caption: `*${res.title}*` });
    } finally { await fs.unlink(res.file).catch(() => {}); }
};

Command({
    pattern: 'yt ?(.*)',
    desc: lang.plugins.yt.desc,
    type: 'download',
}, async (message, match) => {
    const [flag, ...rest] = match?.trim().split(/\s+/) ?? [];
    const query = rest.join(' ');
    if (!flag || !query) return await message.send(lang.plugins.yt.usage);
    const yt = await getYt();
    if (flag === '-s') {
        const res = await yt.search(query, 10).catch(() => null);
        return await message.send(res?.length ? fmtSearch(res) : lang.plugins.yt.no_results);
    }
    if (flag === '-d') {
        try {
            const info = await yt.details(query);
            const caption = fmtDetails(info);
            return await message.send(info.thumbnail ? { image: { url: info.thumbnail }, caption } : caption);
        } catch (e) { return await message.send(lang.plugins.yt.failed.format(e.message)); }
    }
    const modes = { '-a': ['audio', lang.plugins.yt.downloading_audio], '-v': ['video', lang.plugins.yt.downloading_video] };
    const [method, text] = modes[flag] ?? [];
    if (!method) return await message.send(lang.plugins.yt.unknown_flag);
    const status = await message.send(text);
    try { await grab(yt, method, query, message); }
    catch (e) { await message.send(lang.plugins.yt.failed.format(e.message)); }
    finally { await status?.delete?.().catch(() => {}); }
});

Command({
    pattern: 'play ?(.*)',
    desc: lang.plugins.play.desc,
    type: 'download',
}, async (message, match) => {
    const query = match?.trim() || message.quoted?.text;
    if (!query) return await message.send(lang.plugins.play.usage.format(config.PREFIX));
    const yt = await getYt();
    const status = await message.send(lang.plugins.play.searching.format(query));
    try {
        const res = await yt.search(query, 20);
        if (!res.length) return await message.send(lang.plugins.play.not_found);
        const rows = res.map(v => [v.title.slice(0, 24), `${v.channel} • ${v.duration}`, `play_${v.id}_${message.lid}`]);
        await message.send({
            menu: `Results for: ${query}`,
            button: 'Select song',
            footer: 'Select a song to download',
            rows: rows.length > 10 ? { 'Top results': rows.slice(0, 10), 'More results': rows.slice(10) } : rows,
        });
    } catch (e) { await message.send(lang.plugins.play.failed.format(e.message)); }
    finally { await status?.delete?.().catch(() => {}); }
});

Listen({ on: 'all' }, async message => {
    const res = getInteractiveResponse(message.raw);
    const id = String(res?.id ?? res?.params?.id ?? '');
    if (!id.startsWith('play_') || id.slice(17) !== message.lid) return;
    const yt = await getYt();
    const status = await message.send(lang.plugins.yt.downloading_audio);
    try { await grab(yt, 'audio', id.slice(5, 16), message); }
    catch (e) { await message.send(lang.plugins.play.failed.format(e.message)); }
    finally { await status?.delete?.().catch(() => {}); }
});